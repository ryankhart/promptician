// Compare decoded icons because Android re-encodes them during the build.
// Usage: node fork/check-apk.mjs <apk> <path to aapt2> <path to apksigner>
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeURL from "node:url";

const [apk, aapt2, apksigner] = process.argv.slice(2);
if (!apk || !aapt2 || !apksigner) throw new Error("usage: check-apk.mjs <apk> <aapt2> <apksigner>");
const PACKAGE = "com.t3tools.t3code.preview";
// The certificate every released APK of this fork is signed with (public: it is inside each
// one). Android refuses an update signed with any other, so a replaced keystore must fail here.
const SIGNER_SHA256 = "5fd028aae7e7a832e956382a1b268705f3386e4cf2597c269a20ae261aa943cb";
// Of 255. A correct picture measures up to 1.6 (the 24px notification icon, after scaling);
// the mark shifted on its tile, the smallest real difference seen, measures 3.2.
const TOLERANCE = 2.4;
const sharp = NodeModule.createRequire(new URL("../scripts/package.json", import.meta.url))(
  "sharp",
);
const fail = (message) => {
  throw new Error(`${apk}: ${message}`);
};
function run(command, args, okStatuses = [0]) {
  // On Windows the SDK's apksigner is a .bat, which only a shell can start.
  const r = NodeChildProcess.spawnSync(command, args, {
    maxBuffer: 1 << 30,
    shell: command.endsWith(".bat"),
  });
  if (!okStatuses.includes(r.status)) {
    throw new Error(`${command} ${args.join(" ")} failed: ${r.error ?? r.stderr}`);
  }
  return r.stdout;
}
// unzip exits 11 when a pattern matches no file; that is an empty result here.
const unzip = (...members) => run("unzip", ["-p", apk, ...members], [0, 11]);

const badging = run(aapt2, ["dump", "badging", apk]).toString();
// Android only replaces an installed app with one of the same package, and the phone's updater
// works the version code out from the file name (x.y.z -> x*10^7 + y*10^5 + z).
const [, packageName, versionCode] =
  /^package: name='([^']+)' versionCode='(\d+)'/m.exec(badging) ?? fail("has no package line");
if (packageName !== PACKAGE) fail(`is the package ${packageName}, not ${PACKAGE}`);
const signers = [
  ...run(apksigner, ["verify", "--print-certs", apk])
    .toString()
    .matchAll(/certificate SHA-256 digest: ([0-9a-f]{64})/g),
].map((match) => match[1]);
if (signers.length === 0 || signers.some((signer) => signer !== SIGNER_SHA256)) {
  fail(`is signed with ${signers.join(", ") || "no key"}, not the fork's key`);
}
const [, major, minor, patch] =
  /-(\d+)\.(\d+)\.(\d+)/.exec(apk.split(/[\\/]/).at(-1)) ?? fail("has no version in its name");
const expectedCode = Number(major) * 10_000_000 + Number(minor) * 100_000 + Number(patch);
if (Number(versionCode) !== expectedCode) {
  fail(`has version code ${versionCode}; its file name needs ${expectedCode}`);
}
if (!/^application-label:'Promptician'\r?$/m.test(badging)) fail("the label is not Promptician");

const bundle = unzip("assets/index.android.bundle");
if (!bundle.includes("edgePrepare")) fail("direct Edge playback is missing");
if (!bundle.includes("scrollToThreadOnBack")) fail("missing thread return settings");
if (!bundle.includes("thread-project-machine")) fail("the Android thread project menu is missing");
if (!bundle.includes("Show all threads")) fail("the Android thread filter reset is missing");
if (!bundle.includes("quote-comment:")) fail("quote comment dictation is missing");
if (!bundle.includes("Update Promptician on")) fail("the app's text was not renamed");
if (bundle.includes("Update T3 Code on")) fail("the app's text still says T3 Code");
// "resource … <type>/<name>" followed by one "(density) (file) path" line per density.
const resources = run(aapt2, ["dump", "resources", apk]).toString().split(/\r?\n/);
function picturesOf(name) {
  const start = resources.findIndex((line) => new RegExp(`^\\s*resource \\S+ ${name}$`).test(line));
  if (start < 0) fail(`has no ${name}`);
  const files = [];
  for (let i = start + 1; i < resources.length && !/^\s*resource /.test(resources[i]); i++) {
    const [, density, file] = /\((\S*)\) \(file\) (\S+\.(?:png|webp))/.exec(resources[i]) ?? [];
    if (file) files.push({ density, file });
  }
  return files.length ? files : fail(`${name} has no picture`);
}
/** How far apart two pictures are, 0 to 255: colour weighed by opacity, and opacity itself. */
async function distance(actual, expectedPath) {
  const { width, height } = await sharp(actual).metadata();
  const pixels = (image) =>
    sharp(image).ensureAlpha().resize(width, height, { fit: "fill" }).raw().toBuffer();
  const [a, b] = await Promise.all([pixels(actual), pixels(NodeFS.readFileSync(expectedPath))]);
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    const [opacityA, opacityB] = [a[i + 3], b[i + 3]];
    for (let c = 0; c < 3; c++) sum += Math.abs(a[i + c] * opacityA - b[i + c] * opacityB) / 255;
    sum += Math.abs(opacityA - opacityB);
  }
  return sum / a.length;
}
const assets = NodeURL.fileURLToPath(new URL("../apps/mobile/assets/", import.meta.url));
const wrongIcons = [];
for (const [name, asset] of [
  ["mipmap/ic_launcher_foreground", "promptician-android-icon-foreground.png"],
  ["mipmap/ic_launcher_monochrome", "promptician-android-icon-foreground.png"],
  ["drawable/notification_icon", "promptician-android-notification-icon.png"],
]) {
  // Every size Android can pick, each against the fork's picture scaled to that size.
  const pictures = picturesOf(name);
  const wrong = [];
  let worst = 0;
  for (const { density, file } of pictures) {
    const off = await distance(unzip(file), `${assets}${asset}`);
    worst = Math.max(worst, off);
    if (off > TOLERANCE) wrong.push(density);
  }
  const summary = `${pictures.length} sizes, furthest from ${asset} is ${worst.toFixed(2)} of 255`;
  if (wrong.length) wrongIcons.push(`${name} at ${wrong.join(", ")} (${summary})`);
  else console.log(`${name}: ${summary}`);
}
if (wrongIcons.length) fail(`not the Promptician mark: ${wrongIcons.join("; ")}`);
// The home-screen widget's first-run layout is compiled apart from the app, into res/.
if (/Open T3 to|connect in T3|more in T3/.test(unzip("res/*.json").toString("latin1"))) {
  fail("the widget's first-run text still says T3");
}
console.log(`${apk}: package, key, version, label, text, icons and widget are Promptician's`);
