// Finds every "T3 Code" left in built text and compares the result with the approved list in
// fork/old-name-allowlist.txt, so a sentence a new MT Code release adds in a spot the name swap
// keeps cannot ship unnoticed. Used by check-installer.mjs.
import { readFileSync } from "node:fs";

const NAME = "T3 Code";
// A fragment is the name plus the prose around it, cut at the first character prose does not
// use (a quote, a brace, a backslash). Minified code around a string therefore never gets in.
const PROSE = /[A-Za-z0-9 ,.:;!?()\-–—·…/&%+#@_]/;
const REACH = 80;

/** Each fragment that holds the name in `text`, with how often it occurs. */
export function oldNameFragments(text) {
  const found = new Map();
  for (let at = text.indexOf(NAME); at >= 0; at = text.indexOf(NAME, at + NAME.length)) {
    let start = at;
    while (start > 0 && at - start < REACH && PROSE.test(text[start - 1])) start--;
    let end = at + NAME.length;
    while (end < text.length && end - at < REACH && PROSE.test(text[end])) end++;
    const fragment = text.slice(start, end).trim();
    found.set(fragment, (found.get(fragment) ?? 0) + 1);
  }
  return found;
}

/** The approved list: "part<TAB>fragment", and "<TAB>count" after a fragment that is only the name. */
export function readAllowlist(path = new URL("./old-name-allowlist.txt", import.meta.url)) {
  const allowed = new Map();
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [part, fragment, count] = line.split("\t");
    allowed.set(`${part}\t${fragment}`, count === undefined ? null : Number(count));
  }
  return allowed;
}

/**
 * What is wrong with `found` (part -> fragment -> count): a fragment the list does not have, or
 * the bare name a different number of times than the list says. Empty when all is approved.
 */
export function unapprovedOldNames(found, allowed = readAllowlist()) {
  const problems = [];
  for (const [part, fragments] of found) {
    for (const [fragment, count] of fragments) {
      const key = `${part}\t${fragment}`;
      if (!allowed.has(key)) problems.push(`new: ${key}${fragment === NAME ? `\t${count}` : ""}`);
      else if (allowed.get(key) !== null && allowed.get(key) !== count) {
        problems.push(`count changed from ${allowed.get(key)}: ${key}\t${count}`);
      }
    }
  }
  return problems;
}
