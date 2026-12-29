import { expect, it, vi } from "vite-plus/test";
import { createPromptRail, promptPreview, RAIL_PITCH, type RailDisplay } from "./promptRail.js";

it("reveals on scroll, tracks replies, holds through a long thread and reserves the bottom", () => {
  vi.useFakeTimers();
  const prompts = Array.from({ length: 80 }, (_, i) => ({
    key: String(i),
    row: i * 2,
    text: "Prompt " + i,
  }));
  const jumps: string[] = [];
  const displays: (RailDisplay | null)[] = [];
  const rail = createPromptRail({
    read: () => prompts,
    render: (d) => displays.push(d),
    tick: () => {},
    jump: (p) => jumps.push(p?.key ?? "bottom"),
  });
  try {
    rail.scroll({ first: 81, end: false });
    rail.move(0, true);
    expect(displays).toHaveLength(0);
    rail.scroll({ first: 81, end: false }, true);
    expect(displays.at(-1)).toMatchObject({ count: 8, slot: 4, preview: null });
    expect(jumps).toHaveLength(0);
    rail.scroll({ first: 83, end: false });
    expect(displays.at(-1)?.slot).toBe(5);
    rail.press(0);
    vi.advanceTimersByTime(1010);
    expect(jumps).toEqual(["36", "35", "34"]);
    rail.move(7.5 * RAIL_PITCH);
    vi.advanceTimersByTime(550);
    expect(jumps.slice(-2)).toEqual(["41", "42"]);
    rail.move(8.5 * RAIL_PITCH);
    rail.release();
    vi.advanceTimersByTime(3000);
    expect(jumps.at(-1)).toBe("bottom");
    expect(displays.at(-1)).toBeNull();
    rail.move(0, true);
    expect(jumps.at(-1)).toBe("bottom");
  } finally {
    rail.dispose();
    vi.useRealTimers();
  }
});

it("shows a readable filename for a recording prompt", () => {
  expect(promptPreview("[demo.mp4](t3-context://v1/file/clip_1) please review")).toBe(
    "demo.mp4 please review",
  );
});

it("puts the live edge immediately below a single prompt and cancels a pending hold", () => {
  vi.useFakeTimers();
  const jump = vi.fn();
  const render = vi.fn();
  const prompts = [{ key: "a", row: 0, text: "Hello" }];
  const rail = createPromptRail({ read: () => prompts, jump, render, tick: vi.fn() });
  try {
    rail.scroll({ first: 0, end: true }, true);
    expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ count: 1, slot: 1 }));
    rail.press(3);
    rail.release();
    vi.advanceTimersByTime(300);
    expect(jump).not.toHaveBeenCalled();
    rail.move(3, true);
    expect(jump).toHaveBeenLastCalledWith(prompts[0]);
    rail.move(RAIL_PITCH + 1);
    expect(jump).toHaveBeenLastCalledWith(null);
    rail.dispose();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    rail.dispose();
    vi.useRealTimers();
  }
});
