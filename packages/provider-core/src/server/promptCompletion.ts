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
  const trimmedDraft = draft.trimEnd();
  const endsInSpace = /\s$/.test(draft);
  const lastWord = endsInSpace ? "" : (/\S+$/.exec(draft)?.[0] ?? "");
  const finishedWord = endsInSpace ? (/\S+$/.exec(trimmedDraft)?.[0] ?? "") : "";
  const repeated = repeatedPhraseLength(trimmedDraft, completion, endsInSpace);
  if (repeated > 0) {
    // The model repeated a few words before the last one ("for the" + "for the parser").
    completion = completion.slice(repeated);
    if (endsInSpace) completion = completion.trimStart();
  }
  if (
    trimmedDraft.length > 0 &&
    completion.startsWith(trimmedDraft) &&
    // After a space the draft's last word is finished: "Test " + "TestRunner" is a new word.
    (!endsInSpace || !/\S/.test(completion.charAt(trimmedDraft.length)))
  ) {
    completion = completion.slice(trimmedDraft.length);
    if (endsInSpace) completion = completion.trimStart();
  } else if (
    finishedWord.length > 0 &&
    completion.slice(0, finishedWord.length).toLowerCase() === finishedWord.toLowerCase() &&
    !/\S/.test(completion.charAt(finishedWord.length))
  ) {
    // The model repeated the last word even though the draft already ended in a space.
    completion = completion.slice(finishedWord.length).trimStart();
  } else if (
    lastWord.length > 0 &&
    completion.slice(0, lastWord.length).toLowerCase() === lastWord.toLowerCase()
  ) {
    completion = completion.slice(lastWord.length);
  } else if (lastWord.length > 0 && completion.length > 0) {
    // The model skipped the word it was asked to repeat, so it most likely started the next one.
    completion = ` ${completion}`;
  }
  completion = completion.split("\n", 1)[0] ?? "";
  if (completion.length > PROMPT_COMPLETION_MAX_LENGTH) {
    const cut = completion.slice(0, PROMPT_COMPLETION_MAX_LENGTH);
    const lastSpace = cut.lastIndexOf(" ");
    completion = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  }
  completion = completion.trimEnd();
  return completion.trim().length === 0 ? "" : completion;
}

const MAX_REPEATED_WORDS = 6;

/**
 * How many leading characters of the completion repeat the draft's last few words, up to (not
 * including) the word the model was asked to start with. 0 when it repeats one word or none.
 */
function repeatedPhraseLength(trimmedDraft: string, completion: string, endsInSpace: boolean) {
  const draftWords = trimmedDraft.split(/\s+/).filter((word) => word.length > 0);
  const leading = [...completion.matchAll(/(\S+)(\s*)/g)].slice(0, MAX_REPEATED_WORDS);
  for (
    let count = Math.min(MAX_REPEATED_WORDS, draftWords.length, leading.length);
    count >= 2;
    count--
  ) {
    const tail = draftWords.slice(-count).map((word) => word.toLowerCase());
    const head = leading.slice(0, count).map((match) => (match[1] ?? "").toLowerCase());
    const last = count - 1;
    const sameStart = tail.slice(0, last).every((word, index) => word === head[index]);
    const headLast = head[last] ?? "";
    const tailLast = tail[last] ?? "";
    const lastMatches = endsInSpace ? headLast === tailLast : headLast.startsWith(tailLast);
    if (!sameStart || !lastMatches) continue;
    const kept = endsInSpace ? count : last;
    return leading.slice(0, kept).reduce((length, match) => length + match[0].length, 0);
  }
  return 0;
}
