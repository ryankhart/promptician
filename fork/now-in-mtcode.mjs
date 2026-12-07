// Fork commits a new MT Code release replaces (now-in-mtcode.txt).
// `list <file> <release> <base>` prints "<fork sha>\t<upstream sha>\t<subject>" for each to undo.
// `remove <file> <upstream sha>` deletes that entry and its comment once the undo is committed.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const [mode, listPath, ...rest] = process.argv.slice(2);
const usage = () => {
  console.error(
    "usage: now-in-mtcode.mjs list <list file> <release ref> <base ref> | remove <list file> <upstream sha>",
  );
  process.exit(2);
};
if (!listPath) usage();

const text = NodeFS.readFileSync(listPath, "utf8");
const entryPattern = /^([0-9a-f]{7,40})\s+(.+)$/;

if (mode === "list") {
  const [releaseRef, baseRef] = rest;
  if (!releaseRef || !baseRef) usage();
  const git = (...args) =>
    NodeChildProcess.execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  const inRelease = (sha) => {
    try {
      git("merge-base", "--is-ancestor", sha, releaseRef);
      return true;
    } catch {
      // Exit 1 means not an ancestor; 128 means the commit isn't known yet. Both mean "not yet".
      return false;
    }
  };
  // The fork's own commits: everything on main that no MT Code release contains.
  const forkCommits = git("log", "--no-merges", "--format=%H%x09%s", "HEAD", `^${baseRef}`)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      return { sha: line.slice(0, tab), subject: line.slice(tab + 1) };
    });
  const subjects = new Set(forkCommits.map((commit) => commit.subject));
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = entryPattern.exec(trimmed);
    if (!match) {
      console.error(`now-in-mtcode.txt: bad line: ${trimmed}`);
      process.exit(1);
    }
    const [, upstream, subject] = match;
    if (!inRelease(upstream)) continue;
    // Already undone by an earlier run whose list edit didn't land: never undo twice.
    if (subjects.has(`chore(fork): drop "${subject}"`)) continue;
    const commit = forkCommits.find((candidate) => candidate.subject === subject);
    if (!commit) {
      console.error(`now-in-mtcode.txt: no fork commit is named "${subject}"; skipping it`);
      continue;
    }
    console.log(`${commit.sha}\t${upstream}\t${subject}`);
  }
} else if (mode === "remove") {
  const [upstream] = rest;
  if (!upstream) usage();
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex((line) => entryPattern.exec(line.trim())?.[1] === upstream);
  if (index < 0) {
    console.error(`now-in-mtcode.txt: no entry for ${upstream}`);
    process.exit(1);
  }
  let start = index;
  while (start > 0 && lines[start - 1].trim().startsWith("#")) start--;
  // Keep the file's header: it is the first comment block, followed by a blank line.
  if (start === 0) start = index;
  lines.splice(start, index - start + 1);
  const tidied = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n*$/, "\n");
  NodeFS.writeFileSync(listPath, tidied);
} else {
  usage();
}
