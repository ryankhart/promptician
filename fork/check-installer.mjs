// Proves the built Windows installer is this fork's: the program wears the fork's icon, each
// feature's marker string (fork/installer-markers.txt) is in app.asar / server.asar, wording
// the fork replaces is not (a marker that starts with "!"), and the bundled Chrome extension
// carries the fork's name and icons. Needs 7-Zip (`7z`, preinstalled on GitHub's Windows runners).
//
// Usage: node fork/check-installer.mjs <release-dir> [icons-dir, default assets/promptician]
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2] ?? "release";
const OWN_ICONS =
  process.argv[3] ?? fileURLToPath(new URL("../assets/promptician/", import.meta.url));
const exe = readdirSync(dir)
  .filter((f) => f.endsWith(".exe"))
  .sort((a, b) => statSync(join(dir, b)).mtimeMs - statSync(join(dir, a)).mtimeMs)[0];
if (!exe) throw new Error(`no installer in ${dir}`);

const markers = readFileSync(new URL("./installer-markers.txt", import.meta.url), "utf8")
  .split("\n")
  .map((s) => s.trim())
  .filter((s) => s && !s.startsWith("#"));

const PROGRAM = "Promptician.exe";
// The copy of the extension Chrome loads, and what each file must say. app.asar holds a second
// copy, so these are checked file by file and a missing file fails.
const EXTENSION_DIR = "resources/munim-computer-use/chrome-extension";
const EXTENSION_MUST_SAY = {
  [`${EXTENSION_DIR}/manifest.json`]: '"name": "Promptician Desktop Control"',
  [`${EXTENSION_DIR}/background.js`]: 'const GROUP_TITLE = "Promptician";',
};
const EXTENSION_FILES = Object.keys(EXTENSION_MUST_SAY);
const tmp = mkdtempSync(join(tmpdir(), "fork-installer-"));
const fail = (message) => {
  throw new Error(`installer ${exe}: ${message}`);
};
function sevenZip(...args) {
  const r = spawnSync("7z", ["x", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`7z failed: ${r.stderr || r.stdout}`);
}
/** The images inside a .ico file, as stored. */
function icoImages(path) {
  const ico = readFileSync(path);
  return Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const entry = 6 + i * 16;
    const offset = ico.readUInt32LE(entry + 12);
    return ico.subarray(offset, offset + ico.readUInt32LE(entry + 8));
  });
}
const filesUnder = (root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
try {
  sevenZip(join(dir, exe), "$PLUGINSDIR/app-64.7z", `-o${tmp}`);
  sevenZip(
    join(tmp, "$PLUGINSDIR", "app-64.7z"),
    PROGRAM,
    "resources/app.asar",
    "resources/server.asar",
    EXTENSION_DIR,
    `-o${tmp}`,
  );

  // The icon Windows shows for the program, its shortcuts and the taskbar: every image in the
  // program's resources must be one the fork's .ico holds, byte for byte.
  if (!existsSync(join(tmp, PROGRAM))) fail(`lacks ${PROGRAM}`);
  sevenZip(join(tmp, PROGRAM), ".rsrc", `-o${join(tmp, "program")}`);
  const ownProgramIcons = icoImages(join(OWN_ICONS, "promptician-windows.ico"));
  const programIcons = filesUnder(join(tmp, "program")).filter((f) => /[\\/]ICON[\\/]/.test(f));
  if (programIcons.length === 0) fail(`${PROGRAM} has no icon`);
  for (const icon of programIcons) {
    if (!ownProgramIcons.some((own) => own.equals(readFileSync(icon)))) {
      fail(`${PROGRAM} wears an icon that is not Promptician's`);
    }
  }

  let missing = markers.filter((m) => !m.startsWith("!"));
  const banned = markers.filter((m) => m.startsWith("!")).map((m) => m.slice(1));
  const leftover = new Set();
  for (const f of ["resources/app.asar", "resources/server.asar", ...EXTENSION_FILES]) {
    const p = join(tmp, f);
    const mustSay = EXTENSION_MUST_SAY[f];
    if (!existsSync(p)) {
      if (mustSay) fail(`lacks the file ${f}`);
      continue;
    }
    const text = readFileSync(p, "latin1");
    if (mustSay && !text.includes(mustSay)) fail(`${f} lacks ${mustSay}`);
    if (!mustSay) missing = missing.filter((m) => !text.includes(m));
    for (const m of banned) if (text.includes(m)) leftover.add(m);
  }
  if (missing.length) fail(`lacks: ${missing.join(", ")}`);
  if (leftover.size) fail(`still has: ${[...leftover].join(", ")}`);

  // Every icon that manifest names must be one of the fork's own renders, byte for byte.
  const ownIcons = readdirSync(OWN_ICONS)
    .filter((f) => f.endsWith(".png"))
    .map((f) => readFileSync(join(OWN_ICONS, f)));
  const manifest = JSON.parse(readFileSync(join(tmp, EXTENSION_FILES[0]), "utf8"));
  const icons = Object.values(manifest.icons ?? {});
  if (icons.length === 0) fail("the extension names no icons");
  for (const icon of icons) {
    const p = join(tmp, EXTENSION_DIR, icon);
    if (!existsSync(p) || !ownIcons.some((own) => own.equals(readFileSync(p)))) {
      fail(`extension icon ${icon} is not a Promptician icon`);
    }
  }
  console.log(`${exe}: the program icon, all ${markers.length} markers and the extension hold`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
