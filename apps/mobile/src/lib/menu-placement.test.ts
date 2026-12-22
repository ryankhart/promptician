import { describe, expect, it } from "vite-plus/test";

import { deriveMenuVerticalPlacement, hitsMenuTrigger } from "./menu-placement";

const base = { gap: 6, margin: 12, minHeight: 110 };

describe("deriveMenuVerticalPlacement", () => {
  it.each([
    {
      name: "thread filter starts at the funnel and scrolls above the keyboard",
      input: {
        anchorY: 32,
        anchorHeight: 48,
        overlayHeight: 800,
        keyboardInset: 300,
        alignWithTrigger: true,
      },
      expected: { maxHeight: 456, top: 32 },
    },
    {
      name: "room below opens down",
      input: { anchorY: 100, anchorHeight: 40, overlayHeight: 800, keyboardInset: 300 },
      expected: { maxHeight: 342, top: 146 },
    },
    {
      name: "room above opens up",
      input: { anchorY: 400, anchorHeight: 40, overlayHeight: 800, keyboardInset: 300 },
      expected: { maxHeight: 382, bottom: 406 },
    },
  ])("$name", ({ input, expected }) => {
    expect(deriveMenuVerticalPlacement({ ...base, ...input })).toEqual(expected);
  });
});

it("accepts a repeat tap only inside the original filter button while opening", () => {
  const anchor = { x: 338, y: 32, width: 48, height: 48 };
  expect(hitsMenuTrigger(anchor, 362, 56)).toBe(true);
  expect(hitsMenuTrigger(anchor, 337, 56)).toBe(false);
  expect(hitsMenuTrigger(anchor, 362, 80)).toBe(false);
});
