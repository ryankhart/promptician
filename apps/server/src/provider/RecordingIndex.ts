import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- FFmpeg needs bounded binary output and cancellation.
import * as NodeChildProcess from "node:child_process";
import { DEFAULT_SPEECH_TRANSCRIPTION_OPTIONS } from "@t3tools/contracts/speech";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type { SpeechService } from "../speech/SpeechService.ts";

const encodeEntry = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const decodeEntry = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ transcript: Schema.String })),
);

export function recordingTranscript(index: string) {
  return index
    .split("\n")
    .flatMap((line) => {
      if (!line.startsWith("{")) return [];
      const entry = decodeEntry(line);
      if (Option.isNone(entry)) return [];
      const text = entry.value.transcript.trim();
      return text && text !== "[transcription unavailable]" ? [text] : [];
    })
    .join(" ");
}
export const isRecordingPath = (path: string) => /\.(mp4|mov|m4v|mkv|webm)$/i.test(path);

export function recordingWindows(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) return [];
  return Array.from({ length: Math.ceil(duration / 120) }, (_, i) => ({
    start: i * 120,
    end: Math.min(duration, (i + 1) * 120),
    reviewStart: Math.max(0, i * 120 - 15),
    reviewEnd: Math.min(duration, (i + 1) * 120 + 15),
  }));
}

const run = Effect.fn("RecordingIndex.decode")(function* (
  command: "ffprobe" | "ffmpeg",
  args: string[],
) {
  return yield* Effect.tryPromise({
    try: (signal) =>
      new Promise<{ stdout: Buffer; stderr: Buffer }>((resolve, reject) => {
        NodeChildProcess.execFile(
          command,
          args,
          {
            signal,
            timeout: 120000,
            maxBuffer: 10 * 1024 ** 2,
            encoding: "buffer",
            windowsHide: true,
          },
          (error, stdout, stderr) => (error ? reject(error) : resolve({ stdout, stderr })),
        );
      }),
    catch: () => ({ _tag: "DecoderUnavailable" }) as const,
  });
});

export const indexRecording = Effect.fn("RecordingIndex.index")(function* (
  path: string,
  transcribe: SpeechService["Service"]["transcribe"],
) {
  const fs = yield* FileSystem.FileSystem;
  const append = (line: string) => fs.writeFileString(path + ".txt", line + "\n", { flag: "a" });
  const source = [
    "-protocol_whitelist",
    "file",
    "-format_whitelist",
    "mov,matroska,webm",
    "-i",
    path,
  ];
  const probe = yield* run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=codec_type",
    "-of",
    "default=nw=1",
    ...source,
  ]);
  const metadata = probe.stdout.toString();
  const windows = recordingWindows(Number(metadata.match(/^duration=([\d.]+)/m)?.[1]));
  if (!windows.length || !metadata.includes("codec_type=video"))
    return yield* Effect.fail({ _tag: "InvalidRecording" } as const);
  const audio = metadata.includes("codec_type=audio");
  yield* append(
    "Review windows: " +
      windows.map((w) => w.reviewStart + "–" + w.reviewEnd).join(", ") +
      (audio ? "" : " (no audio track)"),
  );
  for (const w of windows) {
    if (!(yield* fs.exists(path))) return;
    const args = [
      "-nostdin",
      "-hide_banner",
      "-threads",
      "2",
      "-ss",
      String(w.start),
      "-t",
      String(w.end - w.start),
      ...source,
    ];
    const decoded = yield* run("ffmpeg", [
      ...args,
      "-map",
      "0:v:0",
      "-vf",
      "fps=2,scale=240:-2,select='gt(scene,0.08)',showinfo",
      "-f",
      "null",
      "-",
      ...(audio
        ? [
            "-t",
            String(w.end - w.start),
            "-map",
            "0:a:0",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-af",
            "aresample=async=1:first_pts=0,alimiter=limit=0.99:level=false",
            "-f",
            "f32le",
            "pipe:1",
          ]
        : []),
    ]).pipe(Effect.orElseSucceed(() => undefined));
    if (!decoded) {
      yield* append("Decode gap " + w.start + "–" + w.end);
      continue;
    }
    const changes = Array.from(
      decoded.stderr.toString().matchAll(/pts_time:\s*([\d.]+)/g),
      (m) => w.start + Number(m[1]),
    );
    yield* append(
      "Visual change candidates " +
        w.start +
        "–" +
        w.end +
        ": " +
        (changes.join(", ") || "none detected"),
    );
    if (!audio) continue;
    const rate = 16000 * 4;
    if (!decoded.stdout.length) yield* append("Audio gap " + w.start + "–" + w.end);
    for (let i = 0; i < decoded.stdout.length; i += 30 * rate) {
      if (!(yield* fs.exists(path))) return;
      const pcm = decoded.stdout.subarray(i, i + 30 * rate);
      const text = yield* transcribe(pcm, DEFAULT_SPEECH_TRANSCRIPTION_OPTIONS).pipe(
        Effect.orElseSucceed(() => null),
      );
      yield* append(
        yield* encodeEntry({
          start: w.start + i / rate,
          end: w.start + (i + pcm.length) / rate,
          transcript: text ?? "[transcription unavailable]",
        }),
      );
    }
  }
  yield* append("Recording index complete.");
});
