import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

export function catchUpDeadline(completedAt: string | null | undefined, idleDays: number) {
  const end = completedAt ? Date.parse(completedAt) : NaN;
  return Number.isFinite(end) ? end + idleDays * 86_400_000 + 1 : null;
}

export interface FeedCatchUp {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

// The epoch also includes the full history on hosts that still expect a visit range.
export function wholeThreadBrief(threadId: ThreadId, until: string) {
  return { threadId, since: "1970-01-01T00:00:00.000Z", until };
}

const BULLET = /^\s*[-*•]\s+/;

/** The brief's lines, bullets marked and their "- " dropped, with keys stable per text. */
export function catchUpBriefLines(
  brief: string,
): ReadonlyArray<{ readonly key: string; readonly text: string; readonly bullet: boolean }> {
  return brief
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line, position) => ({
      key: `${position}:${line}`,
      text: line.replace(BULLET, ""),
      bullet: BULLET.test(line),
    }));
}
