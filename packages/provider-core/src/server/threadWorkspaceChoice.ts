// Custom build: picks where a new thread works when auto worktree is on.
import * as Schema from "effect/Schema";

import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";

import { limitSection } from "./textGenerationUtils.ts";

export type ThreadWorkspaceChoice = "project_folder" | "worktree";

export interface ThreadWorkspaceChoiceThread {
  readonly title: string;
  readonly branch: string | null;
  readonly inWorktree: boolean;
  readonly working: boolean;
  readonly minutesSinceActivity: number;
  readonly latestMessage: string | null;
}

export interface ThreadWorkspaceChoiceInput {
  readonly cwd: string;
  readonly projectTitle: string;
  readonly message: string;
  /** Where the thread starts when the model cannot decide. */
  readonly fallback: ThreadWorkspaceChoice;
  /** The project's unsettled threads, newest first. */
  readonly otherThreads: ReadonlyArray<ThreadWorkspaceChoiceThread>;
  readonly modelSelection: ModelSelection;
  readonly projectId?: ProjectId | null | undefined;
}

export interface ThreadWorkspaceChoiceResult {
  readonly workspace: ThreadWorkspaceChoice;
  readonly reason: string;
}

const MESSAGE_LIMIT = 4_000;
const LATEST_MESSAGE_LIMIT = 240;
export const THREAD_WORKSPACE_CHOICE_MAX_THREADS = 15;

const INSTRUCTIONS = [
  "You decide where a coding agent starts a new chat in a Git project.",
  '- "project_folder": the project\'s own checkout. Every chat working there shares its files and its current branch.',
  '- "worktree": a new Git worktree, an isolated copy of the repository on a new branch of its own.',
  "",
  'Pick "worktree" when the new request will probably change files and either another unsettled chat is working in the project folder, where the two could step on each other\'s edits, or the change is a self-contained feature or fix that should land on its own branch.',
  'Pick "project_folder" when the request only asks a question, explains, researches, reviews or reads; when it continues, tests or depends on the uncommitted work of a chat in the project folder; when it has to act on the main checkout itself (its current branch, local settings, a running copy of the app, a release or deploy); or when the change is tiny and no other chat works in the project folder.',
].join("\n");

const formatThread = (thread: ThreadWorkspaceChoiceThread) => {
  const where = thread.inWorktree
    ? `its own worktree${thread.branch ? ` (branch ${thread.branch})` : ""}`
    : "the project folder";
  const activity = thread.working
    ? "working now"
    : `idle, last active ${thread.minutesSinceActivity} min ago`;
  const latest = thread.latestMessage?.replace(/\s+/g, " ").trim() ?? "";
  return [
    `- ${JSON.stringify(thread.title)}: in ${where}; ${activity}`,
    ...(latest.length > 0
      ? [
          `  latest message: ${JSON.stringify(
            latest.length > LATEST_MESSAGE_LIMIT
              ? `${latest.slice(0, LATEST_MESSAGE_LIMIT)}…`
              : latest,
          )}`,
        ]
      : []),
  ].join("\n");
};

export function buildThreadWorkspaceChoicePrompt(input: ThreadWorkspaceChoiceInput) {
  const threads = input.otherThreads.slice(0, THREAD_WORKSPACE_CHOICE_MAX_THREADS);
  const prompt = [
    INSTRUCTIONS,
    `When unsure, pick "${input.fallback}", the person's default.`,
    "",
    `Project: ${input.projectTitle}`,
    "",
    "Unsettled chats in this project, newest first:",
    threads.length === 0 ? "(none)" : threads.map(formatThread).join("\n"),
    "",
    "The new chat's first message, between the markers:",
    "<<<MESSAGE",
    limitSection(input.message.trim(), MESSAGE_LIMIT),
    "MESSAGE>>>",
    "",
    'Reply with the workspace and a reason of one short sentence, such as {"workspace":"worktree","reason":"Adds a feature while another chat edits the project folder."}.',
  ].join("\n");

  const outputSchema = Schema.Struct({
    workspace: Schema.Literals(["project_folder", "worktree"]),
    reason: Schema.String,
  });

  return { prompt, outputSchema };
}

export function sanitizeThreadWorkspaceChoiceReason(raw: string): string {
  const line = raw.replace(/\s+/g, " ").trim();
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}
