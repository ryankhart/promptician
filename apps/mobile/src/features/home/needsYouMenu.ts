// Custom build: the Needs you button's list on the Android thread list bar.
import type { MenuAction } from "@react-native-menu/menu";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import {
  listThreadsNeedingYou,
  resolveNeedsYouKind,
  type NeedsYouKind,
  type ThreadNeedingYou,
} from "@t3tools/client-runtime/state/thread-needs-you";
import { msg } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";

const KIND_LABELS: Record<NeedsYouKind, string> = {
  approval: msg("Approval"),
  input: msg("Question"),
  request: msg("Guest request"),
  limited: msg("Usage limit"),
  failed: msg("Failed"),
  done: msg("Done"),
};

const NOTHING_WAITING_ID = "needs-you:none";

export function needsYouActionId(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) {
  return `${thread.environmentId}:${thread.id}`;
}

/** Every thread waiting on the user, across all projects and connections, most urgent first. */
export function listMobileThreadsNeedingYou(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly now: string;
  readonly settlementEnvironmentIds?: ReadonlySet<string>;
  readonly snoozeEnvironmentIds?: ReadonlySet<string>;
}): ThreadNeedingYou<EnvironmentThreadShell>[] {
  return listThreadsNeedingYou({
    threads: filterVisibleThreadListThreads(input.threads),
    now: input.now,
    kindOf: resolveNeedsYouKind,
    settlementEnvironmentIds: input.settlementEnvironmentIds,
    snoozeEnvironmentIds: input.snoozeEnvironmentIds,
  });
}

/** One menu row per thread: its title, then why it waits, its project and how long. */
export function buildNeedsYouActions(input: {
  readonly entries: ReadonlyArray<ThreadNeedingYou<EnvironmentThreadShell>>;
  readonly projects: ReadonlyArray<Pick<EnvironmentProject, "environmentId" | "id" | "title">>;
  readonly nowMs: number;
  readonly m: MessageResolver;
}): MenuAction[] {
  if (input.entries.length === 0) {
    return [
      {
        id: NOTHING_WAITING_ID,
        title: input.m(msg("Nothing is waiting on you.")),
        attributes: { disabled: true },
      },
    ];
  }
  const projectTitles = new Map(
    input.projects.map((project) => [`${project.environmentId}:${project.id}`, project.title]),
  );
  return input.entries.map((entry) => {
    const project = projectTitles.get(`${entry.thread.environmentId}:${entry.thread.projectId}`);
    const waited =
      entry.sinceMs > 0
        ? formatCompactRelativeTime(new Date(entry.sinceMs).toISOString(), input.m, input.nowMs)
        : null;
    return {
      id: needsYouActionId(entry.thread),
      title: entry.thread.title,
      subtitle: [input.m(KIND_LABELS[entry.kind]), project, waited]
        .filter((part): part is string => part != null && part !== "")
        .join(" · "),
    };
  });
}
