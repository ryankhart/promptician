import { useIsFocused } from "@react-navigation/native";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AppState, BackHandler, Keyboard, Platform } from "react-native";

import { OverlayPortal } from "../../components/ui/OverlayPortal";
import { assistantModule } from "../assistant/assistantModule";
import { stopReadAloud } from "../read-aloud/readAloudPlayer";
import { talkMode } from "../talk-mode/talkModeRuntime";
import { isTranscribingDictation, useGlobalVoiceInput } from "../voice-input/VoiceInputProvider";
import {
  clearPendingLiveVoiceStart,
  subscribePendingLiveVoiceStart,
  takePendingLiveVoiceStart,
} from "./liveVoiceLaunch";
import {
  isLiveVoiceCallActive,
  isLiveVoiceOverlayVisible,
  type LiveVoiceTaskStatus,
} from "./liveVoicePresentation";
import { LiveVoiceDock, LiveVoiceFocusView, LiveVoiceTranscriptSheet } from "./LiveVoiceViews";
import { useLiveVoice } from "./useLiveVoice";

let keepAwakeSequence = 0;

export interface LiveVoiceStartRequest {
  readonly id: number;
  readonly view: "focus" | "dock";
}

/**
 * Owns the `useLiveVoice` session for one thread so caption and timer updates stay
 * isolated from the thread feed and switching Focus / Dock / Transcript never remounts
 * the invisible WebView transport.
 */
