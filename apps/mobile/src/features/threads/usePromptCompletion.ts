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
 * Grey text that continues the draft once typing pauses, while the caret sits at its end. The
 * editor draws it and appends it when tapped, so this only decides what to show.
 */
export function usePromptCompletion(input: {
  readonly environmentId: EnvironmentId;
  /** Identifies the draft's thread, so a request never answers another thread's composer. */
  readonly threadKey: string;
  readonly threadId: ThreadId | undefined;
  readonly runId: RunId | undefined;
  readonly projectId: ProjectId | undefined;
  readonly draft: string;
  /** The machine offers it, its Labs switch is on, and this session may operate the thread. */
  readonly available: boolean;
  /**
   * False while the composer is hidden or unfocused, the caret is not at the end, a menu is open
   * or the composer is busy. It hides the completion and holds off new requests, but keeps one
   * already asked for, so moving the caret away and back shows it again without a model call.
   */
  readonly allowed: boolean;
}): {
  readonly completion: string | null;
  /** Asks nothing for `text`, a draft put in whole (a picked suggestion) rather than typed. */
  readonly hold: (text: string) => void;
} {
  const { environmentId, threadKey, threadId, runId, projectId, draft, available, allowed } = input;
  const [request, setRequest] = useState<AskedPromptCompletion | null>(null);
  const [failed, setFailed] = useState<PromptCompletionRequest | null>(null);
  const [held, setHeld] = useState<PromptCompletionRequest | null>(null);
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
  const completion = allowed ? remainingPromptCompletion(live, answer, draft, threadKey) : null;
  const showing = completion !== null;
  const openedDraft = opened.threadKey === threadKey ? opened.draft : null;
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
      quietDrafts: [openedDraft, failedDraft, heldDraft],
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
    const timer = setTimeout(() => setRequest({ ...next, context }), PROMPT_COMPLETION_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [
    asking,
    draft,
    threadKey,
    threadId,
    runId,
    projectId,
    showing,
    openedDraft,
    failedDraft,
    heldDraft,
    request,
    answer,
  ]);

  return {
    completion,
    hold: (text) => {
      setHeld({ draft: text, threadKey });
      setRequest(null);
    },
  };
}
