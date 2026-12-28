const headingWords = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function replyDetailsHeading(text: string) {
  const words = headingWords(text).toLowerCase();
  return words === "technical details" || words === "for agents" ? words : undefined;
}

export function isReplySummaryHeading(text: string, details: "technical details" | "for agents") {
  const words = headingWords(text);
  const lower = words.toLowerCase();
  if (lower === "summary") return true;
  // Only legacy reports use "For you" or "For <name>". Keep "For example" in the fold.
  if (details !== "for agents" || !lower.startsWith("for ") || lower === "for agents") return false;
  return (
    lower === "for you" ||
    words
      .slice(4)
      .split(" ")
      .every((word) => /^[\p{Lu}\p{Lt}\p{Lo}]/u.test(word))
  );
}

export const mayHaveReplyDetails = (markdown: string) =>
  /technical[\W_]+details|for[\W_]+agents/iu.test(markdown);
