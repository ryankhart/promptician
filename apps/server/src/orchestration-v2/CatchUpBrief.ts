// Custom build: "Catch me up", a short brief of what happened in a thread since the last visit.
import * as NodeOS from "node:os";

import type {
  OrchestrationV2CatchUpBrief,
  OrchestrationV2CatchUpBriefInput,
  OrchestrationV2ConversationMessage,
} from "@t3tools/contracts";
import type { CatchUpBriefInput } from "@t3tools/provider-core/server/catchUpBrief";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import type * as ProjectStore from "./ProjectStore.ts";
import type * as ThreadManagementService from "./ThreadManagementService.ts";

// The newest messages read for one brief; the prompt keeps what fits of them.
const RECENT_MESSAGE_LIMIT = 200;

export class CatchUpBriefService extends Context.Service<
  CatchUpBriefService,
  {
    /** Write the brief; a model failure answers `unavailable` with its reason. */
    readonly brief: (input: CatchUpBriefInput) => Effect.Effect<OrchestrationV2CatchUpBrief>;
  }
>()("t3/orchestration-v2/CatchUpBrief/CatchUpBriefService") {}

export const make = Effect.gen(function* () {
  const textGeneration = yield* TextGeneration.TextGeneration;
  const brief: CatchUpBriefService["Service"]["brief"] = Effect.fn("CatchUpBrief.brief")(
    function* (input) {
      const generate = textGeneration.catchUpBrief;
      if (generate === undefined) {
        return { unavailable: "This host cannot write catch-up briefs." };
      }
      return yield* generate(input).pipe(
        Effect.map((generated): OrchestrationV2CatchUpBrief =>
          generated.brief.length === 0
            ? { unavailable: "The small model returned an empty brief. Try again." }
            : { brief: generated.brief },
        ),
        Effect.tapError((cause) =>
          Effect.logWarning("Catch-up brief failed", { detail: cause.detail }),
        ),
        Effect.catch((cause) =>
          Effect.succeed({
            unavailable: `The small model that names threads could not write it: ${cause.detail}`,
          }),
        ),
      );
    },
  );
  return { brief } satisfies CatchUpBriefService["Service"];
});

export const layer = Layer.effect(CatchUpBriefService, make);

/**
 * The person's and the agent's settled messages finished after `since` and by `until`, oldest
 * first; a reply that started before the visit and finished while the person was away counts.
 */
export function messagesBetween(
  messages: ReadonlyArray<OrchestrationV2ConversationMessage>,
  since: string,
  until: string,
): CatchUpBriefInput["messages"] {
  const sinceMs = Date.parse(since);
  const untilMs = Date.parse(until);
  return messages.flatMap((message) =>
    message.role !== "system" &&
    !message.streaming &&
    DateTime.toEpochMillis(message.updatedAt) > sinceMs &&
    DateTime.toEpochMillis(message.updatedAt) <= untilMs
      ? [
          {
            role: message.role,
            // A task or monitor notice arrives as a user message the person did not write.
            text:
              message.notification === undefined
                ? message.text
                : `(Automatic notice, not written by the person) ${message.notification.summary}\n${message.text}`,
          },
        ]
      : [],
  );
}

/**
 * Answer the RPC: read the thread's recent messages, keep those the marker covers, and ask the
 * thread title model for a brief. Nothing here starts a run or writes to the thread.
 */
export const briefForThread = Effect.fn("CatchUpBrief.briefForThread")(
  function* (
    input: OrchestrationV2CatchUpBriefInput,
    services: {
      readonly briefs: CatchUpBriefService["Service"];
      readonly threads: ThreadManagementService.ThreadManagementService["Service"];
      readonly projects: ProjectStore.ProjectStoreV2["Service"];
      readonly serverSettings: ServerSettings.ServerSettingsService["Service"];
    },
  ) {
    const settings = yield* services.serverSettings.getSettings;
    if (!settings.catchUpEnabled) {
      return { unavailable: "Catch me up is turned off in Settings → Labs." };
    }
    const records = yield* services.threads.getThreadRecords(input.threadId, ["messages"], {
      messageRoles: ["user", "assistant"],
      recentMessageLimit: RECENT_MESSAGE_LIMIT,
    });
    const messages = messagesBetween(records.messages, input.since, input.until);
    if (messages.length === 0) return { unavailable: "No new messages since your last visit yet." };
    const project = yield* services.projects.get(records.thread.projectId);
    const cwd =
      records.thread.worktreePath ??
      Option.match(project, { onNone: () => NodeOS.tmpdir(), onSome: (row) => row.workspaceRoot });
    return yield* services.briefs.brief({
      cwd,
      threadTitle: records.thread.title,
      messages,
      modelSelection: resolveProjectSettings(settings, records.thread.projectId).settings
        .textGenerationModelSelection,
      projectId: records.thread.projectId,
    });
  },
  (effect): Effect.Effect<OrchestrationV2CatchUpBrief> =>
    effect.pipe(
      Effect.tapCause((cause) => Effect.logWarning("Catch-up brief could not run", cause)),
      Effect.orElseSucceed(() => ({ unavailable: "This chat could not be read for a brief." })),
    ),
);
