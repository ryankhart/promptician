import type { ReadAloudSettings } from "@t3tools/contracts/readAloud";

interface Position {
  offset: number;
  center: number;
  lineHeight: number;
  viewHeight: number;
  progress: number;
  reducedMotion: boolean;
  move: (offset: number) => void;
}

/** Word cues give us a new destination, not a new animation for every word. */
export function createReadingScroll() {
  let following = true;
  let playing = false;
  let style: ReadAloudSettings["scrolling"];
  let speed = 1;
  let frame: number | undefined;
  let position = 0;
  let goal = 0;
  let lastTime = 0;
  let move: Position["move"] | undefined;
  const listeners = new Set<() => void>();
  function cancel() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    move = undefined;
  }
  function setFollowing(value: boolean) {
    if (following === value) return;
    following = value;
    cancel();
    for (const listener of listeners) listener();
  }
  function tick(now: number) {
    frame = undefined;
    if (!move) return;
    const elapsed = Math.min(64, Math.max(0, now - lastTime));
    lastTime = now;
    const decay = style === "line" || style === "grouped" ? 55 : 320 / speed;
    const next = goal + (position - goal) * Math.exp(-elapsed / decay);
    const done = Math.abs(next - goal) < 0.5;
    const previous = position;
    position = done ? goal : next;
    if (Math.round(previous) !== Math.round(position)) move(position);
    if (!done) frame = requestAnimationFrame(tick);
  }
  return {
    isFollowing: () => following,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(settings: ReadAloudSettings, enabled: boolean) {
      cancel();
      style = settings.scrolling;
      speed = settings.speed;
      setFollowing(enabled);
    },
    speed(value: number) {
      speed = value;
    },
    setPlaying(value: boolean) {
      playing = value;
      if (!value) cancel();
    },
    cancel,
    interrupt: () => setFollowing(false),
    resume: () => setFollowing(true),
    track(input: Position, force = false) {
      if (!following || (!playing && !force)) return;
      const { offset, center, lineHeight, progress, viewHeight, reducedMotion } = input;
      const continuous = !reducedMotion && style !== "line" && style !== "grouped";
      // A word moves across the line before it wraps. Spread one line of travel over that width.
      const target =
        center + (continuous ? (Math.min(1, Math.max(0, progress)) - 0.5) * lineHeight : 0);
      if (
        !force &&
        (style === "grouped" || reducedMotion) &&
        Math.abs(center - offset) < Math.min(2 * lineHeight, viewHeight * 0.3)
      )
        return;
      if (
        force ||
        reducedMotion ||
        Math.abs(target - offset) > Math.max(3 * lineHeight, viewHeight * 0.35)
      ) {
        cancel();
        input.move(center);
        return;
      }
      goal = target;
      move = input.move;
      if (frame === undefined && Math.abs(goal - offset) >= 0.5) {
        position = offset;
        lastTime = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
  };
}