export function LiveVoiceThreadSession(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly taskStatus: LiveVoiceTaskStatus;
  readonly startRequest: LiveVoiceStartRequest | null;
  readonly onActiveChange: (active: boolean) => void;
}) {
  const screenFocused = useIsFocused();
  const { call, transport } = useLiveVoice(props.environmentId, props.threadId);
  const { session: voiceInputSession } = useGlobalVoiceInput();
  const [returnView, setReturnView] = useState<"focus" | "dock">("dock");
  const handledRequestIdRef = useRef(0);

  const isActive = isLiveVoiceCallActive(call.phase);
  const isVisible = isLiveVoiceOverlayVisible(call.phase);
  const captionPulse =
    call.entries.length === 0
      ? 0
      : call.entries.length * 10_000 + (call.entries.at(-1)?.text.length ?? 0);

  const stopCompetingAudio = useEffectEvent(() => {
    talkMode.stop();
    stopReadAloud();
    voiceInputSession.controller.cancel();
  });

  const startCall = useEffectEvent((view: "focus" | "dock") => {
    if (props.threadId === null) return;
    stopCompetingAudio();
    if (view === "focus") Keyboard.dismiss();
    call.start(view);
  });

  const endCall = useEffectEvent(() => {
    call.end();
  });

  const reportActiveChange = useEffectEvent((active: boolean) => {
    props.onActiveChange(active);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- informs the composer whether live voice owns the microphone so dictation cannot overlap
  useEffect(() => {
    reportActiveChange(isActive);
    return () => {
      reportActiveChange(false);
    };
  }, [isActive]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels competing audio whenever a live voice session becomes active
  useEffect(() => {
    if (!isActive) return;
    stopCompetingAudio();
  }, [isActive]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- prevents overlap if dictation starts elsewhere while a live voice call is active
  useEffect(() => {
    if (!isActive) return;
    return voiceInputSession.subscribe(() => {
      const phase = voiceInputSession.getSnapshot().state.phase;
      if (phase === "preparing" || phase === "recording") {
        endCall();
      }
    });
  }, [isActive, voiceInputSession]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ends live voice when the owning thread screen loses focus in the native stack
  useEffect(() => {
    if (screenFocused) return;
    if (isActive) endCall();
  }, [isActive, screenFocused]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ends connected live voice on backgrounding; connecting relies on useLiveVoice's permission-aware guard
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      clearPendingLiveVoiceStart();
      if (call.phase === "listening" || call.phase === "speaking") {
        endCall();
      }
    });
    return () => subscription.remove();
  }, [call.phase]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the screen awake while a live voice call is active
  useEffect(() => {
    if (!isActive) return;
    const tag = `live-voice-${(keepAwakeSequence += 1)}`;
    const activation = activateKeepAwakeAsync(tag);
    void activation.catch(() => {});
    return () => {
      void activation.then(() => deactivateKeepAwake(tag)).catch(() => {});
    };
  }, [isActive]);

  const tryConsumePendingLaunch = useEffectEvent(() => {
    if (props.threadId === null || !screenFocused || isActive) return;
    if (AppState.currentState !== "active") return;
    if (isTranscribingDictation()) return;
    const pending = takePendingLiveVoiceStart(props.environmentId, props.threadId);
    if (!pending) return;
    if (pending.source === "assistant" && assistantModule && !assistantModule.isLaunchCurrent()) {
      return;
    }
    startCall(pending.view);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts armed Focus or Dock calls once the persisted thread screen mounts and focuses
  useEffect(() => {
    if (props.threadId === null || !screenFocused) return;
    tryConsumePendingLaunch();
    const unsubscribe = subscribePendingLiveVoiceStart(() => tryConsumePendingLaunch());
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tryConsumePendingLaunch();
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, [screenFocused, props.threadId]);

  const handleStartRequest = useEffectEvent((request: LiveVoiceStartRequest) => {
    if (request.id === handledRequestIdRef.current) return;
    handledRequestIdRef.current = request.id;
    if (isActive) {
      const nextView = call.view === "dock" ? "focus" : request.view;
      if (nextView === "focus") Keyboard.dismiss();
      call.setView(nextView);
      return;
    }
    startCall(request.view);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- bridges imperative composer button taps into the isolated live voice controller
  useEffect(() => {
    if (props.startRequest === null) return;
    handleStartRequest(props.startRequest);
  }, [props.startRequest]);

  const handleHardwareBack = useEffectEvent(() => {
    if (!isVisible) return false;
    if (call.view === "focus") {
      if (call.phase === "error") {
        call.end();
      } else {
        setReturnView("dock");
        call.setView("dock");
      }
      return true;
    }
    if (call.view === "transcript") {
      if (call.phase === "error") {
        call.end();
      } else {
        call.setView(returnView);
      }
      return true;
    }
    return false;
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- intercepts Android back in Focus or Transcript overlays without popping the thread route
  useEffect(() => {
    if (Platform.OS !== "android" || !isVisible) return;
    if (call.view !== "focus" && call.view !== "transcript") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", handleHardwareBack);
    return () => subscription.remove();
  }, [call.view, isVisible]);

  const openFocus = () => {
    Keyboard.dismiss();
    setReturnView("focus");
    call.setView("focus");
  };

  const openDock = () => {
    setReturnView("dock");
    call.setView("dock");
  };

  const openTranscript = () => {
    if (call.view === "focus" || call.view === "dock") {
      setReturnView(call.view);
    }
    Keyboard.dismiss();
    call.setView("transcript");
  };

  const retryCall = () => {
    const view = call.view === "focus" ? "focus" : "dock";
    startCall(view);
  };

  return (
    <>
      {transport}
      {isVisible && call.view === "dock" ? (
        <LiveVoiceDock
          call={call}
          captionPulse={captionPulse}
          onExpand={openFocus}
          onOpenTranscript={openTranscript}
          onRetry={retryCall}
        />
      ) : null}
      {isVisible && call.view === "focus" ? (
        <OverlayPortal>
          <LiveVoiceFocusView
            call={call}
            taskStatus={props.taskStatus}
            captionPulse={captionPulse}
            onMinimize={openDock}
            onOpenTranscript={openTranscript}
            onRetry={retryCall}
          />
        </OverlayPortal>
      ) : null}
      {isVisible && call.view === "transcript" ? (
        <OverlayPortal>
          <LiveVoiceTranscriptSheet
            call={call}
            taskStatus={props.taskStatus}
            captionPulse={captionPulse}
            onClose={() => call.setView(returnView)}
            onExpandFocus={openFocus}
            onOpenThread={openDock}
            onRetry={retryCall}
          />
        </OverlayPortal>
      ) : null}
    </>
  );
}
