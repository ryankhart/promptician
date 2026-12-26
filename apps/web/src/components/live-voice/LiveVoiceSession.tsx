import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { createPortal } from "react-dom";

import { serverEnvironment } from "../../state/server";
import { LiveVoiceComposerButton } from "./LiveVoiceComposerButton";
import { LiveVoiceDock } from "./LiveVoiceDock";
import { LiveVoiceFocus } from "./LiveVoiceFocus";
import { LiveVoiceTranscriptPanel } from "./LiveVoiceTranscriptPanel";
import type { LiveVoiceTaskStatus } from "./liveVoicePresentation";
import { useLiveVoice } from "./useLiveVoice";

export function LiveVoiceSession({
  environmentId,
  threadId,
  disabled,
  dockSlot,
  buttonSlot,
  taskStatus,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly disabled: boolean;
  readonly dockSlot: HTMLElement | null;
  readonly buttonSlot: HTMLElement | null;
  readonly taskStatus: LiveVoiceTaskStatus;
}) {
  const canStartLiveVoice = useAtomValue(
    serverEnvironment.codexVoiceSession.permissionAtom(environmentId),
  );
  const call = useLiveVoice(environmentId, threadId);
  const showLaunchButton = canStartLiveVoice && threadId !== null && buttonSlot !== null;
  const isOpen = call.phase !== "idle";

  return (
    <>
      {showLaunchButton
        ? createPortal(<LiveVoiceComposerButton call={call} disabled={disabled} />, buttonSlot)
        : null}
      {isOpen && call.view === "dock" && dockSlot !== null
        ? createPortal(<LiveVoiceDock call={call} />, dockSlot)
        : null}
      {isOpen && call.view === "transcript" ? (
        <LiveVoiceTranscriptPanel call={call} taskStatus={taskStatus} />
      ) : null}
      {isOpen && call.view === "focus" && typeof document !== "undefined"
        ? createPortal(<LiveVoiceFocus call={call} taskStatus={taskStatus} />, document.body)
        : null}
    </>
  );
}
