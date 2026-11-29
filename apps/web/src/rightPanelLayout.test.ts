import { describe, expect, it } from "vite-plus/test";

import { resolveStackedRightPanelPosition, stackedRightPanelMediaQuery } from "./rightPanelLayout";

describe("resolveStackedRightPanelPosition", () => {
  it("stacks a vertical monitor's window on top by default", () => {
    expect(
      resolveStackedRightPanelPosition({ windowWidth: 1146, position: "top", maxWidthPx: 1200 }),
    ).toBe("top");
  });

  it("keeps the panel beside the chat in a window wider than the cut-off", () => {
    expect(
      resolveStackedRightPanelPosition({ windowWidth: 1720, position: "top", maxWidthPx: 1200 }),
    ).toBeNull();
  });

  it("stacks at the cut-off width itself", () => {
    expect(
      resolveStackedRightPanelPosition({ windowWidth: 1200, position: "bottom", maxWidthPx: 1200 }),
    ).toBe("bottom");
  });

  it("never stacks when the panel is kept on the right", () => {
    expect(
      resolveStackedRightPanelPosition({ windowWidth: 900, position: "right", maxWidthPx: 1200 }),
    ).toBeNull();
  });

  it("leaves phone-width windows to the sheet", () => {
    expect(
      resolveStackedRightPanelPosition({ windowWidth: 420, position: "top", maxWidthPx: 1200 }),
    ).toBeNull();
  });

  it("matches the media query the chat view listens to", () => {
    expect(stackedRightPanelMediaQuery(1200)).toBe("(min-width: 768px) and (max-width: 1200px)");
  });
});
