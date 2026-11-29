import { describe, expect, it } from "@effect/vitest";

import { renderCliShim } from "./DesktopCliShim.ts";

// Kept apart from DesktopCliShim.test.ts, whose other tests run the POSIX launcher and cannot
// pass on the Windows runner that checks this fork's changed test files.
describe("the app's name in the t3 launcher", () => {
  // Without it the CLI falls back to the upstream name: `t3 serve --help` said T3 Code.
  it("tells the CLI the app's name, unless the caller already set one", () => {
    const windows = renderCliShim({
      target: {
        kind: "windows",
        executable: "C:\\App\\Promptician.exe",
        entry: "C:\\App\\bin.mjs",
      },
      shimPath: "C:\\Users\\me\\.mt\\bin\\t3.cmd",
      t3Home: "C:\\Users\\me\\.mt",
      displayName: "Promptician",
    });
    expect(windows.split("\r\n")).toContain(
      'if not defined T3CODE_APP_DISPLAY_NAME set "T3CODE_APP_DISPLAY_NAME=Promptician"',
    );
    const posix = renderCliShim({
      target: { kind: "direct", executable: "/opt/app/promptician", entry: "/opt/app/bin.mjs" },
      shimPath: "/home/me/.mt/bin/t3",
      t3Home: "/home/me/.mt",
      displayName: "Promptician",
    });
    expect(posix.split("\n")).toContain("name='Promptician'");
    expect(posix.split("\n")).toContain(
      'export T3CODE_APP_DISPLAY_NAME="${T3CODE_APP_DISPLAY_NAME:-$name}"',
    );
  });

  it("writes the launcher as before when no name is given", () => {
    const script = renderCliShim({
      target: { kind: "windows", executable: "C:\\App\\T3 Code.exe", entry: "C:\\App\\bin.mjs" },
      shimPath: "C:\\Users\\me\\.t3\\bin\\t3.cmd",
      t3Home: "C:\\Users\\me\\.t3",
    });
    expect(script).not.toContain("T3CODE_APP_DISPLAY_NAME");
  });
});
