import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

// Run on the merged candidate before pushing main-next. Compare with the
// post-revert parent so deliberate retirements in now-in-mtcode are honored.
const [base, parent] = process.argv.slice(2);
if (!base || !parent) throw new Error("Expected old MT tag and pre-merge fork commit");
const added = NodeChildProcess.execFileSync(
  "git",
  [
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=A",
    "-z",
    base,
    parent,
    "--",
    "apps",
    "packages",
  ],
  { encoding: "utf8" },
).split("\0");
const missing = added.filter((path) => path.length > 0 && !NodeFS.existsSync(path));
if (missing.length)
  throw new Error("Merge removed fork files. Review before release:\n" + missing.join("\n"));

// MT Code 0.1.79 added native delivery cases. The fork's desktop coordinator
// otherwise intercepts them before they reach the bridge mocked by the tests.
const badgePath = "apps/web/src/components/ThreadNotificationCoordinator.badge.browser.test.ts";
const badge = NodeFS.readFileSync(badgePath, "utf8");
if (badge.includes("state.standaloneMac ? settings.desktopNotifications")) {
  let updated = badge;
  for (const title of [
    "uses native Windows completion notifications without a persistent browser banner",
    "falls back to a tracked browser notification when native delivery fails",
    "closes a side chat's %s when its parent opens with it in the panel",
  ]) {
    const start = updated.indexOf(JSON.stringify(title));
    if (start < 0) continue;
    const body = updated.slice(start);
    const setup = /^[ \t]+await using app = setup\(\);/m.exec(body);
    if (!setup || setup.index > 100) continue;
    const end = start + setup.index + setup[0].length;
    if (/^\s*(?:\/\/[^\n]*\s*)?state\.standaloneMac = true;/.test(updated.slice(end))) continue;
    const indent = setup[0].split("await")[0];
    updated =
      updated.slice(0, end) + "\n" + indent + "state.standaloneMac = true;" + updated.slice(end);
  }
  if (updated !== badge) NodeFS.writeFileSync(badgePath, updated);
}

const path = "apps/web/src/components/Sidebar.tsx";
const source = NodeFS.readFileSync(path, "utf8");
const broken = '<SidebarGroup className="flex-1" role="presentation">';
const fixed = `<SidebarGroup
          className={cn(
            "flex-1",
            (threadListLayout === "boxes" || threadListLayout === "clear") && "min-h-0",
          )}
          role="presentation"
        >`;
if (source.replaceAll("\r\n", "\n").includes(fixed)) process.exit(0);
if (
  source.split(broken).length !== 2 ||
  !source.includes("<SidebarBoxes") ||
  !source.includes("data-clear-list-scroll")
) {
  throw new Error(
    "Sidebar layout changed. Verify bounded scrolling and the Working shelf before release.",
  );
}
NodeFS.writeFileSync(path, source.replace(broken, fixed));
console.log("Restored desktop sidebar scroll bounds. Browser tests still required.");
