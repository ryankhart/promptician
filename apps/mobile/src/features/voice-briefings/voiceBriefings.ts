// Custom build: voice briefings, what to say and when, apart from the phone's audio and threads.
import type { NeedsYouKind } from "@t3tools/client-runtime/state/thread-needs-you";

/** A thread that waits on the user, as the Needs you list sees it. */
export interface BriefingCandidate {
  /** The thread's scoped key (environment and thread). */
  readonly key: string;
  readonly environmentId: string;
  readonly threadId: string;
  readonly title: string;
  readonly kind: NeedsYouKind;
  /** When it started waiting, in ms (0 when unknown). */
  readonly sinceMs: number;
}

export interface Briefing extends BriefingCandidate {
  /** Changes each time the thread starts waiting again, so each wait is spoken once. */
  readonly identity: string;
}

/** Waits already spoken or already waiting when briefings started, newest last. */
export interface BriefingMemory {
  readonly seen: ReadonlyArray<string>;
  /** Environments whose threads had loaded at the last look. */
  readonly environments: ReadonlyArray<string>;
}

/** Only a wait this recent is news: older ones came back with a reconnect or a restart. */
export const BRIEFING_FRESH_MS = 2 * 60_000;
const SEEN_LIMIT = 500;

export function briefingIdentity(candidate: BriefingCandidate): string {
  return `${candidate.key}|${candidate.kind}|${candidate.sinceMs}`;
}

/**
 * The waits to speak about: new since the last look and recent. What already waits when an
 * environment's threads first load is only taken note of, so turning briefings on, opening the
 * app or a PC connecting later says nothing. `environments` are those with threads loaded now.
 */
export function nextBriefings(
  memory: BriefingMemory | null,
  candidates: ReadonlyArray<BriefingCandidate>,
  environments: ReadonlyArray<string>,
  nowMs: number,
): { readonly memory: BriefingMemory; readonly briefings: ReadonlyArray<Briefing> } {
  const seen = new Set(memory?.seen ?? []);
  const known = new Set(memory?.environments ?? []);
  const briefings: Briefing[] = [];
  const added: string[] = [];
  for (const candidate of candidates) {
    const identity = briefingIdentity(candidate);
    if (seen.has(identity)) continue;
    seen.add(identity);
    added.push(identity);
    if (!known.has(candidate.environmentId)) continue;
    if (candidate.sinceMs > 0 && nowMs - candidate.sinceMs > BRIEFING_FRESH_MS) continue;
    briefings.push({ ...candidate, identity });
  }
  // The oldest come first in the list, and a bounded list still covers every thread on screen.
  const kept = [...(memory?.seen ?? []), ...added].slice(-SEEN_LIMIT);
  return { memory: { seen: kept, environments: [...new Set(environments)] }, briefings };
}

/** Kinds where the user answers by writing to the thread, so the phone may listen afterwards. */
const ANSWERABLE: ReadonlySet<NeedsYouKind> = new Set(["done", "failed", "input"]);

export function briefingInvitesReply(kind: NeedsYouKind): boolean {
  return ANSWERABLE.has(kind);
}

/**
 * Whether a spoken reply may be sent by itself. A question card takes its answer in the card, not
 * the message box, so a reply to a question always stays a draft.
 */
export function briefingMaySendReply(kind: NeedsYouKind): boolean {
  return kind === "done" || kind === "failed";
}

function sentence(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

const QUESTION_CHARACTERS = 300;

function shortQuestion(question: string): string {
  const characters = Array.from(question.trim().replace(/\s+/g, " "));
  return characters.length <= QUESTION_CHARACTERS
    ? characters.join("")
    : `${characters.slice(0, QUESTION_CHARACTERS - 1).join("")}…`;
}

/** What the phone says, in one or two short sentences. */
export function briefingText(input: {
  readonly kind: NeedsYouKind;
  readonly title: string;
  readonly question?: string | null;
}): string {
  const title = input.title.trim().replace(/\s+/g, " ") || "A thread";
  switch (input.kind) {
    case "done":
      return `${title} finished.`;
    case "input":
      return input.question?.trim()
        ? `${title} is asking you something: ${sentence(shortQuestion(input.question))}`
        : `${title} is asking you something.`;
    case "approval":
      return `${title} needs your approval.`;
    case "request":
      return `${title} has a request waiting for you.`;
    case "failed":
      return `${title} failed.`;
    case "limited":
      return `${title} hit a usage limit.`;
  }
}

const FILLER = /^(?:u+h+|u+m+|h+m+|e+r+|a+h+|o+h+|mm+|hm+)$/i;

/**
 * Whether a spoken reply came through clearly enough to send without a look. The phone's speech
 * engine gives no confidence score, so this is cautious: two or more real words. Anything shorter
 * ("yes", a cough heard as "uh") stays a draft.
 */
export function spokenReplyIsClear(text: string): boolean {
  const words = text
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}']/gu, ""))
    .filter((word) => word.length > 0 && !FILLER.test(word));
  return words.length >= 2;
}

/** What dictation added to a draft that held `before`, or null when it added nothing. */
export function spokenAddition(before: string, after: string): string | null {
  if (!after.startsWith(before)) return after.trim() || null;
  return after.slice(before.length).trim() || null;
}
