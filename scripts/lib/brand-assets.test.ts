// @effect-diagnostics nodeBuiltinImport:off - checks the icon files exist on disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import {
  applyMunimBootWordmarkClass,
  BRAND_ASSET_PATHS,
  resolveWebAssetBrandForChannel,
  resolveWebIconOverrides,
} from "./brand-assets.ts";

describe("brand-assets", () => {
  it("maps production web assets into the server package", () => {
    expect(resolveWebIconOverrides("production", "dist/client")).toEqual([
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebFaviconIco,
        targetRelativePath: "dist/client/favicon.ico",
      },
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebFavicon16Png,
        targetRelativePath: "dist/client/favicon-16x16.png",
      },
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebFavicon32Png,
        targetRelativePath: "dist/client/favicon-32x32.png",
      },
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebAppleTouchIconPng,
        targetRelativePath: "dist/client/apple-touch-icon.png",
      },
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebIcon192Png,
        targetRelativePath: "dist/client/icon-192x192.png",
      },
      {
        sourceRelativePath: BRAND_ASSET_PATHS.productionWebIcon512Png,
        targetRelativePath: "dist/client/icon-512x512.png",
      },
    ]);
  });

  it("can target hosted web dist directly", () => {
    expect(resolveWebIconOverrides("production", "apps/web/dist")).toContainEqual({
      sourceRelativePath: BRAND_ASSET_PATHS.productionWebAppleTouchIconPng,
      targetRelativePath: "apps/web/dist/apple-touch-icon.png",
    });
  });

  it("maps hosted nightly web assets to nightly icons", () => {
    expect(resolveWebIconOverrides("nightly", "apps/web/dist")).toContainEqual({
      sourceRelativePath: BRAND_ASSET_PATHS.nightlyWebFaviconIco,
      targetRelativePath: "apps/web/dist/favicon.ico",
    });
  });

  it("ships a boot wordmark only for the Munim brand", () => {
    expect(resolveWebIconOverrides("munim", "apps/server/dist/client")).toContainEqual({
      sourceRelativePath: BRAND_ASSET_PATHS.munimWebWordmarkPng,
      targetRelativePath: "apps/server/dist/client/boot-wordmark.png",
    });
    expect(
      resolveWebIconOverrides("production", "apps/server/dist/client").some((override) =>
        override.targetRelativePath.endsWith("/boot-wordmark.png"),
      ),
    ).toBe(false);
  });

  it("stamps the Munim boot wordmark class onto the html root", () => {
    expect(applyMunimBootWordmarkClass('<html lang="en">')).toBe(
      '<html class="boot-has-wordmark" lang="en">',
    );
    expect(applyMunimBootWordmarkClass('<html class="dark" lang="en">')).toBe(
      '<html class="dark boot-has-wordmark" lang="en">',
    );
    expect(applyMunimBootWordmarkClass('<html class="boot-has-wordmark" lang="en">')).toBe(
      '<html class="boot-has-wordmark" lang="en">',
    );
  });

  it("maps the Promptician brand to its own icons, without a wordmark", () => {
    const overrides = resolveWebIconOverrides("promptician", "apps/server/dist/client");
    expect(overrides).toContainEqual({
      sourceRelativePath: BRAND_ASSET_PATHS.prompticianWebFaviconIco,
      targetRelativePath: "apps/server/dist/client/favicon.ico",
    });
    expect(
      overrides.some((override) => override.targetRelativePath.endsWith("/boot-wordmark.png")),
    ).toBe(false);
  });

  it("has every Promptician icon file in the repo", () => {
    const root = NodePath.resolve(import.meta.dirname, "../..");
    const missing = Object.entries(BRAND_ASSET_PATHS)
      .filter(([key]) => key.startsWith("promptician"))
      .filter(([, path]) => !NodeFS.existsSync(NodePath.join(root, path)));
    expect(missing).toEqual([]);
  });

  it("draws the in-app mark on web and phone with the icon's own shapes", () => {
    const root = NodePath.resolve(import.meta.dirname, "../..");
    const read = (path: string) => NodeFS.readFileSync(NodePath.join(root, path), "utf8");
    const mark = read("assets/promptician/mark.svg");
    const flag = /d="(M168[^"]+)"/.exec(mark)?.[1];
    const [x, y, width, height] = (
      /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/.exec(mark) ?? []
    )
      .slice(1)
      .map(Number);
    expect(flag).toBeDefined();
    expect(height).toBeGreaterThan(0);
    // The components draw the cursor pill as a round-capped line of the pill's height.
    const cursor = `M${x! + height! / 2} ${y! + height! / 2}h${width! - height!}`;
    for (const component of [
      "apps/web/src/components/T3Wordmark.tsx",
      "apps/mobile/src/components/T3Wordmark.tsx",
    ]) {
      const source = read(component);
      expect(source).toContain(`d="${flag}"`);
      expect(source).toContain(`d="${cursor}"`);
      expect(source).toMatch(new RegExp(`strokeWidth=["{]"?${height}`));
    }
  });

  it("maps hosted release channels to web asset brands", () => {
    expect(resolveWebAssetBrandForChannel("latest")).toBe("production");
    expect(resolveWebAssetBrandForChannel("nightly")).toBe("nightly");
  });
});
