import {
  SpeechSynthesisError,
  type SpeechSynthesisCatalog,
  type SpeechSynthesisRequest,
  type SpeechSynthesisWord,
} from "@t3tools/contracts/readAloud";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { readAloudSentenceEnds } from "@t3tools/shared/read-aloud";
import * as Deferred from "effect/Deferred";
import * as Scope from "effect/Scope";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import type { SpeechSynthesisPart } from "./CloudSpeech.ts";

/**
 * Microsoft Edge's natural voices through the edge-tts Python package
 * (https://github.com/rany2/edge-tts). Its CLI reports sentence timings only, so a short script
 * run with the package's own Python streams the MP3 and each word's timing as JSON lines.
 */
const SCRIPT = `
import asyncio, base64, json, sys
import edge_tts

def emit(value):
    sys.stdout.write(json.dumps(value) + "\\n")
    sys.stdout.flush()

async def main():
    if sys.argv[1] == "voices":
        for voice in await edge_tts.list_voices():
            emit({"n": voice["ShortName"], "l": voice["Locale"], "f": voice.get("FriendlyName", "")})
        return
    payload = sys.stdin.buffer.read()
    if not payload:
        return
    voice, rate, passages = json.loads(payload)
    audio_bytes = 0
    for text in passages:
        # edge-tts sends 48 kbit/s CBR MP3. Keep word times on the concatenated stream.
        ticks = audio_bytes * 10_000_000 // 6000
        speech = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
        async for chunk in speech.stream():
            if chunk["type"] == "audio":
                audio_bytes += len(chunk["data"])
                emit({"a": base64.b64encode(chunk["data"]).decode("ascii")})
            elif chunk["type"] == "WordBoundary":
                emit({"w": chunk["text"], "o": ticks + chunk["offset"], "d": chunk["duration"]})

asyncio.run(main())
`;

export const EDGE_DEFAULT_VOICE = "en-US-AvaMultilingualNeural";
const EDGE_DEFAULT_LANGUAGE = "en";
const EDGE_VOICE_NAME = /^[a-z]{2,3}-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*Neural$/;
const TICKS_PER_SECOND = 10_000_000;
const SYNTHESIS_STALL_TIMEOUT = "30 seconds";
const INSTALL_HINT =
  "Edge voices need edge-tts on this environment: run `uv tool install edge-tts`, or set T3CODE_EDGE_TTS_PYTHON to a Python that has it.";

const EdgeVoice = Schema.Struct({ n: Schema.String, l: Schema.String, f: Schema.String });
const EdgeLine = Schema.Union([
  Schema.Struct({ a: Schema.String }),
  Schema.Struct({ w: Schema.String, o: Schema.Finite, d: Schema.Finite }),
]);
const encodeSpeech = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Tuple([Schema.String, Schema.String, Schema.Array(Schema.String)])),
);
const decodeVoice = Schema.decodeUnknownEffect(Schema.fromJsonString(EdgeVoice));
const decodeLine = Schema.decodeUnknownEffect(Schema.fromJsonString(EdgeLine));
const isSynthesisError = Schema.is(SpeechSynthesisError);

/** `1.25` → `+25%`, the rate edge-tts takes. */
export const edgeRate = (speed: number) => {
  const percent = Math.round((speed - 1) * 100);
  return `${percent < 0 ? "-" : "+"}${Math.abs(percent)}%`;
};

/** "Microsoft Ava Online (Natural) - English (United States)" → "English (United States)". */
const languageOf = (friendlyName: string, locale: string) =>
  friendlyName.split(" - ").slice(1).join(" - ").trim() || locale;

