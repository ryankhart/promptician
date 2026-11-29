import { describe, expect, it } from "vite-plus/test";

import { currentClientLabel } from "./clientMetadata";

describe("currentClientLabel", () => {
  it("shows a device paired before the rename under the build's name", () => {
    expect(currentClientLabel("T3 Code Mobile", "Promptician")).toBe("Promptician Mobile");
    expect(currentClientLabel("T3 Code Desktop", "Promptician")).toBe("Promptician Desktop");
  });

  it("leaves every other label as the device sent it", () => {
    for (const label of ["Promptician Mobile", "T3 Code · laptop", "Ryan's T3 Code Mobile"]) {
      expect(currentClientLabel(label, "Promptician")).toBe(label);
    }
    expect(currentClientLabel("T3 Code Mobile", "T3 Code")).toBe("T3 Code Mobile");
  });
});
