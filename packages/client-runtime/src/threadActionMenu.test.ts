import { describe, expect, it } from "vite-plus/test";

import { buildThreadActionMenuItems, type ThreadActionMenuState } from "./threadActionMenu.ts";

const baseState: ThreadActionMenuState = {
  canOperate: true,
  branch: null,
  projectFilter: null,
  isPinned: false,
  isSettled: false,
  autoSettleEnabled: true,
  isSnoozed: false,
  canSnoozeNow: true,
  isRegeneratingTitle: false,
  isRunning: false,
  hasCompletedRun: true,
  canOpenProjectSettings: true,
  supports: {
    settlement: true,
    autoSettleOptOut: true,
    snooze: true,
    pinning: true,
    titleRegeneration: true,
  },
  snoozePresets: [
    { id: "hour", label: "In 1 hour", whenLabel: "3:00 PM", snoozedUntil: "2026-08-07T15:00:00Z" },
  ],
};

describe("buildThreadActionMenuItems", () => {
  it.each([false, true])(
    "disables both lifecycle directions without permission (reversed: %s)",
    (reversed) => {
      const items = buildThreadActionMenuItems({
        ...baseState,
        canOperate: false,
        isPinned: reversed,
        isSettled: reversed,
        isSnoozed: reversed,
      });
      const expected = reversed
        ? [
            "unpin",
            "unsettle",
            "unsnooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ]
        : [
            "pin",
            "settle",
            "snooze",
            "rename",
            "regenerate-title",
            "auto-settle",
            "archive",
            "delete",
          ];
      expect(items.filter((item) => item.disabled).map((item) => item.id)).toEqual(expected);
      expect(
        items.find((item) => item.id === "snooze")?.children?.every((child) => child.disabled) ??
          true,
      ).toBe(true);
    },
  );

  it("disables archive, moving and turning into a project while the thread is running", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      isRunning: true,
      canTurnIntoProject: true,
      canContinueElsewhere: true,
    });
    expect(items.find((item) => item.id === "archive")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "turn-into-project")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "continue-elsewhere")?.disabled).toBe(true);
  });

  it.each([
    ["while the thread is running", { isRunning: true }],
    ["before any run has completed", { hasCompletedRun: false }],
  ])("omits mark unread %s", (_, overrides) => {
    const items = buildThreadActionMenuItems({ ...baseState, ...overrides });
    expect(items.map((item) => item.id)).not.toContain("mark-unread");
  });

  it("disables only rename where no inline title editor exists", () => {
    const items = buildThreadActionMenuItems({ ...baseState, canRename: false });
    expect(items.filter((item) => item.disabled).map((item) => item.id)).toEqual(["rename"]);
  });

  it("lists move targets as a submenu, and hides it when there are none", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      moveTargets: [
        { id: "p1", title: "Web Tweaks" },
        { id: "p2", title: "TripLedger" },
      ],
    });
    const move = items.find((item) => item.id === "move-to-project");
    expect(move?.label).toBe("Move to project");
    expect(move?.disabled).toBe(false);
    expect(move?.children?.map((child) => [child.id, child.label])).toEqual([
      ["move-to-project:p1", "Web Tweaks"],
      ["move-to-project:p2", "TripLedger"],
    ]);
    expect(
      buildThreadActionMenuItems({ ...baseState, moveTargets: [] }).some(
        (item) => item.id === "move-to-project",
      ),
    ).toBe(false);
    expect(
      buildThreadActionMenuItems({
        ...baseState,
        isRunning: true,
        moveTargets: [{ id: "p1", title: "Web Tweaks" }],
      }).find((item) => item.id === "move-to-project")?.disabled,
    ).toBe(true);
  });

  it("orders list arranging after snooze and leaves out what a place can't do", () => {
    const ids = (state: ThreadActionMenuState) =>
      buildThreadActionMenuItems(state).map((item) => item.id);
    expect(
      ids({ ...baseState, arrange: { moves: { canMoveUp: true, canMoveDown: false } } }).slice(
        0,
        6,
      ),
    ).toEqual(["pin", "settle", "snooze", "arrange", "move-up", "move-down"]);
    expect(ids({ ...baseState, arrange: {} }).slice(0, 5)).toEqual([
      "pin",
      "settle",
      "snooze",
      "arrange",
      "rename",
    ]);
    expect(ids(baseState)).toContain("project-settings");
    expect(ids({ ...baseState, canOpenProjectSettings: false })).not.toContain("project-settings");
  });
});
