// oxlint-disable effecttsgo/global-timers -- Native gesture callbacks own the hold and fade timers outside the Effect runtime.
import {
  replaceComposerContextReferences,
  composerContextProviderTextForDisplay,
} from "@t3tools/shared/composerContextReferences";

export const RAIL_PITCH = 18;
export const RAIL_WIDTH = 32;
export type RailPrompt = { key: string; text: string; row: number };
export type RailPosition = { first: number; end: boolean; bottom?: number };
export type RailDisplay = {
  count: number;
  slot: number;
  preview: string | null;
  bottom: number;
};

export function promptPreview(text: string) {
  return replaceComposerContextReferences(
    composerContextProviderTextForDisplay(text),
    (ref) => ref.label,
  ).trim();
}

// The visible window stays fixed under the finger. Only holding an outer prompt
// moves it. The separate last slot always means the live edge.
export function createPromptRail(actions: {
  read: () => readonly RailPrompt[];
  jump: (prompt: RailPrompt | null) => void;
  tick: () => void;
  render: (display: RailDisplay | null) => void;
}) {
  let prompts: readonly RailPrompt[] = [];
  let start = 0;
  let count = 0;
  let selected = -1;
  let bottom = 0;
  let dragging = false;
  let visible = false;
  let hide: ReturnType<typeof setTimeout> | undefined;
  let hold: ReturnType<typeof setTimeout> | undefined;
  let held = 0;

  function render() {
    actions.render({
      count,
      bottom,
      slot: selected === prompts.length ? count : selected - start,
      preview: dragging ? promptPreview(prompts[selected]?.text ?? "") : null,
    });
  }
  function armHide() {
    clearTimeout(hide);
    hide = setTimeout(() => {
      visible = false;
      actions.render(null);
    }, 2200);
  }
  function scroll(position: RailPosition, begin = false) {
    if (dragging || (!visible && !begin)) return;
    const next = actions.read();
    const n = Math.min(8, next.length);
    let low = 0,
      high = next.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (next[mid]!.row <= position.first) low = mid + 1;
      else high = mid;
    }
    const index = position.end ? next.length : Math.max(0, low - 1);
    const inset = position.bottom ?? 0;
    armHide();
    if (visible && next === prompts && index === selected && bottom === inset) return;
    const reposition = !visible || n !== count || index < start || index >= start + n;
    prompts = next;
    count = n;
    bottom = inset;
    selected = index;
    if (reposition)
      start = Math.min(next.length - count, Math.max(0, index - Math.floor(count / 2)));
    visible = count > 0;
    if (visible) render();
    else actions.render(null);
  }
  function stopHold() {
    clearTimeout(hold);
    held = 0;
  }
  function select(index: number) {
    if (index !== selected) {
      actions.tick();
      selected = index;
    }
    actions.jump(prompts[index] ?? null);
    render();
  }
  function advance() {
    if (!dragging || !held || start + held < 0 || start + held + count > prompts.length) return;
    start += held;
    select(selected + held);
    hold = setTimeout(advance, 320);
  }
  function move(y: number, begin = false) {
    if (!visible || !Number.isFinite(y) || (!begin && !dragging)) return;
    if (begin && !dragging) stopHold();
    clearTimeout(hide);
    const initial = !dragging;
    dragging = true;
    const slot = Math.max(0, Math.min(count, Math.floor(y / RAIL_PITCH)));
    const index = slot === count ? prompts.length : start + slot;
    if (initial || index !== selected) select(index);
    const direction = slot === 0 ? -1 : slot === count - 1 ? 1 : 0;
    if (direction !== held) {
      stopHold();
      held = direction;
      if (held) hold = setTimeout(advance, 520);
    }
  }
  function press(y: number) {
    if (!visible) return;
    clearTimeout(hide);
    stopHold();
    hold = setTimeout(() => move(y, true), 160);
  }
  function release(tapY?: number) {
    if (!dragging && tapY !== undefined) move(tapY, true);
    stopHold();
    if (!visible) return;
    dragging = false;
    render();
    armHide();
  }
  return {
    scroll,
    press,
    setBottom(value: number) {
      bottom = value;
      if (visible) render();
    },
    move,
    release,
    dispose() {
      stopHold();
      clearTimeout(hide);
    },
  };
}
