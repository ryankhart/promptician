import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { createLiveVoice, type VoiceEvents } from "./liveVoice.ts";

it("keeps a single peer across view changes and releases a late answer after hangup", async () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  const close = vi.fn();
  const playReadyChime = vi.fn();
  const start = Promise.withResolvers<{ sessionId: string; sdp: string }>();
  let events!: VoiceEvents;
  const request = vi.fn(() => start.promise);
  call.start("focus", request, (handlers) => {
    events = handlers;
    return { close, playReadyChime, mute: vi.fn(), silence: vi.fn() };
  });
  const offer = events.offer("offer");
  call.snapshot().setView("dock");
  call.snapshot().setView("transcript");
  expect(close).not.toHaveBeenCalled();
  call.end();
  start.resolve({ sessionId: "first", sdp: "answer" });
  await expect(offer).rejects.toThrow("Call ended");
  expect(request).toHaveBeenLastCalledWith({ action: "stop", sessionId: "first" });
  expect(close).toHaveBeenCalledOnce();
  events.connected();
  expect(playReadyChime).not.toHaveBeenCalled();
  expect(call.snapshot().phase).toBe("idle");
});

it("chimes once on first listening readiness per unmuted call, never on the answer alone", async () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  const chime = vi.fn(() => call.snapshot().phase);
  let events!: VoiceEvents;
  function start() {
    call.start(
      "focus",
      async () => ({ sessionId: "voice", sdp: "answer" }),
      (handlers) => {
        events = handlers;
        return { close: vi.fn(), mute: vi.fn(), silence: vi.fn(), playReadyChime: chime };
      },
    );
    return events.offer("offer");
  }
  try {
    await start();
    expect(chime).not.toHaveBeenCalled();
    events.failed(new Error("Connection failed"));
    const stale = events;
    await start();
    stale.connected();
    expect(chime).not.toHaveBeenCalled();
    events.connected();
    expect(chime).toHaveReturnedWith("listening");
    events.connected();
    call.snapshot().setView("dock");
    events.message(JSON.stringify({ type: "output_transcript.added", item: { text: "Hi" } }));
    call.snapshot().interrupt();
    expect(chime).toHaveBeenCalledOnce();
    call.end();
    await start();
    call.snapshot().toggleMute();
    events.connected();
    call.snapshot().toggleMute();
    expect(chime).toHaveBeenCalledOnce();
    call.end();
    await start();
    events.connected();
    expect(chime).toHaveBeenCalledTimes(2);
  } finally {
    call.end();
  }
});

it("assembles GPT-Live v3 word captions and silences only the interrupted answer", () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  const silence = vi.fn();
  let events!: VoiceEvents;
  call.start("dock", vi.fn(), (handlers) => {
    events = handlers;
    return { close: vi.fn(), mute: vi.fn(), silence, playReadyChime: vi.fn() };
  });
  try {
    events.connected();
    const word = (direction: string, text: string) =>
      events.message(JSON.stringify({ type: direction + "_transcript.added", item: { text } }));
    word("input", " Repeat");
    word("input", " this.");
    word("output", " Purple");
    events.message(JSON.stringify({ type: "turn.done" }));
    word("output", ".");
    call.snapshot().interrupt();
    word("output", " bicycle");
    expect(silence).toHaveBeenCalledWith(true);
    call.snapshot().setView("transcript");
    word("input", " Stop.");
    expect(silence).toHaveBeenLastCalledWith(false);
    expect(call.snapshot().entries.map((entry) => entry.text)).toEqual([
      "Repeat this.",
      "Purple.",
      "Stop.",
    ]);
  } finally {
    call.end();
  }
});
it("sends only a user's first caption as the requested title on hangup", async () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  let events!: VoiceEvents;
  const request = vi.fn(async () => ({ sessionId: "first", sdp: "answer", needsTitle: true }));
  call.start("focus", request, (handlers) => {
    events = handlers;
    return { playReadyChime: vi.fn(), close: vi.fn(), mute: vi.fn(), silence: vi.fn() };
  });
  await events.offer("offer");
  const word = (direction: string, text: string) =>
    events.message(JSON.stringify({ type: direction + "_transcript.added", item: { text } }));
  word("output", "Hello");
  word("input", " Plan");
  word("input", " a trip");
  word("output", "Sure");
  call.end();
  expect(request).toHaveBeenLastCalledWith({
    action: "stop",
    sessionId: "first",
    titleSeed: "Plan a trip",
  });
});
