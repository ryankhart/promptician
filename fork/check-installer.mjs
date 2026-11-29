// Proves the built Windows installer contains the fork's features, by finding
// one marker string per feature (fork/installer-markers.txt) in the packaged
// app.asar / server.asar and the bundled Chrome extension. A marker that starts
// with "!" must be absent instead: wording the fork replaces. Needs 7-Zip (`7z` on PATH, preinstalled on GitHub's
// Windows runners).
//
// Usage: node fork/check-installer.mjs <release-dir>
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2] ?? "release";
const exe = readdirSync(dir)
  .filter((f) => f.endsWith(".exe"))
  .sort((a, b) => statSync(join(dir, b)).mtimeMs - statSync(join(dir, a)).mtimeMs)[0];
if (!exe) throw new Error(`no installer in ${dir}`);

const markers = readFileSync(new URL("./installer-markers.txt", import.meta.url), "utf8")
  .split("\n")
  .map((s) => s.trim())
  .filter((s) => s && !s.startsWith("#"));

// The copy of the extension Chrome loads, and what each file must say. app.asar holds a second
// copy, so these are checked file by file and a missing file fails.
const EXTENSION_DIR = "resources/munim-computer-use/chrome-extension";
const EXTENSION_MUST_SAY = {
  [`${EXTENSION_DIR}/manifest.json`]: '"name": "Promptician Desktop Control"',
  [`${EXTENSION_DIR}/background.js`]: 'const GROUP_TITLE = "Promptician";',
};
const EXTENSION_FILES = Object.keys(EXTENSION_MUST_SAY);
const OWN_ICONS = fileURLToPath(new URL("../assets/promptician/", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "fork-installer-"));
function sevenZip(...args) {
  const r = spawnSync("7z", ["x", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`7z failed: ${r.stderr || r.stdout}`);
}
try {
  sevenZip(join(dir, exe), "$PLUGINSDIR/app-64.7z", `-o${tmp}`);
  sevenZip(
    join(tmp, "$PLUGINSDIR", "app-64.7z"),
    "resources/app.asar",
    "resources/server.asar",
    EXTENSION_DIR,
    `-o${tmp}`,
  );
  let missing = markers.filter((m) => !m.startsWith("!"));
  const banned = markers.filter((m) => m.startsWith("!")).map((m) => m.slice(1));
  const leftover = new Set();
  for (const f of ["resources/app.asar", "resources/server.asar", ...EXTENSION_FILES]) {
    const p = join(tmp, f);
    const mustSay = EXTENSION_MUST_SAY[f];
    if (!existsSync(p)) {
      if (mustSay) throw new Error(`installer ${exe} lacks the file ${f}`);
      continue;
    }
    const text = readFileSync(p, "latin1");
    if (mustSay && !text.includes(mustSay)) {
      throw new Error(`installer ${exe}: ${f} lacks ${mustSay}`);
    }
    if (!mustSay) missing = missing.filter((m) => !text.includes(m));
    for (const m of banned) if (text.includes(m)) leftover.add(m);
  }
  if (missing.length) throw new Error(`installer ${exe} lacks: ${missing.join(", ")}`);
  if (leftover.size) throw new Error(`installer ${exe} still has: ${[...leftover].join(", ")}`);
  // Every icon that manifest names must be one of the fork's own renders, byte for byte.
  const ownIcons = readdirSync(OWN_ICONS)
    .filter((f) => f.endsWith(".png"))
    .map((f) => readFileSync(join(OWN_ICONS, f)));
  const manifest = JSON.parse(readFileSync(join(tmp, EXTENSION_FILES[0]), "utf8"));
  const icons = Object.values(manifest.icons ?? {});
  if (icons.length === 0) throw new Error(`installer ${exe}: the extension names no icons`);
  for (const icon of icons) {
    const p = join(tmp, EXTENSION_DIR, icon);
    if (!existsSync(p) || !ownIcons.some((own) => own.equals(readFileSync(p)))) {
      throw new Error(`installer ${exe}: extension icon ${icon} is not a Promptician icon`);
    }
  }
  console.log(`${exe}: all ${markers.length} feature markers hold`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
