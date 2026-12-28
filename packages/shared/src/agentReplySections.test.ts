import { expect, it } from "vite-plus/test";

import {
  replyDetailsHeading,
  isReplySummaryHeading,
  mayHaveReplyDetails,
} from "./agentReplySections.ts";

it("recognizes detail headings despite decoration, without matching extra words", () => {
  for (const text of [
    "For agents",
    "FOR AGENTS:",
    "🤖 For agents",
    " for  agents ",
    "For-agents",
    "Technical details",
    "🔎 TECHNICAL DETAILS:",
    "🛠️ Technical details",
    "Technical **details**",
  ]) {
    expect(replyDetailsHeading(text)).toBeDefined();
    expect(mayHaveReplyDetails(`## ${text}`)).toBe(true);
  }
  for (const text of [
    "For agents only",
    "Agents",
    "Before agents",
    "For Ryan",
    "Technical details here",
  ]) {
    expect(replyDetailsHeading(text)).toBeUndefined();
  }
});

it("recognizes nested summaries and legacy readers without configuring a name", () => {
  for (const text of [
    "**For Ryan** 👋",
    "For Alex",
    "For you",
    "For Zoë Lee",
    "For 李",
    "Summary:",
  ]) {
    expect(isReplySummaryHeading(text, "for agents"), text).toBe(true);
  }
  for (const text of ["For agents", "For example", "Checks", "Summary of changes"]) {
    expect(isReplySummaryHeading(text, "for agents"), text).toBe(false);
  }
  expect(isReplySummaryHeading("**SUMMARY**", "technical details")).toBe(true);
  expect(isReplySummaryHeading("For Alex", "technical details")).toBe(false);
});
