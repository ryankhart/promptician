// @effect-diagnostics nodeBuiltinImport:off - plain file edits on a staged folder, run outside any Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const UPSTREAM_NAME = "MT Code";

/**
 * Shows this build's name in the bundled Chrome extension: its name and description in Chrome's
 * extension list, and the title of the agent's tab group. The extension's identity (its key and
 * native-messaging hosts) is left alone. The group title sits in the block the extension marks
 * for embedders; fork/installer-markers.txt proves the result is in the installer.
 */
export function brandChromeExtension(extensionDir: string, productName: string): void {
  if (productName === UPSTREAM_NAME) return;
  const manifestPath = NodePath.join(extensionDir, "manifest.json");
  const manifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  for (const field of ["name", "description"]) {
    const value = manifest[field];
    if (typeof value === "string") manifest[field] = value.replaceAll(UPSTREAM_NAME, productName);
  }
  NodeFS.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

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
