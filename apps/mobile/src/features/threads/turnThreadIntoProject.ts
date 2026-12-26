import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ServerConfig } from "@t3tools/contracts/server";
import { useAtomValue } from "@effect/atom-react";
import * as Haptics from "expo-haptics";
import { getMessages, msg } from "gt-react-native";
import { useMemo } from "react";

import * as Dialog from "../../components/ui/Dialog";

import { appAtomRegistry } from "../../state/atom-registry";
import { useEnvironmentServerConfig } from "../../state/entities";
import { environmentProjects, projectEnvironment } from "../../state/projects";
import { readEnvironmentScope } from "../../state/session";

type ThreadProjectRef = Pick<
  EnvironmentThreadShell,
  "environmentId" | "projectId" | "worktreePath" | "lineage"
>;

/** A No project thread that already has its own folder, on a server that can promote it. */
function canPromoteThread(
  thread: ThreadProjectRef,
  config: ServerConfig | undefined,
  project: EnvironmentProject | null | undefined,
): boolean {
  if (thread.worktreePath === null || thread.lineage.sideChat) return false;
  if (config?.environment.capabilities.threadProjectFromScratch !== true) return false;
  return project?.isScratch === true;
}

export async function turnThreadIntoProject(thread: EnvironmentThreadShell): Promise<void> {
  const m = await getMessages();
  const title = m(msg("Could not turn thread into a project"));
  if (!readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope)) {
    Dialog.alert(title, m(msg("This connection cannot change threads.")));
    return;
  }
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.createFromThread,
    { environmentId: thread.environmentId, input: { threadId: thread.id } },
    { reportFailure: false },
  );
  if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
    const error = squashAtomCommandFailure(result);
    Dialog.alert(title, errorDisplayMessage(error, m) ?? m(msg("Try again.")));
  }
}

/**
 * Whether a thread row offers "Turn into project". Each row watches only its own project and
 * server config, so the menu stays current without every row re-rendering on any project change.
 */
export function useThreadProjectActions(thread: ThreadProjectRef): {
  readonly canTurnIntoProject: boolean;
} {
  const { environmentId, projectId, worktreePath, lineage } = thread;
  const config = useEnvironmentServerConfig(environmentId) ?? undefined;
  const project = useAtomValue(environmentProjects.projectAtom({ environmentId, projectId }));
  const canTurnIntoProject = canPromoteThread(
    { environmentId, projectId, worktreePath, lineage },
    config,
    project,
  );
  return useMemo(() => ({ canTurnIntoProject }), [canTurnIntoProject]);
}
