// Proves the phone APK is this fork's before it is attached to a release: its label, a
// sentence the name swap rewrites, no first-run widget text naming T3, and the launcher,
// themed, start-up and notification icons Android draws. The icons are compared as pictures,
// because the Android build re-encodes them. Needs `unzip` and the Android SDK's `aapt2`.
//
// Usage: node fork/check-apk.mjs <apk> <path to aapt2>
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const [apk, aapt2] = process.argv.slice(2);
if (!apk || !aapt2) throw new Error("usage: check-apk.mjs <apk> <aapt2>");
const sharp = createRequire(new URL("../scripts/package.json", import.meta.url))("sharp");
const fail = (message) => {
  throw new Error(`${apk}: ${message}`);
};
function run(command, args, okStatuses = [0]) {
  const r = spawnSync(command, args, { maxBuffer: 1 << 30 });
  if (!okStatuses.includes(r.status)) {
    throw new Error(`${command} ${args.join(" ")} failed: ${r.error ?? r.stderr}`);
  }
  return r.stdout;
}
// unzip exits 11 when a pattern matches no file; that is an empty result here.
const unzip = (...members) => run("unzip", ["-p", apk, ...members], [0, 11]);

const badging = run(aapt2, ["dump", "badging", apk]).toString();
if (!/^application-label:'Promptician'\r?$/m.test(badging)) fail("the label is not Promptician");

const bundle = unzip("assets/index.android.bundle");
if (!bundle.includes("Update Promptician on")) fail("the app's text was not renamed");
if (bundle.includes("Update T3 Code on")) fail("the app's text still says T3 Code");
// "resource … <type>/<name>" followed by one "(density) (file) path" line per density.
const resources = run(aapt2, ["dump", "resources", apk]).toString().split(/\r?\n/);
function largestFile(name) {
  const start = resources.findIndex((line) => new RegExp(`^\\s*resource \\S+ ${name}$`).test(line));
  if (start < 0) fail(`has no ${name}`);
  const files = [];
  for (let i = start + 1; i < resources.length && !/^\s*resource /.test(resources[i]); i++) {
    const file = /\(file\) (\S+)/.exec(resources[i])?.[1];
    if (file) files.push(file);
  }
  return files.at(-1) ?? fail(`${name} has no file`);
}
/** How far apart two pictures are, 0 to 255: colour weighed by opacity, and opacity itself. */
async function distance(actual, expectedPath) {
  const expected = sharp(readFileSync(expectedPath)).ensureAlpha();
  const { width, height } = await expected.metadata();
  const pixels = (image) => image.resize(width, height, { fit: "fill" }).raw().toBuffer();
  const [a, b] = await Promise.all([pixels(sharp(actual).ensureAlpha()), pixels(expected)]);
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    const [opacityA, opacityB] = [a[i + 3], b[i + 3]];
    for (let c = 0; c < 3; c++) sum += Math.abs(a[i + c] * opacityA - b[i + c] * opacityB) / 255;
    sum += Math.abs(opacityA - opacityB);
  }
  return sum / a.length;
}
const assets = fileURLToPath(new URL("../apps/mobile/assets/", import.meta.url));
const wrongIcons = [];
for (const [name, asset] of [
  ["mipmap/ic_launcher_foreground", "promptician-android-icon-foreground.png"],
  ["mipmap/ic_launcher_monochrome", "promptician-android-icon-foreground.png"],
  ["drawable/splashscreen_logo", "promptician-android-splash-icon.png"],
  ["drawable/notification_icon", "promptician-android-notification-icon.png"],
]) {
  const off = await distance(unzip(largestFile(name)), `${assets}${asset}`);
  // A re-encode moves a picture by under 0.1; another mark, or this one shifted, by 3 or more.
  if (off > 1) wrongIcons.push(`${name} (differs by ${off.toFixed(1)} of 255)`);
  else console.log(`${name}: matches ${asset} (differs by ${off.toFixed(2)} of 255)`);
}
if (wrongIcons.length) fail(`not the Promptician mark: ${wrongIcons.join(", ")}`);
// The home-screen widget's first-run layout is compiled apart from the app, into res/.
if (/Open T3 to|connect in T3|more in T3/.test(unzip("res/*.json").toString("latin1"))) {
  fail("the widget's first-run text still says T3");
}
console.log(`${apk}: label, text, icons and widget are Promptician's`);
