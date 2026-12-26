import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { CommandId, ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  type RuntimeMode,
} from "@t3tools/contracts/providerPolicy";
import { resolveNewThreadRuntimeMode as resolveConfiguredRuntimeMode } from "@t3tools/shared/serverSettings";
import { getMessages, msg } from "gt-react-native";

import {
  buildModelOptions,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
  serverConfigForCwd,
} from "../../lib/modelOptions";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { readEnvironmentScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { stickyComposerModelSelectionAtom } from "../../state/use-composer-drafts";
import { resolveNewThreadRuntimeMode as resolveManagedRuntimeMode } from "../threads/thread-settings-options";

export type CreateLiveVoiceThreadResult =
  | { readonly ok: true; readonly threadId: ThreadId }
  | { readonly ok: false; readonly interrupted: boolean; readonly message: string };

/**
 * Persists a real thread on the environment before a live voice call starts.
 * Uses the provided draft settings when called from a draft, or resolves the
 * environment's default model/runtime settings when called from the assistant gesture.
 */
export async function createPersistedLiveVoiceThread(input: {
  readonly environmentId: EnvironmentId;
  readonly project: EnvironmentProject;
  readonly threadId?: ThreadId;
  readonly title?: string;
  readonly modelSelection?: ModelSelection | null;
  readonly runtimeMode?: RuntimeMode;
  readonly branch?: string | null;
  readonly worktreePath?: string | null;
}): Promise<CreateLiveVoiceThreadResult> {
  const m = await getMessages();
  if (!readEnvironmentScope(input.environmentId, AuthOrchestrationOperateScope)) {
    return {
      ok: false,
      interrupted: false,
      message: m(msg("This connection cannot create threads.")),
    };
  }

  const baseConfig = appAtomRegistry.get(serverEnvironment.configValueAtom(input.environmentId));
  const cwd = input.worktreePath ?? input.project.workspaceRoot;
  const serverConfig = serverConfigForCwd(baseConfig, cwd);

  const modelSelection = (() => {
    if (input.modelSelection) return input.modelSelection;
    const sticky = resolveDefaultableModelSelection(
      serverConfig,
      appAtomRegistry.get(stickyComposerModelSelectionAtom),
      input.project.id,
    );
    const projectDefault = resolveDefaultableModelSelection(
      serverConfig,
      input.project.defaultModelSelection ?? null,
      input.project.id,
    );
    const options = buildModelOptions(
      serverConfig,
      projectDefault ?? sticky,
      undefined,
      input.project.id,
    );
    const codex = options.filter(
      (option) => option.providerDriver === "codex" && !option.isUnavailable,
    );
    const instanceId =
      codex.find((option) => option.selection.instanceId === "codex")?.selection.instanceId ??
      codex[0]?.selection.instanceId;
    if (!instanceId) return null;
    return resolveNewTaskModelSelection({
      draftSelection: null,
      projectDefaultSelection: projectDefault?.instanceId === instanceId ? projectDefault : null,
      stickySelection: sticky?.instanceId === instanceId ? sticky : null,
      modelOptions: codex.filter((option) => option.selection.instanceId === instanceId),
    });
  })();

  if (!modelSelection) {
    return {
      ok: false,
      interrupted: false,
      message: m(msg("No model is available on this environment yet.")),
    };
  }

  const runtimeMode =
    input.runtimeMode ??
    resolveManagedRuntimeMode(
      undefined,
      serverConfig
        ? resolveConfiguredRuntimeMode(serverConfig.settings, modelSelection.instanceId)
        : DEFAULT_RUNTIME_MODE,
      serverConfig?.managedPolicy,
    );

  const threadId = input.threadId ?? ThreadId.make(uuidv4());
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.create,
    {
      environmentId: input.environmentId,
      input: {
        commandId: CommandId.make(uuidv4()),
        creationSource: "mobile",
        threadId,
        projectId: input.project.id,
        title: input.title ?? m(msg("New thread")),
        modelSelection,
        runtimeMode,
        interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
        branch: input.branch ?? null,
        worktreePath: input.worktreePath ?? null,
      },
    },
    { reportFailure: false },
  );

  if (result._tag === "Success") {
    return { ok: true, threadId };
  }
  const interrupted = isAtomCommandInterrupted(result);
  const error = squashAtomCommandFailure(result);
  return {
    ok: false,
    interrupted,
    message:
      errorDisplayMessage(error, m) ??
      (error instanceof Error
        ? error.message
        : m(msg("Could not create a thread for live voice."))),
  };
}

/** Cleans up a newly created empty thread if the user left the app before live voice opened. */
export function deleteUnusedLiveVoiceThread(
  environmentId: EnvironmentId,
  threadId: ThreadId,
): void {
  void runAtomCommand(
    appAtomRegistry,
    threadEnvironment.delete,
    { environmentId, input: { threadId, onlyIfUnused: true } },
    { reportFailure: false },
  );
}
