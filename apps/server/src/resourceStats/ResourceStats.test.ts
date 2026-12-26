import { assert, describe, it } from "@effect/vitest";
import {
  appendResourceStatsSamples,
  type ResourceStatsSample,
} from "@t3tools/contracts/resourceStats";

import { cpuPercentBetween, parseNvidiaSmi } from "./ResourceStats.ts";

const MIB = 1024 * 1024;

describe("parseNvidiaSmi", () => {
  it("reads one GPU's load and memory in MiB", () => {
    assert.deepStrictEqual(parseNvidiaSmi("87, 11468, 16376\r\n"), {
      utilizationPercent: 87,
      memoryUsedBytes: 11468 * MIB,
      memoryTotalBytes: 16376 * MIB,
    });
  });

  it("adds up several GPUs' memory and reports the busiest", () => {
    assert.deepStrictEqual(parseNvidiaSmi("10, 1000, 8000\n60, 2000, 8000\n"), {
      utilizationPercent: 60,
      memoryUsedBytes: 3000 * MIB,
      memoryTotalBytes: 16000 * MIB,
    });
  });

  it("returns null for errors and unsupported fields", () => {
    assert.strictEqual(parseNvidiaSmi(""), null);
    assert.strictEqual(
      parseNvidiaSmi("NVIDIA-SMI has failed because it couldn't communicate with the driver."),
      null,
    );
    assert.strictEqual(parseNvidiaSmi("[N/A], 512, 4096"), null);
  });
});

describe("cpuPercentBetween", () => {
  it("is the busy share of CPU time between two readings", () => {
    assert.strictEqual(
      cpuPercentBetween(
        { at: 0, idle: 1_000, total: 2_000 },
        { at: 10, idle: 1_750, total: 3_000 },
      ),
      25,
    );
  });

  it("is 0 when no time passed or the counters went backwards", () => {
    assert.strictEqual(
      cpuPercentBetween({ at: 0, idle: 10, total: 20 }, { at: 0, idle: 10, total: 20 }),
      0,
    );
    assert.strictEqual(
      cpuPercentBetween({ at: 0, idle: 10, total: 20 }, { at: 5, idle: 5, total: 30 }),
      0,
    );
  });
});

describe("appendResourceStatsSamples", () => {
  const sample = (sampledAt: number): ResourceStatsSample => ({
    sampledAt,
    cpuPercent: 1,
    memoryUsedBytes: 1,
    memoryTotalBytes: 2,
    gpu: null,
  });

  it("skips samples it already has, as when history and a live tick overlap", () => {
    const history = appendResourceStatsSamples([], [sample(1), sample(2)]);
    assert.deepStrictEqual(
      appendResourceStatsSamples(history, [sample(2), sample(3)]).map((s) => s.sampledAt),
      [1, 2, 3],
    );
  });

  it("keeps the last 24 samples", () => {
    const many = Array.from({ length: 30 }, (_, index) => sample(index));
    const kept = appendResourceStatsSamples([], many);
    assert.strictEqual(kept.length, 24);
    assert.strictEqual(kept[0]?.sampledAt, 6);
  });

  it("drops samples more than 2 minutes older than the newest, as after a reconnect", () => {
    const before = appendResourceStatsSamples([], [sample(0), sample(5_000)]);
    assert.deepStrictEqual(
      appendResourceStatsSamples(before, [sample(130_000)]).map((s) => s.sampledAt),
      [130_000],
    );
  });
});
