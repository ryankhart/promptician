// @effect-diagnostics globalTimers:off globalDate:off
// The WebRTC peer and its timers share one synchronous teardown on both clients.
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { CodexVoiceSessionInput, CodexVoiceSessionResult } from "@t3tools/contracts/voice";
import { truncate } from "@t3tools/shared/String";
import { mSource, msg, type M } from "gt-i18n";
export { voiceWave } from "./liveVoiceWave.ts";
export { liveVoiceReadyChime } from "./liveVoiceChime.ts";

type View = "focus" | "dock" | "transcript";
interface Caption {
  readonly role: "user" | "assistant";
  readonly seconds: number;
  readonly text: string;
}

export interface LiveVoiceCall {
  view: View;
  phase: "idle" | "connecting" | "listening" | "speaking" | "error";
  muted: boolean;
  elapsed: number;
  error: string | null;
  notice: string | null;
  entries: readonly Caption[];
  start: (view: "focus" | "dock") => void;
  setView: (view: View) => void;
  toggleMute: () => void;
  interrupt: () => void;
  end: () => void;
}

export interface VoicePeer {
  playReadyChime: () => void;
  mute: (muted: boolean) => void;
  silence: (silent: boolean) => void;
  close: () => void;
}
export interface VoiceEvents {
  offer: (sdp: string) => Promise<string>;
  connected: () => void;
  message: (data: string) => void;
  failed: (error: unknown) => void;
}

export function createLiveVoice(threadId: ThreadId | null, m: M = mSource) {
  const listeners = new Set<() => void>();
  const reset = { muted: false, elapsed: 0, error: null, notice: null, entries: [] };
  type Session = { close: () => void; peer?: VoicePeer; interrupted: boolean };
  let active: Session | undefined;
  function update(change: Partial<typeof state>) {
    state = { ...state, ...change };
    for (const notify of listeners) notify();
  }
  function end() {
    const session = active;
    active = undefined;
    session?.close();
    update({ ...reset, phase: "idle" });
  }
  let state: Omit<LiveVoiceCall, "start"> = {
    ...reset,
    view: "dock",
    phase: "idle",
    end,
    setView: (view) => update({ view }),
    toggleMute: () => {
      if (!active) return;
      active.peer?.mute(!state.muted);
      update({ muted: !state.muted });
    },
    interrupt: () => {
      if (!active || state.phase !== "speaking") return;
      active.interrupted = true;
      active.peer?.silence(true);
      update({ phase: "listening" });
    },
  };
  function start(
    view: "focus" | "dock",
    request: (input: CodexVoiceSessionInput) => Promise<CodexVoiceSessionResult>,
    connect: (events: VoiceEvents) => VoicePeer,
  ) {
    if (active) return;
    if (!threadId) {
      update({ phase: "error", error: m(msg("Open a thread before starting live voice.")) });
      return;
    }
    let id: string | undefined;
    let speaking: ReturnType<typeof setTimeout> | undefined;
    let heartbeating = false;
    let since = 0;
    let lastBeat = 0;
    let split = true;
    let needsTitle = false;
    function captionTitle(ending: boolean) {
      if (!needsTitle) return {};
      const first = state.entries.find((entry) => entry.role === "user" && entry.text.trim());
      if (!first || (!ending && state.entries.at(-1) === first)) return {};
      needsTitle = false;
      return { titleSeed: truncate(first.text.replace(/\s+/gu, " ")) };
    }
    const stop = (sessionId: string) => {
      void request({ action: "stop", sessionId, ...captionTitle(true) }).catch(() => undefined);
    };
    const session: Session = {
      interrupted: false,
      close: () => {
        clearInterval(clock);
        clearTimeout(deadline);
        clearTimeout(speaking);
        session.peer?.close();
        if (id) stop(id);
      },
    };
    active = session;
    function failed(error: unknown) {
      if (active !== session) return;
      end();
      update({
        phase: "error",
        error: error instanceof Error ? error.message : m(msg("Live voice disconnected.")),
      });
    }
    const deadline = setTimeout(
      () => failed(new Error("Live voice could not connect. Try again.")),
      50000,
    );
    const clock = setInterval(() => {
      if (!since || active !== session) return;
      const elapsed = Math.floor((Date.now() - since) / 1000);
      update({ elapsed });
      if (!id || heartbeating || elapsed - lastBeat < 8) return;
      lastBeat = elapsed;
      heartbeating = true;
      void request({ action: "heartbeat", sessionId: id, ...captionTitle(false) })
        .then((result) => {
          if (active !== session) return;
          if (result.error) {
            failed(new Error(result.error));
            return;
          }
          const notice = result.notices?.at(-1);
          if (notice) update({ notice });
        })
        .catch(failed)
        .finally(() => {
          heartbeating = false;
        });
    }, 1000);
    update({ ...reset, view, phase: "connecting" });
    try {
      session.peer = connect({
        failed,
        offer: async (sdp) => {
          if (active !== session) throw new Error("Call ended.");
          const result = await request({ action: "start", threadId, sdp });
          if (active !== session) {
            stop(result.sessionId);
            throw new Error("Call ended.");
          }
          id = result.sessionId;
          needsTitle = result.needsTitle === true;
          if (!result.sdp || result.error)
            throw new Error(result.error || "Missing live voice answer.");
          return result.sdp;
        },
        connected: () => {
          if (active !== session || since) return;
          clearTimeout(deadline);
          since = Date.now();
          update({ phase: "listening" });
          if (active === session && !state.muted) session.peer?.playReadyChime();
        },
        message: (data) => {
          if (active !== session) return;
          let event;
          try {
            event = JSON.parse(data);
          } catch {
            return;
          }
          if (event?.type === "error") {
            failed(new Error(event.error?.message || "Live voice failed."));
            return;
          }
          // A V3 turn can finish before the last transcript fragment arrives.
          const role =
            event?.type === "input_transcript.added"
              ? "user"
              : event?.type === "output_transcript.added"
                ? "assistant"
                : null;
          const text: unknown = event?.item?.text;
          if (!role || typeof text !== "string" || !text) return;
          if (role === "user" && session.interrupted) {
            session.interrupted = false;
            session.peer?.silence(false);
          }
          if (session.interrupted) return;
          const last = state.entries.at(-1);
          const entries =
            last?.role === role && (!split || /^\p{P}+$/u.test(text))
              ? [...state.entries.slice(0, -1), { ...last, text: last.text + text }]
              : [
                  ...state.entries.slice(-199),
                  { role, text: text.trimStart(), seconds: state.elapsed } satisfies Caption,
                ];
          split = false;
          clearTimeout(speaking);
          if (role === "assistant") {
            speaking = setTimeout(() => {
              if (active !== session) return;
              split = true;
              update({ phase: "listening" });
            }, 1200);
          }
          update({ entries, phase: role === "assistant" ? "speaking" : "listening" });
        },
      });
      if (active !== session) session.peer.close();
    } catch (error) {
      failed(error);
    }
  }
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => state,
    start,
    end,
  };
}
