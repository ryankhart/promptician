import {
  createLiveVoice,
  liveVoiceReadyChime,
  type LiveVoiceCall,
  type VoiceEvents,
  type VoicePeer,
} from "@t3tools/client-runtime/live-voice";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { encode as encodeBase64 } from "effect/encoding/Base64";
import { requireOptionalNativeModule } from "expo";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMessages } from "gt-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { createVoiceRecordingPermission } from "../voice-input/voiceRecordingPermission";
import {
  acquireAudioSession,
  activateAudioSession,
  releaseAudioSession,
} from "../../lib/audioSession";

const controls = requireOptionalNativeModule<{
  liveVoiceVolume?: () => number;
  addListener(
    event: "onLiveVoiceVolume",
    listener: (event: { level: number }) => void,
  ): { remove(): void };
}>("T3NativeControls");

// Android WebView needs a secure origin for getUserMedia. No document or script is fetched.
function createVoiceSource() {
  return {
    baseUrl: "https://voice.promptician.invalid/",
    html: `<!doctype html><meta name="viewport" content="width=device-width">
  <audio autoplay playsinline></audio><script>
  const player=document.querySelector("audio");
  const chime=new Audio("data:audio/wav;base64,${encodeBase64(liveVoiceReadyChime())}");
  const pc=new RTCPeerConnection();
  const send=(type,data)=>window.ReactNativeWebView.postMessage(JSON.stringify({type,data}));
  const fail=e=>send("error",String(e));
  const dc=pc.createDataChannel("oai-events");
  dc.onmessage=e=>send("message",e.data);
  dc.onopen=()=>send("connected");
  dc.onclose=()=>fail("Live voice disconnected.");
  pc.onconnectionstatechange=()=>{
    if(["disconnected","failed","closed"].includes(pc.connectionState))fail("Live voice disconnected.");
  };
  let incoming, stream, muted=false, closed=false, silenced=false;
  pc.ontrack=e=>{
    incoming=e.track;
    updateSpeech();
    player.srcObject=e.streams[0]||new MediaStream([e.track]);
    player.play().catch(fail);
  };
  function updateSpeech(){
    const silent=player.volume===0;
    if(incoming&&incoming.enabled===silent)incoming.enabled=!silent;
    player.muted=silenced||silent;
  }
  function volume(level){
    player.volume=chime.volume=level;
    updateSpeech();
    chime.muted=level===0;
  }
  volume(${controls?.liveVoiceVolume ? 0 : 1});
  window.control=(type,value)=>{
    if(type==="ready"&&!closed&&!muted)chime.play().catch(()=>{});
    if(type==="answer")pc.setRemoteDescription({type:"answer",sdp:value}).catch(fail);
    if(type==="volume")volume(value);
    if(type==="silence"){
      silenced=value;
      updateSpeech();
    }
    if(type==="mute"){
      muted=value;
      stream?.getTracks().forEach(t=>t.enabled=!muted);
    }
    if(type==="close"){
      closed=true;
      chime.pause();
      stream?.getTracks().forEach(t=>t.stop());
      player.srcObject=null;
      pc.close();
    }
  };
  (async()=>{
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    if(closed){stream.getTracks().forEach(t=>t.stop());return;}
    const [track]=stream.getAudioTracks();
    track.enabled=!muted;
    track.onended=()=>fail("Microphone disconnected.");
    pc.addTrack(track,stream);
    await pc.setLocalDescription(await pc.createOffer());
    send("offer",pc.localDescription.sdp);
  })().catch(fail);
  </script>`,
  };
}

function createBridge(events: VoiceEvents) {
  let web: WebView<object> | null = null;
  let closed = false;
  let muted = false;
  let volumeSubscription: { remove(): void } | undefined;
  const send = (type: string, value?: string | boolean | number) => {
    web?.injectJavaScript(
      `window.control?.(${JSON.stringify(type)},${JSON.stringify(value)});true;`,
    );
  };
  const permission = createVoiceRecordingPermission(() =>
    events.failed(new Error("Live voice stopped when the app went into the background.")),
  );
  const owner = acquireAudioSession("recording", () =>
    events.failed(new Error("Microphone is now in use.")),
  );
  const peer: VoicePeer = {
    playReadyChime: () => send("ready"),
    mute: (value) => {
      muted = value;
      send("mute", value);
    },
    silence: (value) => send("silence", value),
    close: () => {
      closed = true;
      volumeSubscription?.remove();
      permission.dispose();
      send("close");
      void releaseAudioSession(owner).catch(() => undefined);
    },
  };
  return {
    peer,
    source: createVoiceSource(),
    permission,
    owner,
    attach: (node: WebView<object> | null) => {
      web = node;
    },
    failed: events.failed,
    async receive(raw: string) {
      if (closed) return;
      const { type, data } = JSON.parse(raw);
      if (type === "offer") {
        if (controls?.liveVoiceVolume && !volumeSubscription) {
          volumeSubscription = controls.addListener("onLiveVoiceVolume", ({ level }) =>
            send("volume", level),
          );
          send("volume", controls.liveVoiceVolume());
        }
        send("mute", muted);
        const answer = await events.offer(data);
        if (!closed) send("answer", answer);
      } else if (type === "connected") events.connected();
      else if (type === "message") events.message(data);
      else if (type === "error") events.failed(new Error(String(data)));
    },
  };
}

export function useLiveVoice(environmentId: EnvironmentId, threadId: ThreadId | null) {
  const [bridge, setBridge] = useState<ReturnType<typeof createBridge> | null>(null);
  const serial = useRef(0);
  function connect(events: VoiceEvents): VoicePeer {
    const next = createBridge(events);
    const key = ++serial.current;
    void next.permission
      .requestPermission()
      .then(async (permission) => {
        if (key !== serial.current) return;
        if (!permission.granted) {
          events.failed(new Error("Allow microphone access to start live voice."));
          return;
        }
        if (!(await activateAudioSession(next.owner)) || key !== serial.current) return;
        setBridge(next);
      })
      .catch(events.failed);
    return {
      ...next.peer,
      close: () => {
        serial.current++;
        next.peer.close();
        setBridge((current) => (current === next ? null : current));
      },
    };
  }
  const command = useAtomCommand(serverEnvironment.codexVoiceSession, { reportFailure: false });
  const messages = useMessages();
  // Equal thread IDs in different environments must not share a microphone.
  const controller = useMemo(
    () => ({ ...createLiveVoice(threadId, messages), environmentId }),
    [environmentId, threadId, messages],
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

  const transport = bridge ? (
    <View
      pointerEvents="none"
      style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <WebView
        ref={(node) => bridge.attach(node)}
        source={bridge.source}
        originWhitelist={["https://voice.promptician.invalid"]}
        onShouldStartLoadWithRequest={({ url }) =>
          url === bridge.source.baseUrl || url === "about:blank"
        }
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        onMessage={(event) => {
          void bridge.receive(event.nativeEvent.data).catch(bridge.failed);
        }}
        onError={(event) => bridge.failed(new Error(event.nativeEvent.description))}
        onRenderProcessGone={() => bridge.failed(new Error("Live voice disconnected."))}
      />
    </View>
  ) : null;
  return { call, transport };
}
