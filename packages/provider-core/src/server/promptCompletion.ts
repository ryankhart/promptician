// Custom build: ghost-text completion of the draft in the composer.
import * as Schema from "effect/Schema";

import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";

import { limitSection } from "./textGenerationUtils.ts";

export interface PromptCompletionInput {
  readonly cwd: string;
  /** The draft up to the caret. */
  readonly draft: string;
  /** The person's latest sent message in the thread, when there is one. */
  readonly userMessage?: string | undefined;
  /** The agent's latest reply in the thread, when there is one. */
  readonly assistantReply?: string | undefined;
  readonly modelSelection: ModelSelection;
  /** The draft's project, so a fallback model honours that project's provider settings. */
  readonly projectId?: ProjectId | null | undefined;
}

export interface PromptCompletionResult {
  readonly completion: string;
}

const DRAFT_TAIL_LIMIT = 2_000;
const USER_MESSAGE_LIMIT = 1_500;
const REPLY_TAIL_LIMIT = 3_000;
export const PROMPT_COMPLETION_MAX_LENGTH = 160;

const PROMPT_COMPLETION_PROMPT = [
  "You autocomplete a message that a person is typing to a coding agent.",
  "Continue their draft from exactly where it stops, the way their phone keyboard or editor would.",
  "Write in their voice, language and style. Finish the current sentence or thought in at most 15 words; do not start a new paragraph or add a sign-off.",
  "Start the completion with the draft's last word, finished if it is cut off, then the words that follow. Repeat nothing before that word.",
  'For example, the draft "Please add a te" gives "test for the parser", and "Run the" gives "the full test suite".',
  "If the draft ends in a space, start with the next word instead.",
  "Use the conversation, when given, to guess what they mean. Return an empty completion when you cannot guess with reasonable confidence.",
].join("\n");

const tail = (text: string, limit: number) =>
  text.length <= limit ? text : `…${text.slice(text.length - limit)}`;

export function buildPromptCompletionPrompt(input: PromptCompletionInput) {
  const userMessage = input.userMessage?.trim() ?? "";
  const assistantReply = input.assistantReply?.trim() ?? "";
  const conversation =
    userMessage.length > 0 || assistantReply.length > 0
      ? [
          "",
          "The person's previous message:",
          userMessage.length > 0 ? limitSection(userMessage, USER_MESSAGE_LIMIT) : "(none)",
          "",
          "The agent's reply to it:",
          assistantReply.length > 0 ? tail(assistantReply, REPLY_TAIL_LIMIT) : "(none)",
        ]
      : [];
  const prompt = [
    PROMPT_COMPLETION_PROMPT,
    ...conversation,
    "",
    "The draft, between the markers:",
    "<<<DRAFT",
    tail(input.draft, DRAFT_TAIL_LIMIT),
    "DRAFT>>>",
  ].join("\n");

  const outputSchema = Schema.Struct({ completion: Schema.String });

  return { prompt, outputSchema };
}

/**
 * The text to append to the draft, cut to one line and a short length. The model repeats the
 * draft's last word so the join is unambiguous: models drop a leading space too often to tell
 * "the" + " test" from "te" + "st" otherwise.
 */
export function sanitizePromptCompletion(draft: string, raw: string): string {
  // One line only, cut before the echo checks so a reply like "the\nfull suite" is seen as "the".
  let completion = (raw.replace(/\r\n?/g, "\n").trimStart().split("\n", 1)[0] ?? "").trimEnd();
  if (!completion) return "";
  const endsInSpace = /\s$/.test(draft);
  const repeated = repeatedPrefixLength(draft, completion, endsInSpace);
  if (repeated > 0) {
    completion = completion.slice(repeated);
    if (endsInSpace) completion = completion.trimStart();
  } else if (!endsInSpace && draft.length > 0) {
    // The model skipped the word it was asked to repeat, so it most likely started the next one.
    completion = ` ${completion}`;
  }
  completion = dropTrailingEcho(draft, completion);
  if (completion.length > PROMPT_COMPLETION_MAX_LENGTH) {
    const cut = completion.slice(0, PROMPT_COMPLETION_MAX_LENGTH);
    const lastSpace = cut.lastIndexOf(" ");
    completion = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  }
  return completion.trimEnd();
}

// A reply can finish the sentence before repeating it. Keep the part that finishes it, even
// if the person has already typed those characters by the time the reply arrives.
function dropTrailingEcho(draft: string, completion: string) {
  const full = draft + completion;
  for (const gap of completion.matchAll(/\s+/g)) {
    if (gap.index >= PROMPT_COMPLETION_MAX_LENGTH) break;
    const echo = completion.slice(gap.index + gap[0].length);
    if (!/\s/.test(echo)) break;
    const end = draft.length + gap.index;
    const start = end - echo.length;
    if (start < 0 || start >= draft.length) continue;
    if (start > 0 && !/\s/.test(draft.charAt(start - 1))) continue;
    if (full.endsWith(echo, end)) return completion.slice(0, gap.index);
  }
  return completion;
}

/** Match the longest draft suffix, from one unfinished word to a whole echoed sentence. */
function repeatedPrefixLength(draft: string, completion: string, endsInSpace: boolean) {
  const draftWords = draft.match(/\S+/g) ?? [];
  const lastWord = draftWords.at(-1);
  if (!lastWord) return 0;
  const tail = draftWords.map((word) => word.toLowerCase());
  const head = Array.from(completion.matchAll(/\S+/g), (match) => ({
    word: match[0].toLowerCase(),
    start: match.index,
    length: match[0].length,
  }));
  const last = lastWord.toLowerCase();

  for (let count = Math.min(tail.length, head.length); count > 0; count--) {
    // The model can echo a sentence directly or after the last word it was asked to finish.
    for (const offset of [0, 1]) {
      const end = offset + count - 1;
      const match = head[end];
      if (!match || (offset === 1 && match.word !== head[0]?.word)) continue;
      // After a space the last word is finished: "Test " + "TestRunner" is a new word.
      if (endsInSpace ? match.word !== last : !match.word.startsWith(last)) continue;
      let matched = 1;
      while (matched < count && tail.at(-1 - matched) === head[end - matched]?.word) matched++;
      if (matched === count) {
        return match.start + (match.word === last ? match.length : lastWord.length);
      }
    }
  }
  return 0;
}
