// @effect-diagnostics nodeBuiltinImport:off - reads a real source file and loads Babel to run the build's own plugin over it.
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import { describe, expect, it } from "@effect/vitest";

import babelConfig from "../../babel.config.js";

const { swapText, productNamePlugin } = babelConfig as unknown as {
  swapText: (text: string, productName: string, filename?: string) => string;
  productNamePlugin: (productName: string) => unknown;
};
const swap = (text: string, filename = "/repo/apps/mobile/src/features/home/Home.tsx") =>
  swapText(text, "Promptician", filename);

describe("the phone app's product-name swap", () => {
  it("renames sentences and a literal that is only the name", () => {
    expect(swap("Update T3 Code on {host}.")).toBe("Update Promptician on {host}.");
    expect(swap("T3 Code")).toBe("Promptician");
  });

  it("keeps the names another side matches on, and T3 Connect", () => {
    expect(swap('Revoke "T3 Code · …" there too.')).toBe('Revoke "T3 Code · …" there too.');
    expect(swap("T3 Code (Nightly)")).toBe("T3 Code (Nightly)");
    expect(swap("Sign in to T3 Connect")).toBe("Sign in to T3 Connect");
  });

  it("renames the bare T3 only in the home-screen widget's texts", () => {
    const widget = "C:\\repo\\apps\\mobile\\src\\widgets\\SubscriptionUsage.android.tsx";
    expect(swap("Open T3 to refresh", widget)).toBe("Open Promptician to refresh");
    expect(swap("T3", widget)).toBe("Promptician");
    expect(swap("T3Mark", widget)).toBe("T3Mark");
    expect(swap("Feedback for the T3 team")).toBe("Feedback for the T3 team");
  });

  // The widget's texts reach the bundle as `{ app: "T3" }` arguments, which a search of the
  // bundle cannot tell apart, so the build's plugin is run over the real files here.
  it("leaves no bare T3 in the widget sources it compiles", () => {
    const babel = NodeModule.createRequire(import.meta.url)("@babel/core") as {
      transformSync: (code: string, options: object) => { code: string } | null;
    };
    const widgets = NodePath.resolve(import.meta.dirname, "../widgets");
    // The snapshot names the app; the Android layout's own fallback text names none.
    for (const [file, namesTheApp] of [
      ["subscriptionUsageSnapshot.ts", true],
      ["SubscriptionUsage.android.tsx", false],
    ] as const) {
      const filename = NodePath.join(widgets, file);
      const output = babel.transformSync(NodeFS.readFileSync(filename, "utf8"), {
        filename,
        configFile: false,
        babelrc: false,
        plugins: [productNamePlugin("Promptician")],
        parserOpts: { plugins: ["typescript", "jsx"] },
        generatorOpts: { comments: false },
      });
      expect(output?.code.includes("Promptician")).toBe(namesTheApp);
      expect(output?.code).not.toMatch(/["'`][^"'`\n]*\bT3\b(?! Code| Connect)[^"'`\n]*["'`]/);
    }
  });
});
