// Tests and typechecks only what the fork's own commits touch, relative to
// the MT Code release they sit on. Failures listed in known-test-failures.txt
// (they also fail on the unmodified release) are ignored; anything else fails.
//
// Usage: node fork/check-changes.mjs <base-tag>
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import { createRequire } from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const base = process.argv[2];
if (!base) throw new Error("usage: check-changes.mjs <base-tag>");

// Bypass vp.cmd: expanding the fork's test list in the shim exceeds cmd.exe's line limit.
function runVp(args) {
  console.log(`$ vp ${args.join(" ")}`);
  const r = NodeChildProcess.spawnSync(
    process.execPath,
    [NodePath.resolve("node_modules/vite-plus/bin/vp"), ...args],
    {
      stdio: "inherit",
    },
  );
  if (r.error) throw r.error;
  return r.status ?? 1;
}

const diff = NodeChildProcess.spawnSync("git", ["diff", "--name-only", `${base}..HEAD`], {
  encoding: "utf8",
});
if (diff.status !== 0) throw new Error(`git diff failed: ${diff.error ?? diff.stderr}`);
const changed = diff.stdout
  .split("\n")
  .map((s) => s.trim())
  .filter((s) => s && NodeFS.existsSync(s));

// Metro bundles unresolved names. Catch partial merges before they crash a screen,
// without pulling the entire native dependency graph into the Windows build.
const mobile = changed.filter(
  (f) => f.startsWith("apps/mobile/src/") && /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f),
);
if (mobile.length) {
  const ts = createRequire(new URL("../scripts/package.json", import.meta.url))(
    "typescript-legacy",
  );
  const program = ts.createProgram(
    [...mobile, "apps/mobile/node_modules/react-native/src/types/globals.d.ts"],
    { noResolve: true, types: [], target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.ReactJSX },
  );
  // Cannot find name (with or without a suggestion), or missing shorthand value.
  const missing = mobile.flatMap((file) =>
    program
      .getSemanticDiagnostics(program.getSourceFile(file))
      .filter(({ code }) => code === 2304 || code === 2552 || code === 18004),
  );
  if (missing.length) throw new Error(ts.formatDiagnostics(missing, ts.createCompilerHost({})));
  console.log(`checked ${mobile.length} mobile files for unresolved names`);
}

const tests = changed.filter((f) => /\.test\.tsx?$/.test(f) && !f.includes("/browser/"));
// These browser suites must still run if an upstream merge silently drops our edits.
for (const suite of [
  "apps/web/src/components/Sidebar.browser.test.tsx",
  "apps/web/src/speech/useEnvironmentSpeechInput.browser.test.tsx",
]) {
  if (!tests.includes(suite)) tests.push(suite);
}
// The speech suite exercises a small editor. Check the actual chat composer
// too: upstream previously kept the speech hook but opted the composer out.
const composer = NodeFS.readFileSync("apps/web/src/components/chat/ChatComposer.tsx", "utf8");
for (const binding of [
  "readsActivity: true",
  "<ComposerLiveTranscript preview={speechInput.preview}",
  "<ComposerDictationLevelPill",
  "<ComposerSpeechControls",
]) {
  if (!composer.includes(binding))
    throw new Error(`Check desktop dictation after merge: missing ${binding}`);
}
function runTests(files, options) {
  if (!files.length) return { code: 0, assertions: [] };
  const report = NodePath.join(NodeOS.tmpdir(), "fork-test-report.json");
  NodeFS.rmSync(report, { force: true });
  const code = runVp([
    "test",
    "run",
    ...files,
    ...options,
    "--maxWorkers=2",
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${report}`,
  ]);
  if (!NodeFS.existsSync(report)) throw new Error(`tests exited (${code}) and wrote no report`);
  const results = JSON.parse(NodeFS.readFileSync(report, "utf8")).testResults;
  const assertions = results.flatMap((suite) => suite.assertionResults);
  if (code !== 0 && !assertions.some((test) => test.status === "failed")) {
    throw new Error("Test suite error, see log");
  }
  return { code, assertions };
}

if (tests.length) {
  // The browser override would shorten the server's 120s budget for Git integration tests.
  const server = runTests(
    tests.filter((file) => file.startsWith("apps/server/")),
    [],
  );
  const clients = runTests(
    tests.filter((file) => !file.startsWith("apps/server/")),
    ["--testTimeout=45000"],
  );
  const assertions = [...server.assertions, ...clients.assertions];
  for (const layout of ["list", "clear", "boxes", "tabs", "chips", "drawer"]) {
    if (
      !assertions.some(
        (test) =>
          test.status === "passed" &&
          test.fullName.includes(`fork layout: ${layout} scrolls a long desktop inbox`),
      )
    ) {
      throw new Error(`Missing or failed sidebar regression test: ${layout}`);
    }
  }
  for (const name of [
    "shows live dictation revisions before stop without editing the draft",
    "keeps live dictation out of a different draft",
  ]) {
    if (!assertions.some((test) => test.status === "passed" && test.fullName.includes(name))) {
      throw new Error(`Missing or failed dictation regression test: ${name}`);
    }
  }
  if (server.code !== 0 || clients.code !== 0) {
    const known = NodeFS.readFileSync(new URL("./known-test-failures.txt", import.meta.url), "utf8")
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("#"));
    const failed = assertions.filter((a) => a.status === "failed").map((a) => a.fullName);
    const unknown = failed.filter((name) => !known.some((k) => name.includes(k)));
    if (unknown.length) {
      throw new Error(`tests failed:\n  ${unknown.join("\n  ")}`);
    }
    console.log(`${failed.length} known failure(s) ignored`);
  }
}

// Typecheck every workspace package with a changed source file, except the
// server: its effect-tsgo run exits non-zero while listing only warnings and
// suggestions, so it can't tell a real error apart. Its tests still run.
const SKIP_TYPECHECK = new Set(["t3"]);
const packages = new Set();
for (const f of changed) {
  const m = /^(apps|packages)\/[^/]+\//.exec(f);
  if (!m) continue;
  const pkgJson = NodePath.join(m[0], "package.json");
  if (!NodeFS.existsSync(pkgJson)) continue;
  const pkg = JSON.parse(NodeFS.readFileSync(pkgJson, "utf8"));
  if (
    pkg.scripts?.typecheck &&
    pkg.name &&
    !pkg.name.includes("mobile") &&
    !SKIP_TYPECHECK.has(pkg.name)
  )
    packages.add(pkg.name);
}
for (const name of packages) {
  if (runVp(["run", "--filter", name, "typecheck"]) !== 0)
    throw new Error(`typecheck failed for ${name}`);
}
console.log(`checked ${tests.length} test file(s) and ${packages.size} package(s)`);
