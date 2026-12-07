// Replies to prompts a person didn't type put full detail under "For agents" and a short summary
// under "For Ryan"; chat folds the agent part so the reader sees the summary.
const headingWords = (text: string) =>
  text
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

/** A heading's plain text reads "For agents", ignoring case, emphasis, emoji and punctuation. */
export const isForAgentsHeading = (text: string) => headingWords(text) === "for agents";

/** The reader's section, which ends a "For agents" fold whatever its heading level. */
export const isForReaderHeading = (text: string) => headingWords(text) === "for ryan";

/** Cheap pre-check before parsing for a "For agents" heading. */
export const mayHaveForAgentsHeading = (markdown: string) => /for\W+agents/iu.test(markdown);
