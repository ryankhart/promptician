import {
  createLiveVoice,
  liveVoiceReadyChime,
  type LiveVoiceCall,
  type VoiceEvents,
  type VoicePeer,
} from "@t3tools/client-runtime/live-voice";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMessages } from "gt-react";
import { chooseRecordingMicrophone } from "../../speech/browserMicrophones";
import { requestMicrophone } from "../../speech/requestMicrophone";

function connect(events: VoiceEvents): VoicePeer {
  const controller = new AbortController();
  const pc = new RTCPeerConnection();
  const output = new Audio();
  // Electron allows local blob media but blocks data URLs.
  const chimeUrl = URL.createObjectURL(new Blob([liveVoiceReadyChime()], { type: "audio/wav" }));
  const chime = new Audio(chimeUrl);
  const channel = pc.createDataChannel("oai-events");
  let track: MediaStreamTrack | undefined;
  let muted = false;
  function disconnected() {
    events.failed(new Error("Live voice disconnected."));
  }
  pc.onconnectionstatechange = () => {
    if (["disconnected", "failed", "closed"].includes(pc.connectionState)) disconnected();
  };
  pc.ontrack = (event) => {
    output.srcObject = event.streams[0] ?? new MediaStream([event.track]);
    void output.play().catch(events.failed);
  };
  channel.onmessage = (event) => events.message(event.data);
  channel.onopen = events.connected;
  channel.onclose = disconnected;
  window.addEventListener("pagehide", disconnected, { signal: controller.signal });
  async function open() {
    const device = await chooseRecordingMicrophone();
    controller.signal.throwIfAborted();
    const stream = await requestMicrophone(device, controller.signal);
    track = stream.getAudioTracks()[0];
    if (!track) throw new Error("No microphone available.");
    track.enabled = !muted;
    track.onended = disconnected;
    pc.addTrack(track, stream);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (!offer.sdp) throw new Error("Could not prepare live voice.");
    const sdp = await events.offer(offer.sdp);
    controller.signal.throwIfAborted();
    await pc.setRemoteDescription({ type: "answer", sdp });
  }
  void open().catch(events.failed);
  return {
    playReadyChime: () => {
      void chime.play().catch(() => undefined);
    },
    mute: (value) => {
      muted = value;
      if (track) track.enabled = !muted;
    },
    silence: (value) => {
      output.muted = value;
    },
    close: () => {
      controller.abort();
      track?.stop();
      channel.close();
      pc.close();
      chime.pause();
      URL.revokeObjectURL(chimeUrl);
      output.pause();
      output.srcObject = null;
    },
  };
}
export function useLiveVoice(environmentId: EnvironmentId, threadId: ThreadId | null) {
  const m = useMessages();
  const command = useAtomCommand(serverEnvironment.codexVoiceSession, { reportFailure: false });
  // oxlint-disable-next-line t3code/no-manual-memo -- The external store owns one peer per scoped thread.
  const controller = useMemo(
    () => ({ ...createLiveVoice(threadId, m), environmentId }),
    [environmentId, threadId, m],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Release media and the server lease when the owning thread leaves.
  useEffect(() => controller.end, [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot);
  const call: LiveVoiceCall = {
    ...state,
    start: (view) =>
      controller.start(
        view,
        async (input) => {
          const result = await command({ environmentId: controller.environmentId, input });
          if (result._tag === "Failure") throw new Error(String(squashAtomCommandFailure(result)));
          return result.value;
        },
        connect,
      ),
  };

  return call;
}
