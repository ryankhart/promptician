import { type ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import { effortOf, withEffort, withTalkModeEffort } from "./talkEffort";

const opus = (effort?: string): ModelSelection => ({
  instanceId: ProviderInstanceId.make("claudeAgent"),
  model: "claude-opus-5-5",
  ...(effort === undefined ? {} : { options: [{ id: "effort", value: effort }] }),
});

const effortLevels = (ids: ReadonlyArray<string>) => ({
  optionDescriptors: [
    {
      id: "effort",
      label: "Effort",
      type: "select" as const,
      options: ids.map((id) => ({ id, label: id, ...(id === "high" ? { isDefault: true } : {}) })),
    },
  ],
});

describe("talk mode effort", () => {
  it("lowers the effort only where the model offers low effort", () => {
    const claude = effortLevels(["low", "medium", "high", "xhigh", "max"]);
    expect(effortOf(withTalkModeEffort(opus("high"), claude))).toBe("low");
    expect(effortOf(withTalkModeEffort(opus(), claude))).toBe("low");
    const highOnly = opus("high");
    expect(withTalkModeEffort(highOnly, effortLevels(["medium", "high"]))).toBe(highOnly);
    expect(withTalkModeEffort(highOnly, undefined)).toBe(highOnly);
  });

  it("puts the effort back, or back to the model's default when none was picked", () => {
    const lowered = {
      ...opus("low"),
      options: [
        { id: "fastMode", value: false },
        { id: "effort", value: "low" },
      ],
    };
    expect(withEffort(lowered, "high").options).toEqual([
      { id: "fastMode", value: false },
      { id: "effort", value: "high" },
    ]);
    expect(withEffort(lowered, undefined).options).toEqual([{ id: "fastMode", value: false }]);
  });
});
