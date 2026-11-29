// @effect-diagnostics nodeBuiltinImport:off - plain file edits on a staged folder, run outside any Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { BRAND_ASSET_PATHS } from "./brand-assets.ts";

const UPSTREAM_NAME = "MT Code";
const ICONS_BY_SIZE: Readonly<Record<string, string>> = {
  "16": BRAND_ASSET_PATHS.prompticianWebFavicon16Png,
  "32": BRAND_ASSET_PATHS.prompticianWebFavicon32Png,
  "48": BRAND_ASSET_PATHS.prompticianExtensionIcon48Png,
  "128": BRAND_ASSET_PATHS.prompticianExtensionIcon128Png,
};

/**
 * Shows this build in the bundled Chrome extension: its name, description and icon in Chrome's
 * extension list, and the title of the agent's tab group. The extension's identity (its key and
 * native-messaging hosts) is left alone. The group title sits in the block the extension marks
 * for embedders; fork/installer-markers.txt proves the result is in the installer.
 */
export function brandChromeExtension(input: {
  readonly extensionDir: string;
  readonly productName: string;
  readonly repoRoot: string;
}): void {
  const { extensionDir, productName } = input;
  const manifestPath = NodePath.join(extensionDir, "manifest.json");
  const manifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  for (const field of ["name", "description"]) {
    const value = manifest[field];
    if (typeof value === "string") manifest[field] = value.replaceAll(UPSTREAM_NAME, productName);
  }
  NodeFS.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  // The icon files keep their names, so the manifest and anything else that points at them holds.
  // Chrome scales an icon down, so a size without a render of its own takes the next larger one.
  const rendered = Object.keys(ICONS_BY_SIZE)
    .map(Number)
    .toSorted((a, b) => a - b);
  const icons = typeof manifest.icons === "object" && manifest.icons !== null ? manifest.icons : {};
  for (const [size, file] of Object.entries(icons)) {
    if (typeof file !== "string") continue;
    const nearest = rendered.find((candidate) => candidate >= Number(size)) ?? rendered.at(-1)!;
    NodeFS.copyFileSync(
      NodePath.join(input.repoRoot, ICONS_BY_SIZE[String(nearest)]!),
      NodePath.join(extensionDir, file),
    );
  }

  const backgroundPath = NodePath.join(extensionDir, "background.js");
  if (!NodeFS.existsSync(backgroundPath)) return;
  const background = NodeFS.readFileSync(backgroundPath, "utf8");
  NodeFS.writeFileSync(
    backgroundPath,
    background.replace(
      `const GROUP_TITLE = ${JSON.stringify(UPSTREAM_NAME)};`,
      `const GROUP_TITLE = ${JSON.stringify(productName)};`,
    ),
  );
}
