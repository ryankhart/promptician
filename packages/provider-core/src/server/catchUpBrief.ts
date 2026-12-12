// Custom build: "Catch me up", a short brief of what happened in a thread since the last visit.
import * as Schema from "effect/Schema";

import type { ModelSelection, ProjectId } from "@t3tools/contracts";

import { limitSection } from "./textGenerationUtils.ts";

export interface CatchUpBriefMessage {
  readonly role: "user" | "assistant";
  readonly text: string;
}

export interface CatchUpBriefInput {
  readonly cwd: string;
  readonly threadTitle?: string | undefined;
  /** The thread's messages since the last visit, oldest first. */
  readonly messages: ReadonlyArray<CatchUpBriefMessage>;
  readonly modelSelection: ModelSelection;
  /** The thread's project, so a fallback model honours that project's provider settings. */
  readonly projectId?: ProjectId | null | undefined;
}

export interface CatchUpBriefResult {
  readonly brief: string;
}

// Enough for a long afternoon of turns while keeping the small model's prompt bounded.
const TRANSCRIPT_LIMIT = 24_000;
const MESSAGE_LIMIT = 4_000;
export const CATCH_UP_BRIEF_MAX_LENGTH = 1_500;

const CATCH_UP_BRIEF_PROMPT = [
  "A person is coming back to a chat with a coding agent. Below is everything said in it since they last looked.",
  "Write them a short catch-up brief in plain, everyday words, as 2 to 5 bullet points starting with '- '.",
  "Cover what the agent did, what is finished, and what it is waiting on or needs from the person, if anything.",
  "Name concrete results (files, commits, numbers, links) when the messages give them. Do not invent anything.",
  "Write about the agent in the third person and address the person as 'you'. No heading, greeting or sign-off.",
].join("\n");

/** Keeps the newest messages when the whole stretch does not fit; the end says what is pending. */
function transcript(messages: ReadonlyArray<CatchUpBriefMessage>): string {
  const blocks = messages
    .filter((message) => message.text.trim().length > 0)
    .map(
      (message) =>
        `${message.role === "user" ? "Person" : "Agent"}:\n${limitSection(message.text.trim(), MESSAGE_LIMIT)}`,
    );
  const kept: string[] = [];
  let length = 0;
  for (const block of blocks.toReversed()) {
    if (kept.length > 0 && length + block.length > TRANSCRIPT_LIMIT) {
      kept.push("(Earlier messages left out.)");
      break;
    }
    kept.push(block);
    length += block.length + 2;
  }
  return kept.toReversed().join("\n\n");
}

export function buildCatchUpBriefPrompt(input: CatchUpBriefInput) {
  const title = input.threadTitle?.trim() ?? "";
  const prompt = [
    CATCH_UP_BRIEF_PROMPT,
    ...(title.length > 0 ? ["", `The chat is titled: ${title}`] : []),
    "",
    "The messages since their last visit, between the markers:",
    "<<<MESSAGES",
    transcript(input.messages),
    "MESSAGES>>>",
  ].join("\n");

  const outputSchema = Schema.Struct({ brief: Schema.String });

  return { prompt, outputSchema };
}

export function sanitizeCatchUpBrief(raw: string): string {
  const brief = raw.replace(/\r\n?/g, "\n").trim();
  if (brief.length <= CATCH_UP_BRIEF_MAX_LENGTH) return brief;
  const cut = brief.slice(0, CATCH_UP_BRIEF_MAX_LENGTH);
  const lastBreak = cut.lastIndexOf("\n");
  return `${(lastBreak > 0 ? cut.slice(0, lastBreak) : cut).trimEnd()}\n…`;
}
