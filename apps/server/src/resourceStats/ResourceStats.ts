import * as NodeOS from "node:os";
import {
  RESOURCE_STATS_AVERAGE_WINDOW_MS,
  RESOURCE_STATS_HISTORY_LENGTH,
  RESOURCE_STATS_INTERVAL_MS,
  type ResourceStatsGpu,
  type ResourceStatsSample,
  type ResourceStatsUpdate,
} from "@t3tools/contracts/resourceStats";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

export class ResourceStats extends Context.Service<
  ResourceStats,
  {
    /** Recent history first, then one sample every few seconds; samples only while someone listens. */
    readonly updates: Stream.Stream<ResourceStatsUpdate>;
  }
>()("t3/resourceStats/ResourceStats") {}

export interface CpuReading {
  readonly at: number;
  readonly idle: number;
  readonly total: number;
}

interface GpuReading {
  readonly at: number;
  readonly gpu: ResourceStatsGpu;
}

const MIB = 1024 * 1024;
// Readings just past the window still count, so a late tick keeps a full 10 s base.
const WINDOW_SLACK_MS = 1_000;
const GPU_RETRY_MS = 60_000;
const HISTORY_MAX_AGE_MS = RESOURCE_STATS_HISTORY_LENGTH * RESOURCE_STATS_INTERVAL_MS;

export function readCpu(at: number): CpuReading {
  return NodeOS.cpus().reduce(
    (sum, { times }) => ({
      at,
      idle: sum.idle + times.idle,
      total: sum.total + times.user + times.nice + times.sys + times.idle + times.irq,
    }),
    { at, idle: 0, total: 0 },
  );
}

export function cpuPercentBetween(from: CpuReading, to: CpuReading): number {
  const total = to.total - from.total;
  const idle = to.idle - from.idle;
  if (total <= 0 || idle < 0) return 0;
  return Math.min(100, Math.max(0, (1 - idle / total) * 100));
}

/** Parses `nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits`; several GPUs add up their memory and report the busiest. */
export function parseNvidiaSmi(output: string): ResourceStatsGpu | null {
  const gpus = output.split(/\r?\n/).flatMap((line) => {
    const fields = line.split(",").map((field) => Number(field.trim()));
    if (fields.length !== 3 || fields.some((value) => !Number.isFinite(value) || value < 0)) {
      return [];
    }
    const [utilization = 0, used = 0, total = 0] = fields;
    return [{ utilization: Math.min(100, utilization), used, total }];
  });
  if (gpus.length === 0) return null;
  return {
    utilizationPercent: Math.max(...gpus.map((gpu) => gpu.utilization)),
    memoryUsedBytes: Math.round(gpus.reduce((sum, gpu) => sum + gpu.used, 0) * MIB),
    memoryTotalBytes: Math.round(gpus.reduce((sum, gpu) => sum + gpu.total, 0) * MIB),
  };
}

const withinWindow = <A extends { readonly at: number }>(readings: ReadonlyArray<A>, now: number) =>
  readings.filter(
    (reading) => now - reading.at <= RESOURCE_STATS_AVERAGE_WINDOW_MS + WINDOW_SLACK_MS,
  );

const make = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const cpuReadings = yield* Ref.make<ReadonlyArray<CpuReading>>([]);
  const gpuReadings = yield* Ref.make<ReadonlyArray<GpuReading>>([]);
  const gpuRetryAt = yield* Ref.make(0);
  const history = yield* Ref.make<ReadonlyArray<ResourceStatsSample>>([]);

  const readGpu = Effect.fn("ResourceStats.readGpu")(function* (now: number) {
    if (now < (yield* Ref.get(gpuRetryAt))) return null;
    const output = yield* spawner
      .string(
        ChildProcess.make(
          "nvidia-smi",
          ["--query-gpu=utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
          { stdin: "ignore", stderr: "ignore" },
        ),
      )
      .pipe(
        Effect.timeout("3 seconds"),
        Effect.orElseSucceed(() => ""),
      );
    return parseNvidiaSmi(output);
  });

  const sample = Effect.fn("ResourceStats.sample")(function* () {
    let now = yield* Clock.currentTimeMillis;
    let cpuBase = withinWindow(yield* Ref.get(cpuReadings), now);
    if (cpuBase.length === 0) {
      // Nothing recent to measure against, as when the first viewer arrives.
      cpuBase = [readCpu(now)];
      yield* Effect.sleep("1 second");
      now = yield* Clock.currentTimeMillis;
    }
    const cpu = readCpu(now);
    yield* Ref.set(cpuReadings, [...cpuBase, cpu]);

    const recentGpus = withinWindow(yield* Ref.get(gpuReadings), now);
    const freshGpu = yield* readGpu(now);
    // No NVIDIA driver is the common case; don't spawn a failing process every tick.
    // A GPU seen moments ago keeps its last reading through one slow or failed read.
    if (freshGpu === null && recentGpus.length === 0) {
      yield* Ref.set(gpuRetryAt, now + GPU_RETRY_MS);
    }
    const gpus = freshGpu === null ? recentGpus : [...recentGpus, { at: now, gpu: freshGpu }];
    const latestGpu = gpus.at(-1)?.gpu ?? null;
    yield* Ref.set(gpuReadings, gpus);

    const totalMemory = NodeOS.totalmem();
    const next: ResourceStatsSample = {
      sampledAt: now,
      cpuPercent: cpuPercentBetween(cpuBase[0] ?? cpu, cpu),
      // libuv reads MemAvailable on Linux and ullAvailPhys on Windows, so cache counts as free.
      memoryUsedBytes: Math.max(0, totalMemory - NodeOS.freemem()),
      memoryTotalBytes: totalMemory,
      gpu:
        latestGpu === null
          ? null
          : {
              ...latestGpu,
              utilizationPercent:
                gpus.reduce((sum, reading) => sum + reading.gpu.utilizationPercent, 0) /
                gpus.length,
            },
    };
    const samples = yield* Ref.updateAndGet(history, (entries) =>
      [...entries, next]
        .filter((entry) => now - entry.sampledAt <= HISTORY_MAX_AGE_MS)
        .slice(-RESOURCE_STATS_HISTORY_LENGTH),
    );
    // The previous sample rides along: a viewer that joins between reading the backlog and
    // attaching here would otherwise miss it. Clients drop the duplicate.
    return samples.slice(-2);
  });

  const live = yield* Stream.fromEffectSchedule(
    sample(),
    Schedule.fixed(RESOURCE_STATS_INTERVAL_MS),
  ).pipe(Stream.share({ capacity: 1, strategy: "sliding" }));

  const updates = Stream.unwrap(
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const backlog = (yield* Ref.get(history)).filter(
        (entry) => now - entry.sampledAt <= HISTORY_MAX_AGE_MS,
      );
      const liveUpdates = live.pipe(Stream.map((samples) => ({ samples })));
      return backlog.length === 0
        ? liveUpdates
        : Stream.concat(Stream.make({ samples: backlog }), liveUpdates);
    }),
  );

  return ResourceStats.of({ updates });
});

export const layer = Layer.effect(ResourceStats, make);
