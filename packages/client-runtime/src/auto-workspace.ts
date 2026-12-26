import { msg, mSource, type M } from "gt-i18n";
import {
  ORCHESTRATION_V2_WORKSPACE_PREPARATION_FAILURE_CODE,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadStructureTurnItem } from "./state/models.ts";

export interface AutoWorkspaceOutcome {
  readonly messageId: OrchestrationV2Run["userMessageId"];
  readonly workspace: "project_folder" | "worktree";
  readonly phase: "creating" | "ready" | "failed" | "cancelled";
  readonly reason: string;
  readonly fallback: boolean;
}

export function autoWorkspaceOutcomes(
  runs: ReadonlyArray<OrchestrationV2Run>,
  items: ReadonlyArray<ThreadStructureTurnItem>,
): ReadonlyArray<AutoWorkspaceOutcome> {
  return runs.flatMap((run) => {
    const strategy = run.workspacePreparation;
    const decision = strategy?.autoDecision;
    if (!decision || !strategy) return [];
    const preparation = items.find(
      (item) =>
        item.runId === run.id &&
        item.type === "command_execution" &&
        (("isWorkspacePreparation" in item && item.isWorkspacePreparation === true) ||
          item.input === "Preparing workspace"),
    );
    const ready =
      preparation?.status === "completed" || run.startedAt !== null || run.status === "starting";
    const cancelled =
      run.status === "cancelled" ||
      run.status === "interrupted" ||
      items.some(
        (item) =>
          item.runId === run.id &&
          item.type === "error" &&
          item.status === "failed" &&
          item.failure.code === ORCHESTRATION_V2_WORKSPACE_PREPARATION_FAILURE_CODE &&
          item.failure.message === "Workspace preparation failed: Worktree setup cancelled.",
      );
    const phase =
      ready || strategy.type === "root"
        ? "ready"
        : cancelled
          ? "cancelled"
          : preparation?.status === "failed" || run.status === "failed"
            ? "failed"
            : "creating";
    return [
      {
        messageId: run.userMessageId,
        workspace: strategy.type === "root" ? ("project_folder" as const) : ("worktree" as const),
        phase,
        reason: decision.reason,
        fallback: decision.fallback,
      },
    ];
  });
}

export function autoWorkspaceOutcomeLabel(outcome: AutoWorkspaceOutcome, resolve: M = mSource) {
  switch (outcome.phase) {
    case "creating":
      return resolve(msg("Creating new worktree…"));
    case "failed":
      return resolve(msg("Worktree setup failed"));
    case "cancelled":
      return resolve(msg("Worktree setup cancelled"));
    case "ready":
      return resolve(
        outcome.workspace === "project_folder"
          ? msg("Using project folder")
          : msg("Using new worktree"),
      );
  }
}
