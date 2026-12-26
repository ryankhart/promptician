import * as Schema from "effect/Schema";
import { CommandId, type ThreadId, type RunId } from "@t3tools/contracts/baseSchemas";
import type { MessageClient } from "@t3tools/contracts/composerContext";
import { VoiceApiError, type CodexVoiceSessionInput } from "@t3tools/contracts/voice";
import { truncate } from "@t3tools/shared/String";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { ServerConfig } from "../config.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { CodexVoiceSession } from "./CodexVoiceSession.ts";
import { resolveCodexVoiceCommand } from "./codexVoiceCommand.ts";
import { delegateVoiceRequest, voiceTaskStatus } from "./voiceDelegation.ts";

const isVoiceError = Schema.is(VoiceApiError);
const unavailable = (message: string) =>
  new VoiceApiError({ reason: "upstream_unavailable", message });

export const makeLiveVoice = Effect.gen(function* () {
  const config = yield* ServerConfig;
  const settings = yield* ServerSettingsService;
  const threads = yield* ThreadManagementService;
  const calls = new Map<number, { session: CodexVoiceSession; untitled: ThreadId | null }>();
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const { session } of calls.values()) session.close();
      calls.clear();
    }),
  );
  return Effect.fn("LiveVoice.session")(
    function* (input: CodexVoiceSessionInput, clientId: number, client: MessageClient) {
      if (input.action !== "start") {
        const call = calls.get(clientId);
        if (!call || call.session.id !== input.sessionId)
          return { sessionId: input.sessionId, error: "Voice session ended." };
        const { session } = call;
        if (call.untitled && input.titleSeed) {
          const threadId = call.untitled;
          call.untitled = null;
          // A delegated message or a manual rename takes precedence over captions.
          yield* threads
            .dispatch({
              type: "thread.metadata.update",
              commandId: CommandId.make(`voice-title:${session.id}`),
              threadId,
              title: truncate(input.titleSeed.replace(/\s+/gu, " ")),
              expectedEmpty: true,
            })
            .pipe(Effect.ignore);
        }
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
      const needsTitle =
        thread.title === "New thread" && (yield* threads.getMessageCount(input.threadId)) === 0;
      calls.get(clientId)?.session.close();
      const announced = new Set<RunId>();
      const session: CodexVoiceSession = new CodexVoiceSession({
        client,
        command: launch.command,
        args: launch.args,
        shell: launch.shell,
        env,
        cwd: config.cwd,
        onClose: () => {
          if (calls.get(clientId)?.session === session) calls.delete(clientId);
        },
        checkStatus: (signal) =>
          run(voiceTaskStatus(threads, input.threadId, instanceId), { signal }),
        askAgent: (prompt, signal) =>
          run(
            delegateVoiceRequest(threads, input.threadId, instanceId, prompt, client, announced),
            {
              signal,
            },
          ),
      });
      calls.set(clientId, { session, untitled: needsTitle ? input.threadId : null });
      const sdp = yield* Effect.tryPromise({
        try: () => session.start(input.sdp, input.voice),
        catch: (error) =>
          unavailable(error instanceof Error ? error.message : "Could not start live voice."),
      }).pipe(Effect.onError(() => Effect.sync(() => session.close())));
      return { sessionId: session.id, sdp, needsTitle };
    },
    Effect.mapError((error) =>
      isVoiceError(error) ? error : unavailable("Could not start live voice."),
    ),
  );
});
