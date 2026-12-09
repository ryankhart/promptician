import { expect, it } from "vite-plus/test";

import {
  isForAgentsHeading,
  isForReaderHeading,
  mayHaveForAgentsHeading,
} from "./agentReplySections.ts";

it("reads For agents headings loosely", () => {
  for (const text of [
    "For agents",
    "FOR AGENTS:",
    "🤖 For agents",
    " for  agents ",
    "For-agents",
  ]) {
    expect(isForAgentsHeading(text)).toBe(true);
    expect(mayHaveForAgentsHeading(`## ${text}`)).toBe(true);
  }
  for (const text of ["For agents only", "Agents", "Before agents", "For Ryan"]) {
    expect(isForAgentsHeading(text)).toBe(false);
  }
  expect(isForReaderHeading("**For Ryan** 👋")).toBe(true);
  expect(isForReaderHeading("For agents")).toBe(false);
});
