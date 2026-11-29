// Proves the built Windows installer is this fork's: the program, its window and the browser
// tab wear the fork's icons, each marker (fork/installer-markers.txt) is in app.asar or
// server.asar, wording the fork replaces is not (a marker that starts with "!"), and the Chrome
// extension has the fork's name and icons. Needs `7z` (preinstalled on GitHub's Windows runners).
//
// Usage: node fork/check-installer.mjs <release-dir> [icons-dir, default assets/promptician]
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { oldNameFragments, unapprovedOldNames } from "./old-name-scan.mjs";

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
// The tiles the App icon setting puts on the running window, and the web client's own icons
// (the browser tab, an installed web app) with the fork's file each must be a copy of.
const WINDOW_TILES = "resources/app-icons";
// The files apps/desktop/src/appIcon/appIcon.ts reads for Default, Light and Dark.
const WINDOW_TILE_FILES = [
  "promptician-universal-1024.png",
  "promptician-light-1024.png",
  "promptician-dark-1024.png",
];
const WEB_CLIENT = "apps/server/dist/client";
const WEB_ICONS = {
  "favicon.ico": "promptician-web-favicon.ico",
  "favicon-16x16.png": "promptician-web-favicon-16x16.png",
  "favicon-32x32.png": "promptician-web-favicon-32x32.png",
  "apple-touch-icon.png": "promptician-web-apple-touch-180.png",
  "icon-192x192.png": "promptician-web-icon-192x192.png",
  "icon-512x512.png": "promptician-web-icon-512x512.png",
};
const TEXT_FILE = /\.(?:[cm]?js|html|json|css|webmanifest)$/;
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
/** Reads one file out of an asar archive: a JSON index of sizes and offsets, then the files. */
function asarReader(path) {
  const fd = openSync(path, "r");
  const read = (length, position) => {
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, position);
    return buffer;
  };
  const sizes = read(16, 0);
  const index = JSON.parse(read(sizes.readUInt32LE(12), 16).toString("utf8"));
  const filesStart = 8 + sizes.readUInt32LE(4);
  const paths = [];
  (function walk(node, path) {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      if (child.files) walk(child, `${path}${name}/`);
      else if (child.offset !== undefined) paths.push(`${path}${name}`);
    }
  })(index, "");
  return {
    paths,
    file(inner) {
      let node = index;
      for (const part of inner.split("/")) node = node?.files?.[part];
      if (node?.offset === undefined) return null;
      return read(node.size, filesStart + Number(node.offset));
    },
    close: () => closeSync(fd),
  };
}
/** Adds the old-name fragments of an archive's own text files (not its dependencies') to `found`. */
function collectOldNames(found, archivePath, partOf) {
  const archive = asarReader(archivePath);
  try {
    for (const path of archive.paths) {
      if (path.includes("node_modules/") || !TEXT_FILE.test(path)) continue;
      const part = found.get(partOf(path)) ?? found.set(partOf(path), new Map()).get(partOf(path));
      for (const [fragment, count] of oldNameFragments(archive.file(path).toString("utf8"))) {
        part.set(fragment, (part.get(fragment) ?? 0) + count);
      }
    }
  } finally {
    archive.close();
  }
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
    WINDOW_TILES,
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

  // The window's own tiles: all three the App icon setting can pick, each a copy of the fork's.
  for (const tile of WINDOW_TILE_FILES) {
    const shipped = join(tmp, WINDOW_TILES, tile);
    if (!existsSync(shipped)) fail(`lacks the window tile ${tile}`);
    if (!readFileSync(shipped).equals(readFileSync(join(OWN_ICONS, tile)))) {
      fail(`window tile ${tile} is not a Promptician icon`);
    }
  }

  // The web client inside server.asar: its tab and web-app icons, and the name it installs under.
  const server = asarReader(join(tmp, "resources/server.asar"));
  try {
    for (const [name, own] of Object.entries(WEB_ICONS)) {
      const icon = server.file(`${WEB_CLIENT}/${name}`);
      if (!icon) fail(`the web client lacks ${name}`);
      if (!icon.equals(readFileSync(join(OWN_ICONS, own)))) {
        fail(`the web client's ${name} is not a Promptician icon`);
      }
    }
    const webManifest = server.file(`${WEB_CLIENT}/manifest.webmanifest`);
    if (!webManifest) fail("the web client lacks manifest.webmanifest");
    const { name, short_name: shortName } = JSON.parse(webManifest.toString("utf8"));
    if (name !== "Promptician" || shortName !== "Promptician") {
      fail(`the web client installs as "${name}" / "${shortName}"`);
    }
  } finally {
    server.close();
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

  // Everything else that still says "T3 Code" must be on the approved list, with its reason.
  const oldNames = new Map();
  collectOldNames(oldNames, join(tmp, "resources/server.asar"), (path) =>
    path.startsWith(`${WEB_CLIENT}/`) ? "web" : "server",
  );
  collectOldNames(oldNames, join(tmp, "resources/app.asar"), () => "desktop");
  const unapproved = unapprovedOldNames(oldNames);
  if (unapproved.length) {
    fail(
      `says "T3 Code" where fork/old-name-allowlist.txt does not expect it. Fix the text or the swap's rules, or add the line with its reason:\n  ${unapproved.join("\n  ")}`,
    );
  }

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
  console.log(
    `${exe}: the program, window and web icons, all ${markers.length} markers and the extension hold`,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
