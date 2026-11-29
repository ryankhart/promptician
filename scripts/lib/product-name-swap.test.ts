// @effect-diagnostics nodeBuiltinImport:off - loads the phone app's CommonJS Babel config to compare it.
import * as NodeModule from "node:module";

import { assert, describe, it } from "@effect/vitest";

import kept from "./product-name-kept.json" with { type: "json" };
import { productNameSwapPlugin, swapProductName } from "./product-name-swap.ts";

const swap = (text: string) => swapProductName(text, "Promptician", { keepBareName: true });

describe("swapProductName", () => {
  it("renames the product in sentences the user or an agent reads", () => {
    assert.strictEqual(
      swap('const body = "Open T3 Code to view details.";'),
      'const body = "Open Promptician to view details.";',
    );
    assert.strictEqual(
      swap("`[T3 Code: scheduled task ${id} sent this prompt]`"),
      "`[Promptician: scheduled task ${id} sent this prompt]`",
    );
    assert.strictEqual(swap('"Starting T3 Code…"'), '"Starting Promptician…"');
    assert.strictEqual(
      swap('"T3 Code\'s Pi extension did not answer."'),
      '"Promptician\'s Pi extension did not answer."',
    );
    assert.strictEqual(swap("`T3 Code ${version} is ready`"), "`Promptician ${version} is ready`");
  });

  it("keeps a literal that is only the name: client names, git authors, comparisons", () => {
    for (const code of [
      'const CODEX_CLIENT_NAME = "T3 Code";',
      'GIT_AUTHOR_NAME: "T3 Code",',
      "return name === 'T3 Code' ? text : text.replaceAll(`T3 Code`, name);",
    ]) {
      assert.strictEqual(swap(code), code);
    }
  });

  it("keeps the official builds' names, markers on disk and the GitHub App's name", () => {
    for (const code of [
      'const names = ["T3 Code (Alpha)", "T3 Code (Nightly)"];',
      'export const LINK_CLIENT_NAME_PREFIX = "T3 Code · ";',
      'export const LEGACY_STARTUP_SHORTCUT_FILE = "T3 Code Server.lnk";',
      'export const MARKER = "Written by T3 Code: runs the desktop app\'s bundled t3 CLI.";',
      "`\\n# Added by T3 Code\\n${line}\\n`",
      '"Name=T3 Code SnapShots"',
      "/(?:^|\\n)\\s*Name\\s*=\\s*T3 Code(?:\\s|\\(|$)/im",
      'appName: "T3 Code for GitHub",',
      '"Helps the T3 Code team fix connection problems."',
      '"Sign in to T3 Connect"',
    ]) {
      assert.strictEqual(swap(code), code);
    }
  });
});

describe("swapProductName for the clients", () => {
  const swapClient = (text: string) =>
    swapProductName(text, "Promptician", { keepBareName: false });

  it("also renames a literal that is only the name, which a client just displays", () => {
    assert.strictEqual(swapClient('const AUTHOR = "T3 Code";'), 'const AUTHOR = "Promptician";');
  });

  // The server labels a linked session "T3 Code · <name>"; the unlink dialog must quote it as is.
  it("still keeps the names another side matches on", () => {
    const dialog = 'gt("Revoke \\"T3 Code · …\\" in {label}\'s Sharing & access.")';
    assert.strictEqual(swapClient(dialog), dialog);
  });

  // The clients match text an earlier build stored: a pairing's label, a restart notice.
  it("keeps a pattern anchored at the start of a stored value", () => {
    const pattern = "const STORED_UNDER_THE_OLD_NAME = /^T3 Code (Desktop|Web|Mobile)$/;";
    assert.strictEqual(swapClient(pattern), pattern);
  });

  it("renames a sentence that merely has a dot after the name", () => {
    assert.strictEqual(
      swapClient('gt("Managed by T3 Code · v{version}.")'),
      'gt("Managed by Promptician · v{version}.")',
    );
  });
});

// Metro loads apps/mobile/babel.config.js as CommonJS, so it repeats the rule logic instead of
// importing it. This holds the two copies together, for every rule in the shared list.
describe("the phone app's copy of the swap", () => {
  const { swapText } = NodeModule.createRequire(import.meta.url)(
    "../../apps/mobile/babel.config.js",
  ) as { swapText: (text: string, productName: string, filename: string) => string };

  it("gives the clients' result for every kept rule and for plain sentences", () => {
    const cases = [
      ...kept.followedBy.map((suffix) => `Open T3 Code${suffix} and T3 Code again`),
      ...kept.precededBy.map((prefix) => `${prefix}T3 Code, then T3 Code`),
      "T3 Code",
      "Update T3 Code on {host}.",
      "Managed by T3 Code · v{version}.",
      "Helps the T3 Code team. About T3 Code",
    ];
    for (const text of cases) {
      assert.strictEqual(
        swapText(text, "Promptician", "/repo/apps/mobile/src/App.tsx"),
        swapProductName(text, "Promptician", { keepBareName: false }),
        text,
      );
    }
  });
});

describe("productNameSwapPlugin", () => {
  it("adds nothing to a build that ships as T3 Code", () => {
    assert.deepStrictEqual(productNameSwapPlugin("T3 Code"), []);
  });

  it("swaps app modules and leaves dependencies alone", () => {
    const [plugin] = productNameSwapPlugin("Promptician");
    assert.deepStrictEqual(
      plugin?.transform('"Restart T3 Code."', "C:\\repo\\apps\\server\\src\\a.ts"),
      {
        code: '"Restart Promptician."',
        map: null,
      },
    );
    assert.isNull(plugin?.transform('"Restart T3 Code."', "/repo/node_modules/dep/index.js"));
    assert.isNull(plugin?.transform('const name = "T3 Code";', "/repo/apps/server/src/b.ts"));
  });

  // `t3 update` downloads upstream's CLI release; calling that Promptician would be untrue.
  it("leaves the upstream CLI updater's messages alone", () => {
    const [plugin] = productNameSwapPlugin("Promptician");
    assert.isNull(
      plugin?.transform(
        '"Extracting T3 Code..."',
        "C:\\repo\\apps\\server\\src\\cli\\updateProgress.ts",
      ),
    );
  });
});
