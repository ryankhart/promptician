import { describe, expect, it } from "vite-plus/test";
import { recordingTranscript, recordingWindows } from "./RecordingIndex.ts";

describe("recording timeline", () => {
  it("keeps spoken requests in order without index metadata or transcription gaps", () => {
    expect(
      recordingTranscript(
        [
          "Review windows: 0–135",
          '{"start":0,"end":30,"transcript":"The widget is duplicated."}',
          '{"transcript":"[transcription unavailable]"}',
          '{"transcript":"  "}',
          "Visual change candidates 0–120: 12",
          '{"transcript":"Remove the old one."}',
          '{"transcript":',
        ].join("\n"),
      ),
    ).toBe("The widget is duplicated. Remove the old one.");
  });

  it("indexes each second once while retaining context across review boundaries", () => {
    expect(recordingWindows(241.5)).toEqual([
      { start: 0, end: 120, reviewStart: 0, reviewEnd: 135 },
      { start: 120, end: 240, reviewStart: 105, reviewEnd: 241.5 },
      { start: 240, end: 241.5, reviewStart: 225, reviewEnd: 241.5 },
    ]);
    expect(recordingWindows(120)).toHaveLength(1);
    expect(recordingWindows(Infinity)).toEqual([]);
  });
});