/** "en-US-AvaMultilingualNeural" → "Ava Multilingual". */
const personOf = (shortName: string) =>
  (shortName.split("-").slice(2).join("-") || shortName)
    .replace(/Neural$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");

/** One model per language, so each voice list stays short; ids are ISO 639-1 codes. */
export const edgeCatalog = (
  voices: ReadonlyArray<typeof EdgeVoice.Type>,
): SpeechSynthesisCatalog => {
  const byLanguage = new Map<string, { name: string; voices: (typeof EdgeVoice.Type)[] }>();
  for (const voice of voices) {
    if (!EDGE_VOICE_NAME.test(voice.n)) continue;
    const code = voice.l.split("-")[0]!.toLowerCase();
    const entry = byLanguage.get(code) ?? {
      name: languageOf(voice.f, voice.l).replace(/\s*\(.*\)$/, ""),
      voices: [],
    };
    entry.voices.push(voice);
    byLanguage.set(code, entry);
  }
  const models = [...byLanguage.entries()]
    .map(([code, entry]) => {
      const sorted = entry.voices.toSorted(
        (left, right) => left.l.localeCompare(right.l) || left.n.localeCompare(right.n),
      );
      return {
        id: code,
        name: entry.name,
        voices: sorted.map((voice) => voice.n),
        voiceNames: Object.fromEntries(
          sorted.map((voice) => [
            voice.n,
            `${personOf(voice.n)} (${languageOf(voice.f, voice.l).replace(/^[^(]*\(|\)$/g, "")})`,
          ]),
        ),
        languages: [code],
        ...(code === EDGE_DEFAULT_LANGUAGE ? { recommended: true } : {}),
      };
    })
    .toSorted((left, right) => left.name.localeCompare(right.name));
  return {
    defaultModel: byLanguage.has(EDGE_DEFAULT_LANGUAGE)
      ? EDGE_DEFAULT_LANGUAGE
      : (models[0]?.id ?? ""),
    apiKeyProvider: null,
    supportsModelSelection: true,
    supportsVoiceSelection: true,
    speedAppliedByProvider: true,
    wordTimings: "provider",
    models,
  };
};

/**
 * Places the words Edge reports in the request text, in order. Edge may split or reword a token
 * ("3:45", "café's"), so a word that is not found nearby is skipped rather than misplaced.
 */
export const edgeWordPlacer = (text: string) => {
  const lower = text.toLowerCase();
  let cursor = 0;
  return (word: string, offset: number, duration: number): SpeechSynthesisWord | null => {
    const needle = word.trim();
    if (!needle) return null;
    let start = text.indexOf(needle, cursor);
    if (start < 0 || start - cursor > 200) start = lower.indexOf(needle.toLowerCase(), cursor);
    if (start < 0 || start - cursor > 200) return null;
    cursor = start + needle.length;
    return {
      start,
      end: cursor,
      startSeconds: offset / TICKS_PER_SECOND,
      endSeconds: (offset + duration) / TICKS_PER_SECOND,
    };
  };
};

// Give the next request enough playback runway, and never split the selected sentence.
export function edgePassages(text: string, from = 0) {
  if (text.length <= from + 350) return [text];
  const ends = readAloudSentenceEnds(text);
  const first = ends.find((end) => end >= from + 100);
  if (!first || first === text.length) return [text];
  const second = ends.find((end) => end >= first + 600) ?? text.length;
  return [text.slice(0, first), text.slice(first, second), text.slice(second)].filter(Boolean);
}

const edgePythonCandidates = (
  env: NodeJS.ProcessEnv,
  home: string,
  platform: NodeJS.Platform,
  path: Path.Path,
) => {
  const configured = env.T3CODE_EDGE_TTS_PYTHON?.trim();
  if (configured) return [configured];
  const uvTools = env.UV_TOOL_DIR?.trim();
  const toolRoots = [
    ...(uvTools ? [uvTools] : []),
    ...(platform === "win32"
      ? [path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), "uv", "tools")]
      : [path.join(env.XDG_DATA_HOME ?? path.join(home, ".local", "share"), "uv", "tools")]),
  ];
  return toolRoots.map((root) =>
    platform === "win32"
      ? path.join(root, "edge-tts", "Scripts", "python.exe")
      : path.join(root, "edge-tts", "bin", "python"),
  );
};

export class EdgeSpeech extends Context.Service<
  EdgeSpeech,
  {
    readonly catalog: Effect.Effect<SpeechSynthesisCatalog>;
    readonly stream: (
      request: SpeechSynthesisRequest,
    ) => Stream.Stream<SpeechSynthesisPart, SpeechSynthesisError>;
  }
>()("t3/speech/EdgeSpeech") {}

