import { describe, expect, it } from "vite-plus/test";
import { matchInlineSkills, resolveSkillReads } from "./inlineSkills.ts";

describe("matchInlineSkills", () => {
  it("preserves offsets, skill identity, first-name precedence, and unknown tokens", () => {
    const first = { name: "design", displayName: "Design" };
    const duplicate = { name: "design", displayName: "Other design" };
    const namespaced = { name: "pdf:pdf" };
    const matches = [
      ...matchInlineSkills("Use $design then $missing and $pdf:pdf, $pdf:pdf $design", [
        first,
        duplicate,
        namespaced,
      ]),
    ];
    expect(matches).toEqual([
      { start: 4, end: 11, skill: first, rawText: "$design" },
      { start: 30, end: 38, skill: namespaced, rawText: "$pdf:pdf" },
      { start: 40, end: 48, skill: namespaced, rawText: "$pdf:pdf" },
      { start: 49, end: 56, skill: first, rawText: "$design" },
    ]);
    expect(matches[0]?.skill).toBe(first);
    expect(matches[1]?.skill).toBe(namespaced);
    expect(matches[2]?.skill).toBe(namespaced);
    expect(matches[3]?.skill).toBe(first);
  });

  it("reads backticks in rendered text as literal, not as code", () => {
    expect([...matchInlineSkills("`use $design now`", [{ name: "design" }])]).toHaveLength(1);
  });
});

describe("resolveSkillReads", () => {
  it("deduplicates skills read through home variables, Windows casing, and alternate paths", () => {
    const skills = [
      {
        name: "change-my-t3-code",
        path: "C:\\Users\\alice\\skills\\change-my-t3-code\\SKILL.md",
      },
      {
        name: "android-delivery",
        path: "C:\\Users\\alice\\skills\\android-delivery\\SKILL.md",
      },
    ];

    expect(
      resolveSkillReads(
        [
          "C:\\Users\\alice\\skills\\change-my-t3-code\\SKILL.md",
          "c:/users/alice/skills/change-my-t3-code/SKILL.md",
          "$HOME/skills/change-my-t3-code/SKILL.md",
          "$env:USERPROFILE\\skills\\change-my-t3-code\\SKILL.md",
          "%USERPROFILE%/skills/change-my-t3-code/SKILL.md",
          "C:\\Users\\alice\\.agents\\skills\\android-delivery\\SKILL.md",
          "C:\\Users\\alice\\skills\\android-delivery\\SKILL.md",
          "android-delivery",
        ],
        skills,
      ),
    ).toEqual([
      {
        name: "change-my-t3-code",
        path: "C:\\Users\\alice\\skills\\change-my-t3-code\\SKILL.md",
      },
      {
        name: "android-delivery",
        path: "C:\\Users\\alice\\skills\\android-delivery\\SKILL.md",
      },
    ]);
  });

  it("skips unexpanded home-variable paths when no known skill matches and keeps distinct skills", () => {
    expect(
      resolveSkillReads([
        "$HOME/skills/change-my-t3-code/SKILL.md",
        "${HOME}/skills/change-my-t3-code/SKILL.md",
        "~/skills/change-my-t3-code/SKILL.md",
        ".agents/skills/test-mobile/SKILL.md",
        "/repo/.agents/skills/test-mobile/SKILL.md",
        "/repo/.agents/skills/full-send/SKILL.md",
      ]),
    ).toEqual([
      {
        name: "test-mobile",
        path: "/repo/.agents/skills/test-mobile/SKILL.md",
      },
      {
        name: "full-send",
        path: "/repo/.agents/skills/full-send/SKILL.md",
      },
    ]);
  });
});
