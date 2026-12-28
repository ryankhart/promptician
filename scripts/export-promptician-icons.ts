#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - a one-shot render script outside any Effect runtime.

// Renders every Promptician icon from assets/promptician/mark.svg. Run with
// `node scripts/export-promptician-icons.ts` after changing the mark.

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import sharp from "sharp";

import { BRAND_ASSET_PATHS, PROMPTICIAN_VIOLET } from "./lib/brand-assets.ts";
import { encodePngIco, WINDOWS_ICON_SIZES } from "./lib/icon-export.ts";

const ROOT = NodePath.resolve(import.meta.dirname, "..");
const MARK = NodeFS.readFileSync(NodePath.join(ROOT, "assets/promptician/mark.svg"), "utf8");
const MARK_BODY = MARK.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const INK = "#18181b";
const PAPER = "#f4f4f5";

type Tile = { readonly background: string; readonly mark: string };

const DEFAULT_TILE: Tile = { background: PROMPTICIAN_VIOLET, mark: "#ffffff" };

function tileSvg(tile: Tile): string {
  const body = MARK_BODY.replaceAll("#ffffff", tile.mark);
  const rect = `<rect x="16" y="16" width="480" height="480" rx="112" fill="${tile.background}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${rect}${body}</svg>`;
}

// The mark alone, scaled about the centre and drawn in one colour.
function markSvg(scale: number, color: string): string {
  const body = MARK_BODY.replaceAll("#ffffff", color);
  const offset = 256 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><g transform="translate(${offset} ${offset}) scale(${scale})">${body}</g></svg>`;
}

const render = (svg: string, size: number, background?: string) => {
  const image = sharp(Buffer.from(svg), { density: Math.max(72, (72 * size) / 512) * 4 }).resize(
    size,
    size,
  );
  return (background ? image.flatten({ background }) : image).png().toBuffer();
};

const write = (relativePath: string, contents: Buffer) => {
  const target = NodePath.join(ROOT, relativePath);
  NodeFS.mkdirSync(NodePath.dirname(target), { recursive: true });
  NodeFS.writeFileSync(target, contents);
  console.log(`wrote ${relativePath}`);
};

const ico = async (sizes: ReadonlyArray<number>) =>
  encodePngIco(
    await Promise.all(
      sizes.map(async (size) => ({ size, contents: await render(tileSvg(DEFAULT_TILE), size) })),
    ),
  );

const P = BRAND_ASSET_PATHS;
const defaultTile = tileSvg(DEFAULT_TILE);

write(P.prompticianUniversalIconPng, await render(defaultTile, 1024));
write(P.prompticianLightIconPng, await render(tileSvg({ background: PAPER, mark: INK }), 1024));
write(P.prompticianDarkIconPng, await render(tileSvg({ background: INK, mark: "#ffffff" }), 1024));
write(P.prompticianWindowsIconIco, await ico(WINDOWS_ICON_SIZES));
write(P.prompticianWebFaviconIco, await ico([16, 32, 48]));
write(P.prompticianWebFavicon16Png, await render(defaultTile, 16));
write(P.prompticianWebFavicon32Png, await render(defaultTile, 32));
// With the 16 and 32 px favicons, the bundled Chrome extension's icon set.
write(P.prompticianExtensionIcon48Png, await render(defaultTile, 48));
write(P.prompticianExtensionIcon128Png, await render(defaultTile, 128));
write(P.prompticianWebIcon192Png, await render(defaultTile, 192));
write(P.prompticianWebIcon512Png, await render(defaultTile, 512));
// Also the start-up splash's logo, which is drawn uncropped.
write(P.prompticianWebAppleTouchIconPng, await render(defaultTile, 180));

// Android shows the central 72dp of a 108dp layer, and the splash screen the
// central two thirds, so the mark is scaled to the share the tile gives it.
const ANDROID_MARK_SCALE = 0.68;
write(P.prompticianAndroidForegroundPng, await render(markSvg(ANDROID_MARK_SCALE, "#ffffff"), 432));
write(
  P.prompticianAndroidSplashPng,
  await render(markSvg(ANDROID_MARK_SCALE, "#ffffff"), 1152, PROMPTICIAN_VIOLET),
);
write(P.prompticianAndroidNotificationPng, await render(markSvg(1.15, "#ffffff"), 96));
