import { describe, expect, it } from "vite-plus/test";

import { productNamePlugin } from "../vite/productName";

type Hook = (...args: ReadonlyArray<string>) => unknown;

function hooks(productName: string) {
  const plugin = productNamePlugin(productName);
  if (!plugin) throw new Error("expected a plugin");
  const transformIndexHtml = plugin.transformIndexHtml;
  if (typeof transformIndexHtml !== "object" || transformIndexHtml === null) {
    throw new Error("expected an index.html hook");
  }
  return {
    transform: plugin.transform as unknown as Hook,
    indexHtml: transformIndexHtml.handler as unknown as Hook,
  };
}

describe("productNamePlugin", () => {
  it("leaves a build that ships as T3 Code alone", () => {
    expect(productNamePlugin("T3 Code")).toBeUndefined();
  });

  it("swaps the name in app modules and the page title", () => {
    const { transform, indexHtml } = hooks("Promptician");
    expect(transform('gt("Welcome to T3 Code")', "/repo/apps/web/src/Welcome.tsx")).toEqual({
      code: 'gt("Welcome to Promptician")',
      map: null,
    });
    expect(indexHtml("<head><title>MT Code</title></head>")).toBe(
      "<head><title>Promptician</title></head>",
    );
  });

  it("keeps T3 Connect and dependencies as they are", () => {
    const { transform } = hooks("Promptician");
    expect(transform('gt("Sign in to T3 Connect")', "/repo/apps/web/src/Cloud.tsx")).toBeNull();
    expect(transform('"T3 Code"', "/repo/node_modules/dep/index.js")).toBeNull();
  });
});
