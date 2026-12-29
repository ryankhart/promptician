import { describe, expect, it } from "vite-plus/test";

import { edgeCatalog, edgePassages, edgeRate, edgeWordPlacer } from "./EdgeSpeech.ts";

describe("edgeRate", () => {
  it("turns a playback speed into an edge-tts rate", () => {
    expect(edgeRate(1)).toBe("+0%");
    expect(edgeRate(1.25)).toBe("+25%");
    expect(edgeRate(0.75)).toBe("-25%");
  });
});

describe("edgeWordPlacer", () => {
  it("places reported words in the text and converts ticks to seconds", () => {
    const place = edgeWordPlacer("Hello there, it's 3:45 and the café's open.");
    expect(place("Hello", 1_363_750, 2_954_580)).toEqual({
      start: 0,
      end: 5,
      startSeconds: 0.136375,
      endSeconds: 0.431833,
    });
    expect(place("there", 4_431_660, 2_613_750)).toMatchObject({ start: 6, end: 11 });
    expect(place("it's", 10_568_330, 1_363_750)).toMatchObject({ start: 13, end: 17 });
    expect(place("3:45", 12_045_410, 9_318_330)).toMatchObject({ start: 18, end: 22 });
  });

  it("skips a word it cannot find without losing its place", () => {
    const place = edgeWordPlacer("One two three");
    expect(place("One", 0, 1)).toMatchObject({ start: 0 });
    expect(place("twenty", 1, 1)).toBeNull();
    expect(place("TWO", 2, 1)).toMatchObject({ start: 4, end: 7 });
  });
});

describe("edgeCatalog", () => {
  it("groups voices by language and recommends English", () => {
    const catalog = edgeCatalog([
      {
        n: "de-DE-KatjaNeural",
        l: "de-DE",
        f: "Microsoft Katja Online (Natural) - German (Germany)",
      },
      {
        n: "en-US-AvaMultilingualNeural",
        l: "en-US",
        f: "Microsoft AvaMultilingual Online (Natural) - English (United States)",
      },
      {
        n: "en-GB-SoniaNeural",
        l: "en-GB",
        f: "Microsoft Sonia Online (Natural) - English (United Kingdom)",
      },
      { n: "not-a-voice", l: "en-US", f: "" },
    ]);
    expect(catalog.defaultModel).toBe("en");
    expect(catalog.apiKeyProvider).toBeNull();
    expect(catalog.wordTimings).toBe("provider");
    expect(catalog.models.map((model) => [model.id, model.name])).toEqual([
      ["en", "English"],
      ["de", "German"],
    ]);
    const english = catalog.models[0]!;
    expect(english.voices).toEqual(["en-GB-SoniaNeural", "en-US-AvaMultilingualNeural"]);
    expect(english.voiceNames).toEqual({
      "en-GB-SoniaNeural": "Sonia (United Kingdom)",
      "en-US-AvaMultilingualNeural": "Ava Multilingual (United States)",
    });
    expect(english.recommended).toBe(true);
  });
});

describe("edgePassages", () => {
  it("keeps the selected word and its context together and preserves every following sentence", () => {
    const sentence =
      "The morning train was already crossing the valley when sunlight reached the station. ";
    const text = sentence.repeat(70);
    const from = sentence.length * 2 + 30;
    const parts = edgePassages(text, from);
    expect(parts[0]).toBe(sentence.repeat(4));
    expect(parts).toHaveLength(3);
    expect(parts.join("")).toBe(text);
    expect(edgePassages(sentence)).toEqual([sentence]);
  });
});
