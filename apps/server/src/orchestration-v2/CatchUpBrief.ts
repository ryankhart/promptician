// Custom build: "Summarize thread", a short brief of the current state of a thread.
import * as NodeOS from "node:os";

import type {
  OrchestrationV2CatchUpBrief,
  OrchestrationV2CatchUpBriefInput,
  OrchestrationV2ConversationMessage,
} from "@t3tools/contracts/orchestrationV2";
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
const RECENT_MESSAGE_LIMIT = 2_000;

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
  until?: string,
): CatchUpBriefInput["messages"] {
  const sinceMs = Date.parse(since);
  const untilMs = until === undefined ? Infinity : Date.parse(until);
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
      return { unavailable: "Summarize thread is turned off in Settings → Labs." };
    }
    const fullThread = Date.parse(input.since) === 0;
    const records = yield* services.threads.getThreadRecords(
      input.threadId,
      ["messages", "turnItems"],
      {
        turnItemTypes: ["compaction"],
        messageRoles: ["user", "assistant"],
        recentMessageLimit: fullThread ? RECENT_MESSAGE_LIMIT + 1 : 200,
      },
    );
    // Older clients still ask for the slice after their last visit.
    const until = fullThread ? undefined : input.until;
    let since = input.since;
    let summary: string | undefined;
    if (fullThread) {
      for (const item of records.turnItems) {
        if (
          item.type !== "compaction" ||
          item.status !== "completed" ||
          !item.summary?.trim() ||
          item.parentItemId != null
        )
          continue;
        const end = item.completedAt ?? item.updatedAt;
        if (DateTime.toEpochMillis(end) > Date.parse(since)) {
          since = DateTime.formatIso(end);
          summary = item.summary.trim();
        }
      }
    }
    const settled = messagesBetween(records.messages, since, until);
    const messages = settled.slice(-RECENT_MESSAGE_LIMIT);
    if (!summary && messages.length === 0)
      return {
        unavailable: fullThread
          ? "No completed messages to recap yet."
          : "No new messages since your last visit yet.",
      };
    const project = yield* services.projects.get(records.thread.projectId);
    const cwd =
      records.thread.worktreePath ??
      Option.match(project, { onNone: () => NodeOS.tmpdir(), onSome: (row) => row.workspaceRoot });
    return yield* services.briefs.brief({
      cwd,
      threadTitle: records.thread.title,
      messages,
      ...(summary ? { summary } : {}),
      ...(settled.length > messages.length ? { truncated: true } : {}),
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
