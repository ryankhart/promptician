// Custom build: ghost-text completion of the draft in the composer.
import {
  acceptedPromptCompletion,
  livePromptCompletionRequest,
  PROMPT_COMPLETION_PAUSE_MS,
  promptCompletionRequestAfterPause,
  remainingPromptCompletion,
  type PromptCompletionRequest,
} from "@t3tools/client-runtime/prompt-completion";
import type { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useEffect, useState } from "react";

import { useServerConfigs } from "../../state/entities";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";

interface AskedPromptCompletion extends PromptCompletionRequest {
  /** Set once the model answers; the query is then released, so nothing asks again. */
  readonly answer?: string;
  readonly context: {
    readonly threadId?: ThreadId;
    readonly runId?: RunId;
    readonly projectId?: ProjectId;
  };
}

/**
 * Grey text that continues the draft once typing pauses, while the caret sits at its end.
 * Accepting it is the caller's job; Escape calls `dismiss`, which holds off until the draft
 * changes.
 */
export function usePromptCompletion(input: {
  readonly environmentId: EnvironmentId;
  /** Identifies the draft's thread, so a request never answers another thread's composer. */
  readonly threadKey: string;
  readonly threadId: ThreadId | undefined;
  readonly runId: RunId | undefined;
  readonly projectId: ProjectId | undefined;
  readonly draft: string;
  /** This session may operate the thread. */
  readonly active: boolean;
  /**
   * False while the chat is hidden (behind Settings), the caret is not at the end, a menu is
   * open, or the composer is busy. It hides the completion and holds off new requests, but keeps
   * one already asked for, so coming back shows it again without another model call.
   */
  readonly allowed: boolean;
}): {
  readonly completion: string | null;
  /** What is left to append for this exact draft, read when a key or click accepts it. */
  readonly remainderFor: (draft: string) => string | null;
  /**
   * Escape: hides the grey text and asks nothing more for this draft. Pass the editor's live
   * text when it may be ahead of the last render's draft.
   */
  readonly dismiss: (text?: string) => void;
  /** Asks nothing for `text`, a draft put in whole (a recalled or suggested prompt), not typed. */
  readonly hold: (text: string) => void;
} {
  const { environmentId, threadKey, threadId, runId, projectId, draft, allowed } = input;
  const [request, setRequest] = useState<AskedPromptCompletion | null>(null);
  const [failed, setFailed] = useState<PromptCompletionRequest | null>(null);
  const [opened, setOpened] = useState({ threadKey, draft });
  if (opened.threadKey !== threadKey) {
    // A request left from the thread before must not come back (and cost a call) on return.
    setOpened({ threadKey, draft });
    setRequest(null);
    setFailed(null);
  }
  if (request !== null && !draft.startsWith(request.draft)) {
    // Deleting into the asked draft drops it, so typing it again waits for a pause as usual.
    setRequest(null);
  }
  if (request?.context.runId !== undefined && runId === undefined) {
    // `/clear` armed after asking: an answer drawn from the old conversation no longer fits.
    setRequest(null);
  }
  const serverConfig = useServerConfigs().get(environmentId);
  const available =
    serverConfig?.environment.capabilities.promptCompletion === true &&
    serverConfig.settings.promptCompletionEnabled &&
    input.active;
  const [dismissed, setDismissed] = useState<PromptCompletionRequest | null>(null);
  const [held, setHeld] = useState<PromptCompletionRequest | null>(null);
  const live = available ? livePromptCompletionRequest(request, draft, threadKey) : null;
  const { data, error } = useEnvironmentQuery(
    live === null || live.answer !== undefined
      ? null
      : orchestrationEnvironment.v2.promptCompletion({
          environmentId,
          input: { draft: live.draft, ...live.context },
        }),
  );
  // The server answers its own failures with an empty completion, so an error here is the call
  // itself failing (a dropped connection): give up on this draft and ask again after more typing.
  if (error !== null && live !== null) {
    setFailed(live);
    setRequest(null);
  }
  if (data != null && live !== null && live.answer === undefined) {
    // Kept here rather than in the query, which a reconnect or remount would run again.
    setRequest({ ...live, answer: data.completion });
  }
  const answer = live?.answer ?? data?.completion;
  const accepted = acceptedPromptCompletion(live, answer, draft, threadKey);
  if (accepted !== null) {
    // The completion is in the draft now; asking nothing more for it until the person types on.
    setHeld({ draft: accepted, threadKey });
    setRequest(null);
  }
  const remainderFor = (text: string) =>
    allowed ? remainingPromptCompletion(live, answer, text, threadKey) : null;
  const completion = remainderFor(draft);
  const showing = completion !== null;
  const openedDraft = opened.threadKey === threadKey ? opened.draft : null;
  const dismissedDraft = dismissed?.threadKey === threadKey ? dismissed.draft : null;
  const failedDraft = failed?.threadKey === threadKey ? failed.draft : null;
  const heldDraft = held?.threadKey === threadKey ? held.draft : null;
  const asking = available && allowed;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for a pause in typing before asking the model
  useEffect(() => {
    if (!asking) return;
    const next = promptCompletionRequestAfterPause({
      draft,
      threadKey,
      showing,
      quietDrafts: [dismissedDraft, openedDraft, failedDraft, heldDraft],
      current: request,
      answer,
    });
    if (next === null) return;
    // The thread's run and project are fixed when asking, so a run starting later (from another
    // client) leaves the query alone instead of asking again for the same draft.
    const context = {
      ...(threadId === undefined ? {} : { threadId }),
      ...(runId === undefined ? {} : { runId }),
      ...(projectId === undefined ? {} : { projectId }),
    };
    const timer = window.setTimeout(
      () => setRequest({ ...next, context }),
      PROMPT_COMPLETION_PAUSE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [
    asking,
    draft,
    threadKey,
    threadId,
    runId,
    projectId,
    showing,
    dismissedDraft,
    openedDraft,
    failedDraft,
    heldDraft,
    request,
    answer,
  ]);

  return {
    completion,
    remainderFor,
    dismiss: (text = draft) => {
      setDismissed({ draft: text, threadKey });
      setRequest(null);
    },
    hold: (text) => {
      setHeld({ draft: text, threadKey });
      setRequest(null);
    },
  };
}
