import * as Schema from "effect/Schema";
import { VoiceApiError, type MessageClient, type CodexVoiceSessionInput } from "@t3tools/contracts";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { ServerConfig } from "../config.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { CodexVoiceSession } from "./CodexVoiceSession.ts";
import { resolveCodexVoiceCommand } from "./codexVoiceCommand.ts";
import { delegateVoiceRequest } from "./voiceDelegation.ts";

const isVoiceError = Schema.is(VoiceApiError);
const unavailable = (message: string) =>
  new VoiceApiError({ reason: "upstream_unavailable", message });

export const makeLiveVoice = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const settings = yield* ServerSettingsService;
  const threads = yield* ThreadManagementService;
  const calls = new Map<number, CodexVoiceSession>();
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const session of calls.values()) session.close();
      calls.clear();
    }),
  );
  return Effect.fn("LiveVoice.session")(
    function* (input: CodexVoiceSessionInput, clientId: number, client: MessageClient) {
      if (input.action !== "start") {
        const session = calls.get(clientId);
        if (!session || session.id !== input.sessionId)
          return { sessionId: input.sessionId, error: "Voice session ended." };
        if (input.action === "stop") {
          session.close();
          return { sessionId: input.sessionId };
        }
        const error = session.renew();
        const notices = session.takeNotices();
        return {
          sessionId: input.sessionId,
          ...(error ? { error } : {}),
          ...(notices.length ? { notices } : {}),
        };
      }
      const thread = yield* threads.getThreadShell(input.threadId);
      if (!thread || thread.archivedAt !== null)
        return yield* unavailable("Open an active thread before starting live voice.");
      const codex = yield* resolveCodexVoiceCommand(yield* settings.getSettings);
      if (Option.isNone(codex))
        return yield* unavailable("Enable Codex and sign in with ChatGPT to use live voice.");
      const { command, args, env, instanceId } = codex.value;
      const launch = yield* resolveSpawnCommand(command, args, { env });
      const run = Effect.runPromiseWith(yield* Effect.context<never>());
      calls.get(clientId)?.close();
      const session: CodexVoiceSession = new CodexVoiceSession({
        client,
        command: launch.command,
        args: launch.args,
        shell: launch.shell,
        env,
        cwd: config.cwd,
        onClose: () => {
          if (calls.get(clientId) === session) calls.delete(clientId);
        },
        askAgent: (prompt, signal) =>
          run(delegateVoiceRequest(threads, input.threadId, instanceId, prompt, client), {
            signal,
          }),
      });
      calls.set(clientId, session);
      const sdp = yield* Effect.tryPromise({
        try: () => session.start(input.sdp, input.voice),
        catch: (error) =>
          unavailable(error instanceof Error ? error.message : "Could not start live voice."),
      }).pipe(Effect.onError(() => Effect.sync(() => session.close())));
      return { sessionId: session.id, sdp };
    },
    Effect.mapError((error) =>
      isVoiceError(error) ? error : unavailable("Could not start live voice."),
    ),
  );
});
