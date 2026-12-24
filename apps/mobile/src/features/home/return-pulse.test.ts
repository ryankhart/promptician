import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  clearPendingReveal,
  readPendingRevealForTests as readPending,
  recordThreadViewed,
  RETURN_PULSE_TRANSITION_MS,
  requestThreadReveal,
  resetReturnPulseForTests,
  revealReturnTarget,
} from "./return-pulse";

describe("return pulse", () => {
  afterEach(() => resetReturnPulseForTests());

  it("reveals the last viewed thread once, after the back transition", () => {
    recordThreadViewed("env:a");
    recordThreadViewed("env:b");
    revealReturnTarget({}, 1_000);
    const reveal = readPending();
    expect(reveal).toMatchObject({ scroll: false, count: 3, cycleMs: 750, fullWidth: false });
    expect(reveal?.threadKey).toBe("env:b");
    expect(reveal?.notBefore).toBe(1_000 + RETURN_PULSE_TRANSITION_MS);
    expect(reveal?.settledShelfFallback).toBe(true);
    clearPendingReveal(reveal!);
    revealReturnTarget({}, 2_000);
    expect(readPending()).toBeNull();
  });

  it("can scroll on return even with blinking disabled", () => {
    recordThreadViewed("env:a");
    revealReturnTarget({
      scrollToThreadOnBack: true,
      returnBlinkCount: 0,
      returnPulseMs: 1500,
      returnPulseFullWidth: true,
    });
    expect(readPending()).toMatchObject({ scroll: true, count: 0, cycleMs: 1500, fullWidth: true });
  });

  it("reveals a thread restored by Undo without the shelf fallback", () => {
    requestThreadReveal("env:c", 5_000);
    expect(readPending()).toMatchObject({
      threadKey: "env:c",
      notBefore: 5_000,
      settledShelfFallback: false,
      scroll: true,
      count: 1,
    });
  });

  it("does not clear a newer reveal with an older one", () => {
    requestThreadReveal("env:c", 0);
    const older = readPending()!;
    requestThreadReveal("env:d", 0);
    clearPendingReveal(older);
    expect(readPending()?.threadKey).toBe("env:d");
  });
});
