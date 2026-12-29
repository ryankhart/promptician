import { AppState, Platform } from "react-native";
import { splitReadAloudSpans, readAloudSentenceEnds } from "@t3tools/shared/read-aloud";
import type { SpeechPlayback, SpokenWord } from "@t3tools/client-runtime/read-aloud";
import type { ReadAloudSettings } from "@t3tools/contracts/readAloud";
import { READ_ALOUD_VOICE_NAME } from "../../lib/readAloudVoiceName";
import { uuidv4 } from "../../lib/uuid";
import { createAudioPlaybackSession } from "../../lib/audioSession";

type NativeEdge = {
  edgeSession(id: string, playing: boolean | null, background: boolean): boolean;
  addListener(
    event: "onEdgeControl",
    fn: (value: { id: string; play: boolean }) => void,
  ): { remove(): void };
  edgeWarm(url: string): void;
  edgePrepare(id: string, url: string, voice: string, rate: string, text: string): Promise<void>;
  edgePlay(id: string, playing: boolean): void;
  edgeStop(id: string): void;
  edgeState(id: string): string;
};

function engine() {
  if (Platform.OS !== "android" || Platform.Version < 26) return null;
  const { requireOptionalNativeModule } = require("expo") as typeof import("expo");
  const native = requireOptionalNativeModule<NativeEdge>("T3VoiceTranscription");
  return native?.edgeSession ? native : null;
}

function endpoint() {
  const client = require("@t3tools/mobile-edge-client") as typeof import("node-edge-tts/dist/drm");
  const id = uuidv4().replaceAll("-", "");
  return (
    "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=" +
    client.TRUSTED_CLIENT_TOKEN +
    "&ConnectionId=" +
    id +
    "&Sec-MS-GEC=" +
    client.generateSecMsGecToken_V2() +
    "&Sec-MS-GEC-Version=" +
    client.SEC_MS_GEC_VERSION_V2
  );
}

export function warmDirectEdge() {
  try {
    engine()?.edgeWarm(endpoint());
  } catch {
    /* Read can still use the environment. */
  }
}

export async function directEdge(
  text: string,
  settings: ReadAloudSettings,
  signal: AbortSignal,
  from: number,
  onPause: () => void,
  onResume: () => void,
  watch: () => () => void,
): Promise<SpeechPlayback | null> {
  const native = engine();
  if (!native || !READ_ALOUD_VOICE_NAME.test(settings.voice)) return null;
  const selected = text.slice(from);
  const first = readAloudSentenceEnds(selected.slice(0, 261)).find((end) => end >= 24 && end < 260);
  const parts = first
    ? [
        { start: 0, text: selected.slice(0, first) },
        ...splitReadAloudSpans(selected.slice(first), 450).map((p) => ({
          ...p,
          start: first + p.start,
        })),
      ]
    : splitReadAloudSpans(selected, 450);
  if (!parts.length) return null;
  const percent = Math.round((settings.speed - 1) * 100);
  const rate = (percent >= 0 ? "+" : "") + percent + "%";
  const ids = new Set<string>();
  let stopped = false;
  const prepare = async (index: number) => {
    const id = uuidv4();
    ids.add(id);
    try {
      await native.edgePrepare(id, endpoint(), settings.voice, rate, parts[index]!.text);
      if (stopped) {
        native.edgeStop(id);
        return null;
      }
      return id;
    } catch (error) {
      if (__DEV__ && !stopped)
        console.warn("Edge preparation failed", error instanceof Error ? error.name : "error");
      ids.delete(id);
      native.edgeStop(id);
      return null;
    }
  };
  const clear = () => {
    stopped = true;
    signal.removeEventListener("abort", clear);
    for (const id of ids) native.edgeStop(id);
    ids.clear();
  };
  signal.throwIfAborted();
  signal.addEventListener("abort", clear, { once: true });
  let current = await prepare(0);
  if (!current || stopped) {
    clear();
    signal.throwIfAborted();
    return null;
  }
  const owner = current;
  const controls = native.addListener("onEdgeControl", ({ id, play }) => {
    if (!stopped && id === owner) {
      if (play) onResume();
      else onPause();
    }
  });
  let playing = false;
  let started = false;
  const session = createAudioPlaybackSession(
    {
      play() {
        if (stopped) return;
        if (!native.edgeSession(owner, true, settings.backgroundPlayback)) {
          onPause();
          return;
        }
        playing = true;
        if (!stopped && current) native.edgePlay(current, true);
      },
      pause() {
        playing = false;
        if (!stopped) native.edgeSession(owner, false, settings.backgroundPlayback);
        if (current) native.edgePlay(current, false);
      },
    },
    true,
    (requested, reason) => {
      if (!requested && reason === "focus-loss") onPause();
    },
    settings.backgroundPlayback,
  );
  const listeners = new Set<(word: SpokenWord | null) => void>();
  const unwatch = watch();
  const finished = Promise.withResolvers<void>();
  const run = async () => {
    for (let i = 0; i < parts.length && !stopped; i++) {
      if (!current) throw Error("Edge speech unavailable");
      const part = parts[i]!;
      // Only retry an unplayed passage. Replaying an interrupted one would repeat words.
      const ahead =
        i + 1 < parts.length
          ? prepare(i + 1).then((id) => (id || stopped ? id : prepare(i + 1)))
          : null;
      let cursor = 0;
      if (i > 0 && playing) native.edgePlay(current, true);
      while (!stopped) {
        const state = native.edgeState(current);
        if (state === "error") throw Error("Edge speech interrupted");
        if (state === "done") break;
        for (const word of JSON.parse(state) as string[]) {
          const start = part.text.indexOf(word, cursor);
          if (start < 0 || start - cursor > 200) continue;
          cursor = start + word.length;
          for (const fn of listeners)
            fn({ start: from + part.start + start, end: from + part.start + cursor });
        }
        await new Promise<void>((resolve) => setTimeout(resolve, playing ? 40 : 200));
      }
      if (stopped) return;
      native.edgeStop(current);
      ids.delete(current);
      current = await ahead;
    }
  };
  return {
    async play() {
      if (!settings.backgroundPlayback && AppState.currentState !== "active") {
        onPause();
        return;
      }
      if (!(await session.play())) throw Error("Finish recording before reading aloud.");
      if (!started) {
        started = true;
        void run().then(finished.resolve, finished.reject);
      }
    },
    pause: session.pause,
    stop() {
      controls.remove();
      native.edgeSession(owner, null, settings.backgroundPlayback);
      unwatch();
      session.stop();
      clear();
      finished.resolve();
    },
    finished: finished.promise,
    words(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
