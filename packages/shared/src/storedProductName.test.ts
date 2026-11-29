import { describe, expect, it } from "vite-plus/test";

import { underCurrentName } from "./storedProductName.ts";

describe("underCurrentName", () => {
  it("shows a device paired before the rename under the build's name", () => {
    expect(underCurrentName("T3 Code Mobile", "Promptician")).toBe("Promptician Mobile");
    expect(underCurrentName("T3 Code Desktop", "Promptician")).toBe("Promptician Desktop");
  });

  it("shows a restart notice saved before the rename under the build's name", () => {
    expect(underCurrentName("T3 Code restarted and resumed this turn", "Promptician")).toBe(
      "Promptician restarted and resumed this turn",
    );
    expect(underCurrentName("T3 Code restarted and stopped background work", "Promptician")).toBe(
      "Promptician restarted and stopped background work",
    );
  });

  it("leaves every other text as it was stored", () => {
    for (const text of [
      "Promptician Mobile",
      "T3 Code · laptop",
      "Ryan's T3 Code Mobile",
      "The agent runtime exited and stopped background work",
      "T3 Code restarted",
    ]) {
      expect(underCurrentName(text, "Promptician")).toBe(text);
    }
    expect(underCurrentName("T3 Code Mobile", "T3 Code")).toBe("T3 Code Mobile");
  });
});
