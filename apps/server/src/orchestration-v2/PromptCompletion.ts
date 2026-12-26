// Custom build: ghost-text completion of the draft in the composer.
import * as NodeOS from "node:os";

import type {
  OrchestrationV2CompletePromptInput,
  OrchestrationV2PromptCompletion,
} from "@t3tools/contracts/orchestrationV2";
import type { PromptCompletionInput } from "@t3tools/provider-core/server/promptCompletion";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import type * as ProjectStore from "./ProjectStore.ts";
import type * as ThreadManagementService from "./ThreadManagementService.ts";

const EMPTY: OrchestrationV2PromptCompletion = { completion: "" };

export class PromptCompletionService extends Context.Service<
  PromptCompletionService,
  {
    /** Continue a draft; empty when the model fails or has nothing to add. */
    readonly complete: (
      input: PromptCompletionInput,
    ) => Effect.Effect<OrchestrationV2PromptCompletion>;
  }
>()("t3/orchestration-v2/PromptCompletion/PromptCompletionService") {}

export const make = Effect.gen(function* () {
  const textGeneration = yield* TextGeneration.TextGeneration;
  const complete: PromptCompletionService["Service"]["complete"] = Effect.fn(
    "PromptCompletion.complete",
  )(function* (input) {
    const generate = textGeneration.completePrompt;
    if (generate === undefined) return EMPTY;
    return yield* generate(input).pipe(
      Effect.tapError((cause) =>
        Effect.logWarning("Prompt completion failed", { detail: cause.detail }),
      ),
      Effect.orElseSucceed(() => EMPTY),
    );
  });
  return { complete } satisfies PromptCompletionService["Service"];
});

export const layer = Layer.effect(PromptCompletionService, make);

/**
 * Answer the RPC: read the thread's latest run for context when the client names one, then ask
 * the text generation model. The Labs switch being off, a blank draft, or any failure answers an
 * empty completion; a thread that cannot be read only loses its context.
 */
export const completeForThread = Effect.fn("PromptCompletion.completeForThread")(
  function* (
    input: OrchestrationV2CompletePromptInput,
    services: {
      readonly completion: PromptCompletionService["Service"];
      readonly threads: ThreadManagementService.ThreadManagementService["Service"];
      readonly projects: ProjectStore.ProjectStoreV2["Service"];
      readonly serverSettings: ServerSettings.ServerSettingsService["Service"];
    },
  ) {
    const settings = yield* services.serverSettings.getSettings;
    if (!settings.promptCompletionEnabled || input.draft.trim().length === 0) return EMPTY;
    const records =
      input.threadId === undefined
        ? Option.none()
        : yield* services.threads
            .getThreadRecords(input.threadId, ["messages"], {
              // An empty list reads no messages: a thread with no run yet has no context.
              messageRunIds: input.runId === undefined ? [] : [input.runId],
              messageRoles: ["user", "assistant"],
            })
            .pipe(Effect.option);
    const thread = Option.map(records, (found) => found.thread);
    const settled = Option.match(records, {
      onNone: () => [],
      onSome: (found) => found.messages.filter((message) => !message.streaming),
    });
    const projectId = Option.match(thread, {
      onNone: () => input.projectId ?? null,
      onSome: (found) => found.projectId,
    });
    const project = projectId === null ? Option.none() : yield* services.projects.get(projectId);
    const cwd =
      Option.getOrUndefined(thread)?.worktreePath ??
      Option.match(project, { onNone: () => NodeOS.tmpdir(), onSome: (row) => row.workspaceRoot });
    return yield* services.completion.complete({
      cwd,
      draft: input.draft,
      userMessage: settled.findLast((message) => message.role === "user")?.text,
      assistantReply: settled.findLast((message) => message.role === "assistant")?.text,
      modelSelection: resolveProjectSettings(settings, projectId).settings
        .textGenerationModelSelection,
      projectId,
    });
  },
  (effect): Effect.Effect<OrchestrationV2PromptCompletion> =>
    effect.pipe(
      Effect.tapCause((cause) => Effect.logDebug("Prompt completion skipped", cause)),
      Effect.orElseSucceed(() => EMPTY),
    ),
);
