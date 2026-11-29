import { assert, describe, it } from "@effect/vitest";

import { stackRebaseCommitter } from "./githubStackRebase.ts";

describe("stackRebaseCommitter", () => {
  it("signs rebased layers as T3 Code only in a build named T3 Code", () => {
    assert.deepStrictEqual(stackRebaseCommitter("T3 Code"), {
      name: "T3 Code",
      email: "noreply@t3.codes",
    });
  });

  it("gives a build under its own name that name and an address nobody owns", () => {
    const committer = stackRebaseCommitter("Promptician");
    assert.strictEqual(committer.name, "Promptician");
    assert.isTrue(committer.email.endsWith(".invalid"));
    assert.notInclude(committer.email, "t3.codes");
  });
});
