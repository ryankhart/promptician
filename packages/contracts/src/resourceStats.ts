import * as Schema from "effect/Schema";

import { NonNegativeInt } from "./baseSchemas.ts";

/** How often the server samples while someone watches. */
export const RESOURCE_STATS_INTERVAL_MS = 5_000;
/** CPU and GPU load are averaged over this window, so a one-second spike doesn't flicker. */
export const RESOURCE_STATS_AVERAGE_WINDOW_MS = 10_000;
/** How much history a new subscriber gets and the clients keep: 2 minutes. */
export const RESOURCE_STATS_HISTORY_LENGTH = 24;

const Percent = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }));

export const ResourceStatsGpu = Schema.Struct({
  utilizationPercent: Percent,
  memoryUsedBytes: NonNegativeInt,
  memoryTotalBytes: NonNegativeInt,
});
export type ResourceStatsGpu = typeof ResourceStatsGpu.Type;

/** Whole-machine load on the environment's host. */
export const ResourceStatsSample = Schema.Struct({
  sampledAt: NonNegativeInt,
  cpuPercent: Percent,
  memoryUsedBytes: NonNegativeInt,
  memoryTotalBytes: NonNegativeInt,
  /** Null without an NVIDIA GPU whose driver answers `nvidia-smi`. */
  gpu: Schema.NullOr(ResourceStatsGpu),
});
export type ResourceStatsSample = typeof ResourceStatsSample.Type;

/** The first update carries the recent history; each later one a single new sample. */
export const ResourceStatsUpdate = Schema.Struct({
  samples: Schema.Array(ResourceStatsSample),
});
export type ResourceStatsUpdate = typeof ResourceStatsUpdate.Type;

/** Appends newer samples and keeps the last 2 minutes, also across a gap such as a reconnect. */
export function appendResourceStatsSamples(
  history: ReadonlyArray<ResourceStatsSample>,
  incoming: ReadonlyArray<ResourceStatsSample>,
): ReadonlyArray<ResourceStatsSample> {
  const next = [...history];
  for (const sample of incoming) {
    const last = next.at(-1);
    if (last !== undefined && sample.sampledAt <= last.sampledAt) continue;
    next.push(sample);
  }
  const newest = next.at(-1)?.sampledAt ?? 0;
  const maxAgeMs = RESOURCE_STATS_HISTORY_LENGTH * RESOURCE_STATS_INTERVAL_MS;
  return next
    .filter((sample) => newest - sample.sampledAt <= maxAgeMs)
    .slice(-RESOURCE_STATS_HISTORY_LENGTH);
}

/** "ok" below 85%, "high" from 85%, "critical" from 95%. */
export function resourceStatsLevel(percent: number): "ok" | "high" | "critical" {
  if (percent >= 95) return "critical";
  if (percent >= 85) return "high";
  return "ok";
}
