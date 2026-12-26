import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { Atom, AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import {
  createForegroundThreadSyncAtom,
  selectForegroundSyncedThreads,
} from "./foreground-thread-sync";

const LOCAL = EnvironmentId.make("local");
const REMOTE = EnvironmentId.make("remote");

function shell(
  id: string,
  options: {
    readonly environmentId?: EnvironmentId;
    readonly activeAt?: string;
    readonly settled?: boolean;
    readonly deleted?: boolean;
  } = {},
) {
  return {
    environmentId: options.environmentId ?? LOCAL,
    id: ThreadId.make(id),
    settledOverride: options.settled === true ? ("settled" as const) : null,
    deletedAt: options.deleted === true ? "2026-11-30T00:00:00.000Z" : null,
    latestUserMessageAt: options.activeAt ?? "2026-11-01T00:00:00.000Z",
    latestRun: null,
    updatedAt: "2026-11-01T00:00:00.000Z",
  };
}

const keys = (refs: ReadonlyArray<{ environmentId: string; threadId: string }>) =>
  refs.map((ref) => `${ref.environmentId}:${ref.threadId}`);

describe("selectForegroundSyncedThreads", () => {
  it("keeps the most recently active unsettled threads up to the limit", () => {
    const selected = selectForegroundSyncedThreads(
      [
        shell("old", { activeAt: "2026-11-01T00:00:00.000Z" }),
        shell("new", { activeAt: "2026-11-30T00:00:00.000Z" }),
        shell("mid", { environmentId: REMOTE, activeAt: "2026-11-15T00:00:00.000Z" }),
        shell("settled", { settled: true, activeAt: "2026-11-30T01:00:00.000Z" }),
        shell("deleted", { deleted: true, activeAt: "2026-11-30T02:00:00.000Z" }),
      ],
      2,
    );
    expect(keys(selected)).toEqual(["local:new", "remote:mid"]);
  });
});

describe("createForegroundThreadSyncAtom", () => {
  function makeHarness() {
    const tasks: Array<() => void> = [];
    const registry = AtomRegistry.make({
      scheduleTask: (task) => {
        tasks.push(task);
        return () => {};
      },
    });
    const flush = () => {
      for (let task = tasks.shift(); task !== undefined; task = tasks.shift()) task();
    };
    const threads = Atom.make<ReadonlyArray<ReturnType<typeof shell>>>([]).pipe(Atom.keepAlive);
    const states = Atom.family((key: string) => Atom.make(key).pipe(Atom.setIdleTTL(0)));
    const opened = new Set<string>();
    const stateAtom = (environmentId: EnvironmentId, threadId: ThreadId) => {
      const key = `${environmentId}:${threadId}`;
      opened.add(key);
      return states(key);
    };
    const sync = createForegroundThreadSyncAtom({ threadsAtom: threads, stateAtom, limit: 2 });
    return {
      registry,
      threads,
      sync,
      node: (key: string) => registry.getNodes().get(states(key)),
      openStreams: () => {
        flush();
        return [...opened].filter((key) => registry.getNodes().has(states(key))).toSorted();
      },
    };
  }

  it("opens unsettled threads while mounted and closes them when released", () => {
    const h = makeHarness();
    h.registry.set(h.threads, [shell("a"), shell("b", { settled: true })]);
    const release = h.registry.mount(h.sync);
    expect(h.openStreams()).toEqual(["local:a"]);

    h.registry.set(h.threads, [shell("a"), shell("c", { activeAt: "2026-11-20T00:00:00.000Z" })]);
    expect(h.openStreams()).toEqual(["local:a", "local:c"]);
    const kept = h.node("local:c");

    h.registry.set(h.threads, [shell("a", { settled: true }), shell("c")]);
    expect(h.openStreams()).toEqual(["local:c"]);
    // A thread that stays selected keeps its stream instead of restarting it.
    expect(h.node("local:c")).toBe(kept);

    release();
    expect(h.openStreams()).toEqual([]);
  });

  it("does not rebuild when only activity order changes", () => {
    const h = makeHarness();
    h.registry.set(h.threads, [
      shell("a", { activeAt: "2026-11-02T00:00:00.000Z" }),
      shell("b", { activeAt: "2026-11-03T00:00:00.000Z" }),
    ]);
    h.registry.mount(h.sync);
    const kept = h.registry.get(h.sync);

    h.registry.set(h.threads, [
      shell("a", { activeAt: "2026-11-04T00:00:00.000Z" }),
      shell("b", { activeAt: "2026-11-03T00:00:00.000Z" }),
    ]);
    expect(h.registry.get(h.sync)).toBe(kept);
    expect(h.openStreams()).toEqual(["local:a", "local:b"]);
  });
});
