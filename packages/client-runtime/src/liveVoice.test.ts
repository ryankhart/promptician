import { ThreadId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { createLiveVoice, type VoiceEvents } from "./liveVoice.ts";

it("keeps a single peer across view changes and releases a late answer after hangup", async () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  const close = vi.fn();
  const start = Promise.withResolvers<{ sessionId: string; sdp: string }>();
  let events!: VoiceEvents;
  const request = vi.fn(() => start.promise);
  call.start("focus", request, (handlers) => {
    events = handlers;
    return { close, mute: vi.fn(), silence: vi.fn() };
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
  expect(call.snapshot().phase).toBe("idle");
});

it("assembles GPT-Live v3 word captions and silences only the interrupted answer", () => {
  const call = createLiveVoice(ThreadId.make("voice-thread"));
  const silence = vi.fn();
  let events!: VoiceEvents;
  call.start("dock", vi.fn(), (handlers) => {
    events = handlers;
    return { close: vi.fn(), mute: vi.fn(), silence };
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
