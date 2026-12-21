// Tests and typechecks only what the fork's own commits touch, relative to
// the MT Code release they sit on. Failures listed in known-test-failures.txt
// (they also fail on the unmodified release) are ignored; anything else fails.
//
// Usage: node fork/check-changes.mjs <base-tag>
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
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

const tests = changed.filter((f) => /\.test\.tsx?$/.test(f) && !f.includes("/browser/"));
if (tests.length) {
  const report = NodePath.join(NodeOS.tmpdir(), "fork-test-report.json");
  NodeFS.rmSync(report, { force: true });
  const code = runVp([
    "test",
    "run",
    ...tests,
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${report}`,
  ]);
  if (code !== 0) {
    if (!NodeFS.existsSync(report)) throw new Error(`tests failed (${code}) and wrote no report`);
    const known = NodeFS.readFileSync(new URL("./known-test-failures.txt", import.meta.url), "utf8")
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("#"));
    const failed = JSON.parse(NodeFS.readFileSync(report, "utf8"))
      .testResults.flatMap((t) => t.assertionResults)
      .filter((a) => a.status === "failed")
      .map((a) => a.fullName);
    const unknown = failed.filter((name) => !known.some((k) => name.includes(k)));
    if (failed.length === 0 || unknown.length) {
      throw new Error(
        `tests failed:\n  ${(unknown.length ? unknown : ["(suite error, see log)"]).join("\n  ")}`,
      );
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
