// Custom build: ghost-text completion of the draft in the composer, shared by web and mobile.

/** How long typing must pause before the model is asked to continue the draft. */
export const PROMPT_COMPLETION_PAUSE_MS = 700;
const MIN_DRAFT_LENGTH = 4;
const MAX_DRAFT_LENGTH = 4_000;

/** A draft the composer asked the model to continue, and the thread it was asked for. */
export interface PromptCompletionRequest {
  readonly draft: string;
  readonly threadKey: string;
}

/**
 * Whether a draft with the caret at its end is worth continuing. A slash command, skill or
 * mention still being typed opens its own menu, so it gets no completion.
 */
export function promptCompletionWanted(draft: string): boolean {
  if (draft.length > MAX_DRAFT_LENGTH || draft.trim().length < MIN_DRAFT_LENGTH) return false;
  return !/(?:^|\s)[/$@]\S*$/.test(draft);
}

/**
 * What is left to show of a completion once the person has typed on: the rest of the
 * requested draft plus its completion after the current draft, or null when typing left it.
 */
export function remainingPromptCompletion(
  request: PromptCompletionRequest | null,
  completion: string | undefined,
  draft: string,
  threadKey: string,
): string | null {
  if (request === null || request.threadKey !== threadKey || !completion) return null;
  if (!draft.startsWith(request.draft)) return null;
  const full = request.draft + completion;
  if (!full.startsWith(draft)) return null;
  const rest = full.slice(draft.length);
  return rest.trim().length > 0 ? rest : null;
}

/**
 * The draft with the whole completion in it (accepted, or typed out), or null. Its request is
 * done: keeping it mounted would ask the model again for the old draft if the query remounts.
 */
export function acceptedPromptCompletion(
  request: PromptCompletionRequest | null,
  completion: string | undefined,
  draft: string,
  threadKey: string,
): string | null {
  if (request === null || request.threadKey !== threadKey || !completion) return null;
  const full = request.draft + completion;
  return draft.startsWith(full) ? full : null;
}

/**
 * The request to keep mounted for the current draft. Typing on past a pending request keeps
 * it, since its answer may still fit; deleting into it or switching threads drops it, which
 * cancels its model call.
 */
export function livePromptCompletionRequest<Request extends PromptCompletionRequest>(
  request: Request | null,
  draft: string,
  threadKey: string,
): Request | null {
  return request !== null && request.threadKey === threadKey && draft.startsWith(request.draft)
    ? request
    : null;
}

/**
 * The request a pause in typing should start, or null to keep what is there. Quiet drafts (one
 * Escape dismissed, the one a thread opened with) and an accepted completion ask nothing; a
 * request still waiting on the model is kept while typing only finishes its last word, but
 * replaced once a new word starts, as its answer would no longer fit what is in the box.
 */
export function promptCompletionRequestAfterPause(input: {
  readonly draft: string;
  readonly threadKey: string;
  readonly showing: boolean;
  readonly quietDrafts: ReadonlyArray<string | null>;
  readonly current: PromptCompletionRequest | null;
  /** The completion the current request got; undefined while it is still waiting. */
  readonly answer: string | undefined;
}): PromptCompletionRequest | null {
  const { draft, threadKey, current } = input;
  if (input.showing || input.quietDrafts.includes(draft) || !promptCompletionWanted(draft)) {
    return null;
  }
  if (current !== null && current.threadKey === threadKey) {
    if (current.draft === draft) return null;
    const typed = draft.slice(current.draft.length);
    const startedWord = /\s$/.test(current.draft)
      ? typed.trim().length > 0
      : /\s/.test(typed.trimEnd());
    // Still waiting, or the model had no guess: either way, ask again only once a new word starts.
    const noAnswerYet = input.answer === undefined || input.answer === "";
    if (noAnswerYet && draft.startsWith(current.draft) && !startedWord) {
      return null;
    }
    if (input.answer && current.draft + input.answer === draft) return null;
  }
  return { draft, threadKey };
}