export const layer = Layer.effect(
  EdgeSpeech,
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const env = yield* HostProcess.Environment;
    const home = yield* HostProcess.HomeDirectory;
    const platform = yield* HostProcess.Platform;
    const unavailable = (cause?: unknown) =>
      new SpeechSynthesisError({ provider: "edge", reason: "unavailable", cause });

    const python = Effect.gen(function* () {
      const candidates = edgePythonCandidates(env, home, platform, path);
      for (const candidate of candidates) {
        if (yield* fileSystem.exists(candidate).pipe(Effect.orElseSucceed(() => false)))
          return candidate;
      }
      return candidates[0] ?? (platform === "win32" ? "python" : "python3");
    });

    const run = Effect.fn("EdgeSpeech.run")(function* (
      args: ReadonlyArray<string>,
      input?: Stream.Stream<Uint8Array>,
    ) {
      const child = yield* spawner.spawn(
        ChildProcess.make(yield* python, ["-I", "-c", SCRIPT, ...args], {
          stdin: input ?? "ignore",
          stdout: "pipe",
          stderr: "pipe",
          env: { PYTHONIOENCODING: "utf-8" },
          extendEnv: true,
        }),
      );
      const stderr = yield* child.stderr.pipe(
        Stream.decodeText(),
        Stream.mkString,
        Effect.forkScoped,
      );
      return { child, stderr };
    });

    const lines = ({ child, stderr }: Effect.Success<ReturnType<typeof run>>) =>
      child.stdout.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.filter((line) => line.trim() !== ""),
        Stream.concat(
          Stream.fromEffect(child.exitCode).pipe(
            Stream.flatMap((code) =>
              Number(code) === 0
                ? Stream.empty
                : Stream.fromEffect(Fiber.join(stderr)).pipe(
                    Stream.flatMap((text) =>
                      Stream.fail(unavailable(`exit ${code}: ${text.trim().slice(-500)}`)),
                    ),
                  ),
            ),
          ),
        ),
      );

    const loadCatalog = Effect.scoped(
      Effect.gen(function* () {
        const voices = yield* lines(yield* run(["voices"])).pipe(
          Stream.mapEffect((line) => decodeVoice(line)),
          Stream.runCollect,
        );
        return edgeCatalog(voices);
      }),
    ).pipe(Effect.timeout("30 seconds"), Effect.mapError(unavailable));
    const cachedCatalog = yield* Effect.cachedWithTTL(loadCatalog, (exit) =>
      Exit.isSuccess(exit) ? "1 day" : 0,
    );
    const catalog = cachedCatalog.pipe(
      Effect.orElseSucceed((): SpeechSynthesisCatalog => ({
        ...edgeCatalog([]),
        error: INSTALL_HINT,
      })),
    );

    // One idle interpreter when edge-tts is installed. Each read owns its process so cancellation can
    // terminate a slow network request without affecting the next selection.
    const owner = yield* Effect.scope;
    const standby = Effect.gen(function* () {
      const scope = yield* Scope.fork(owner);
      const input = yield* Deferred.make<Uint8Array>();
      const ready = yield* run(["speak"], Stream.fromEffect(Deferred.await(input))).pipe(
        Scope.provide(scope),
        Effect.forkIn(scope),
      );
      return { scope, input, ready };
    });
    let spare: Effect.Success<typeof standby> | undefined;
    const replenish = Effect.uninterruptible(
      Effect.gen(function* () {
        if (spare) return;
        const next = yield* standby;
        if (spare) yield* Scope.close(next.scope, Exit.void);
        else spare = next;
      }),
    );
    if (yield* fileSystem.exists(yield* python).pipe(Effect.orElseSucceed(() => false))) {
      yield* replenish;
    }
    const speak = Effect.fn("EdgeSpeech.speak")(function* (payload: Uint8Array) {
      const worker = yield* Effect.acquireRelease(
        Effect.sync(() => {
          const current = spare;
          spare = undefined;
          return current;
        }),
        (current, exit) => (current ? Scope.close(current.scope, exit) : Effect.void),
      );
      if (!worker)
        return yield* run(["speak"], Stream.make(payload)).pipe(Effect.ensuring(replenish));
      yield* Deferred.succeed(worker.input, payload);
      return yield* Fiber.join(worker.ready).pipe(Effect.ensuring(replenish));
    });

    const stream = (request: SpeechSynthesisRequest) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const voice = EDGE_VOICE_NAME.test(request.voice) ? request.voice : EDGE_DEFAULT_VOICE;
          const spoken = yield* speak(
            new TextEncoder().encode(
              yield* encodeSpeech([
                voice,
                edgeRate(request.speed),
                edgePassages(request.text, request.from),
              ]),
            ),
          );
          const place = edgeWordPlacer(request.text);
          return lines(spoken).pipe(
            Stream.mapEffect((line) => decodeLine(line)),
            Stream.flatMap((line): Stream.Stream<SpeechSynthesisPart> => {
              if ("a" in line) return Stream.make(Uint8Array.from(Buffer.from(line.a, "base64")));
              const word = place(line.w, line.o, line.d);
              return word ? Stream.make({ words: [word] }) : Stream.empty;
            }),
          );
        }),
      ).pipe(
        Stream.timeoutOrElse({
          duration: SYNTHESIS_STALL_TIMEOUT,
          orElse: () => Stream.fail(unavailable("stalled")),
        }),
        Stream.mapError((error) => (isSynthesisError(error) ? error : unavailable(error))),
        Stream.tapError((error) => Effect.logWarning("Edge speech failed", { cause: error.cause })),
        Stream.withSpan("EdgeSpeech.stream"),
      );

    return EdgeSpeech.of({ catalog, stream });
  }),
);
