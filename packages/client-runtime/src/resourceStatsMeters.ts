import type { ResourceStatsSample } from "@t3tools/contracts/resourceStats";
import { resourceStatsLevel } from "@t3tools/contracts/resourceStats";

export interface ResourceStatsMeter {
  readonly key: "cpu" | "ram" | "gpu" | "vram";
  readonly label: string;
  readonly percent: number;
  readonly level: "ok" | "high" | "critical";
  /** Compact, for the header: "23%" or "18.4/32G". */
  readonly short: string;
  /** Spelled out, for the popover and sheet: "23%" or "18.4 / 31.9 GB". */
  readonly long: string;
  /** Oldest first, 0–100. */
  readonly history: ReadonlyArray<number>;
}

const GIB = 1024 ** 3;
const percentOf = (used: number, total: number) =>
  total > 0 ? Math.min(100, Math.max(0, (used / total) * 100)) : 0;

function memoryMeter(
  key: "ram" | "vram",
  label: string,
  samples: ReadonlyArray<ResourceStatsSample>,
  read: (sample: ResourceStatsSample) => { used: number; total: number } | null,
): ResourceStatsMeter | null {
  const latest = samples.at(-1);
  const current = latest === undefined ? null : read(latest);
  if (current === null) return null;
  const percent = percentOf(current.used, current.total);
  const used = (current.used / GIB).toFixed(1);
  return {
    key,
    label,
    percent,
    level: resourceStatsLevel(percent),
    short: `${used}/${Math.round(current.total / GIB)}G`,
    long: `${used} / ${(current.total / GIB).toFixed(1)} GB`,
    history: samples.flatMap((sample) => {
      const value = read(sample);
      return value === null ? [] : [percentOf(value.used, value.total)];
    }),
  };
}

function loadMeter(
  key: "cpu" | "gpu",
  label: string,
  samples: ReadonlyArray<ResourceStatsSample>,
  read: (sample: ResourceStatsSample) => number | null,
): ResourceStatsMeter | null {
  const latest = samples.at(-1);
  const percent = latest === undefined ? null : read(latest);
  if (percent === null) return null;
  const text = `${Math.round(percent)}%`;
  return {
    key,
    label,
    percent,
    level: resourceStatsLevel(percent),
    short: text,
    long: text,
    history: samples.flatMap((sample) => {
      const value = read(sample);
      return value === null ? [] : [value];
    }),
  };
}

/** CPU, RAM, GPU and VRAM from the newest sample, with each one's history; GPU rows only with a GPU. */
export function resourceStatsMeters(
  samples: ReadonlyArray<ResourceStatsSample>,
): ReadonlyArray<ResourceStatsMeter> {
  return [
    loadMeter("cpu", "CPU", samples, (sample) => sample.cpuPercent),
    memoryMeter("ram", "RAM", samples, (sample) => ({
      used: sample.memoryUsedBytes,
      total: sample.memoryTotalBytes,
    })),
    loadMeter("gpu", "GPU", samples, (sample) => sample.gpu?.utilizationPercent ?? null),
    memoryMeter("vram", "VRAM", samples, (sample) =>
      sample.gpu === null
        ? null
        : { used: sample.gpu.memoryUsedBytes, total: sample.gpu.memoryTotalBytes },
    ),
  ].filter((meter): meter is ResourceStatsMeter => meter !== null);
}

/** The meter running hottest, for a single at-a-glance signal. */
export function hottestResourceStatsMeter(
  meters: ReadonlyArray<ResourceStatsMeter>,
): ResourceStatsMeter | null {
  return meters.reduce<ResourceStatsMeter | null>(
    (hottest, meter) => (hottest === null || meter.percent > hottest.percent ? meter : hottest),
    null,
  );
}
