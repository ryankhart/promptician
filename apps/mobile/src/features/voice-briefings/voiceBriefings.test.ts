import { describe, expect, it, vi } from "vite-plus/test";

import { VoiceBriefingQueue, type VoiceBriefingDependencies } from "./voiceBriefingQueue";
import {
  BRIEFING_FRESH_MS,
  briefingText,
  nextBriefings,
  spokenAddition,
  spokenReplyIsClear,
  type Briefing,
  type BriefingCandidate,
} from "./voiceBriefings";

const NOW = 1_000_000_000;

const candidate = (overrides: Partial<BriefingCandidate> = {}): BriefingCandidate => ({
  key: "env:thread-a",
  environmentId: "env",
  threadId: "thread-a",
  title: "Fix the login page",
  kind: "done",
  sinceMs: NOW - 1_000,
  ...overrides,
});

describe("nextBriefings", () => {
  const ENV = ["env"];

  it("says nothing about what already waits when it starts", () => {
    const first = nextBriefings(null, [candidate()], ENV, NOW);
    expect(first.briefings).toEqual([]);
    const again = nextBriefings(first.memory, [candidate()], ENV, NOW);
    expect(again.briefings).toEqual([]);
  });

  it("says nothing about what waits when a PC's threads load after it started", () => {
    // Opening the app: the first look runs before any threads have loaded.
    const empty = nextBriefings(null, [], [], NOW).memory;
    expect(nextBriefings(empty, [candidate()], ENV, NOW).briefings).toEqual([]);
  });

  it("speaks once per new wait, including the same thread waiting again", () => {
    const start = nextBriefings(null, [], ENV, NOW).memory;
    const done = nextBriefings(start, [candidate()], ENV, NOW);
    expect(done.briefings.map((briefing) => briefing.kind)).toEqual(["done"]);
    const repeat = nextBriefings(done.memory, [candidate()], ENV, NOW);
    expect(repeat.briefings).toEqual([]);
    const asked = nextBriefings(
      repeat.memory,
      [candidate({ kind: "input", sinceMs: NOW - 10 })],
      ENV,
      NOW,
    );
    expect(asked.briefings.map((briefing) => briefing.kind)).toEqual(["input"]);
  });

  it("stays quiet about old waits that come back after a reconnect", () => {
    const start = nextBriefings(null, [], ENV, NOW).memory;
    const stale = nextBriefings(
      start,
      [candidate({ sinceMs: NOW - BRIEFING_FRESH_MS - 1 })],
      ENV,
      NOW,
    );
    expect(stale.briefings).toEqual([]);
    // A thread that left the list and comes back with the same wait isn't news either.
    const left = nextBriefings(nextBriefings(start, [candidate()], ENV, NOW).memory, [], ENV, NOW);
    expect(nextBriefings(left.memory, [candidate()], ENV, NOW).briefings).toEqual([]);
  });
});

describe("briefingText", () => {
  it("names the thread and why it waits", () => {
    expect(briefingText({ kind: "done", title: "  Fix   login " })).toBe("Fix login finished.");
    expect(briefingText({ kind: "approval", title: "Deploy" })).toBe("Deploy needs your approval.");
    expect(briefingText({ kind: "failed", title: "Deploy" })).toBe("Deploy failed.");
    expect(briefingText({ kind: "limited", title: "Deploy" })).toBe("Deploy hit a usage limit.");
    expect(briefingText({ kind: "done", title: " " })).toBe("A thread finished.");
  });

  it("reads the question when there is one", () => {
    expect(
      briefingText({ kind: "input", title: "Deploy", question: "Which region should I use" }),
    ).toBe("Deploy is asking you something: Which region should I use.");
    expect(briefingText({ kind: "input", title: "Deploy", question: "Push it?" })).toBe(
      "Deploy is asking you something: Push it?",
    );
    expect(briefingText({ kind: "input", title: "Deploy", question: null })).toBe(
      "Deploy is asking you something.",
    );
    const long = briefingText({ kind: "input", title: "T", question: "word ".repeat(200) });
    expect(long.length).toBeLessThan(340);
  });
});

describe("spoken replies", () => {
  it("counts two or more real words as clear", () => {
    expect(spokenReplyIsClear("push it")).toBe(true);
    expect(spokenReplyIsClear("Yes, go ahead.")).toBe(true);
    expect(spokenReplyIsClear("yes")).toBe(false);
    expect(spokenReplyIsClear("uh um")).toBe(false);
    expect(spokenReplyIsClear("  ")).toBe(false);
  });

  it("finds what dictation added to the draft", () => {
    expect(spokenAddition("", "Push it")).toBe("Push it");
    expect(spokenAddition("Earlier text", "Earlier text and more")).toBe("and more");
    expect(spokenAddition("Same", "Same")).toBeNull();
  });
});

function setupQueue(overrides: Partial<VoiceBriefingDependencies> = {}) {
  const spoken: string[] = [];
  const sent: string[] = [];
  const logs: string[] = [];
  let heard: { before: string; after: string } | null = { before: "", after: "Ship it now" };
  const dependencies: VoiceBriefingDependencies = {
    settings: () => ({ listen: true, send: false }),
    blocker: () => null,
    busy: () => false,
    isOnScreen: () => false,
    stillWaiting: () => true,
    question: async () => "Which branch?",
    speak: async (_briefing, text) => {
      spoken.push(text);
      return true;
    },
    canListen: async () => true,
    listen: vi.fn(async () => heard),
    send: async (_briefing, text) => {
      sent.push(text);
      return true;
    },
    log: (message) => logs.push(message),
    wait: async () => {},
    ...overrides,
  };
  const queue = new VoiceBriefingQueue(dependencies);
  const run = async (briefings: ReadonlyArray<Briefing>) => {
    queue.add(briefings);
    await queue.idle();
  };
  return {
    queue,
    run,
    spoken,
    sent,
    logs,
    dependencies,
    hear: (next: typeof heard) => void (heard = next),
  };
}

const briefing = (overrides: Partial<BriefingCandidate> = {}): Briefing => {
  const base = candidate(overrides);
  return { ...base, identity: `${base.key}|${base.kind}|${base.sinceMs}` };
};

describe("VoiceBriefingQueue", () => {
  it("speaks, listens and leaves the reply as a draft by default", async () => {
    const setup = setupQueue();
    await setup.run([briefing()]);
    expect(setup.spoken).toEqual(["Fix the login page finished.", "Left as a draft."]);
    expect(setup.sent).toEqual([]);
  });

  it("sends a clear reply only when sending is on", async () => {
    const setup = setupQueue({ settings: () => ({ listen: true, send: true }) });
    await setup.run([briefing()]);
    expect(setup.sent).toEqual(["Ship it now"]);
    expect(setup.spoken.at(-1)).toBe("Sent.");
  });

  it("leaves the reply as a draft when sending is turned off while it listens", async () => {
    let send = true;
    const setup = setupQueue({
      settings: () => ({ listen: true, send }),
      listen: async () => {
        send = false;
        return { before: "", after: "Ship it now" };
      },
    });
    await setup.run([briefing()]);
    expect(setup.sent).toEqual([]);
    expect(setup.spoken.at(-1)).toBe("Left as a draft.");
  });

  it("says nothing more once briefings are turned off while a reply is sent", async () => {
    const sent: string[] = [];
    let clear = () => {};
    const setup = setupQueue({
      settings: () => ({ listen: true, send: true }),
      send: async (_briefing, text) => {
        sent.push(text);
        clear();
        return true;
      },
    });
    clear = () => setup.queue.clear();
    await setup.run([briefing()]);
    expect(sent).toEqual(["Ship it now"]);
    expect(setup.spoken).toEqual(["Fix the login page finished."]);
  });

  it("keeps an unclear reply, a reply added to older text, and a question's answer as drafts", async () => {
    for (const [heard, kind] of [
      [{ before: "", after: "yes" }, "done"],
      [{ before: "My notes", after: "My notes ship it now" }, "done"],
      [{ before: "", after: "Use the main branch" }, "input"],
    ] as const) {
      const setup = setupQueue({ settings: () => ({ listen: true, send: true }) });
      setup.hear(heard);
      await setup.run([briefing({ kind })]);
      expect(setup.sent).toEqual([]);
      expect(setup.spoken.at(-1)).toBe("Left as a draft.");
    }
  });

  it("reads the question and does not listen after an approval", async () => {
    const asked = setupQueue();
    await asked.run([briefing({ kind: "input" })]);
    expect(asked.spoken[0]).toBe("Fix the login page is asking you something: Which branch?");
    const approval = setupQueue();
    await approval.run([briefing({ kind: "approval" })]);
    expect(approval.spoken).toEqual(["Fix the login page needs your approval."]);
    expect(approval.dependencies.listen).not.toHaveBeenCalled();
  });

  it("stays quiet during a call, on silent and in Do not disturb, and for the thread on screen", async () => {
    const quiet = setupQueue({ blocker: () => "call" });
    await quiet.run([briefing()]);
    expect(quiet.spoken).toEqual([]);
    expect(quiet.logs).toContain("stayed quiet for done: call");
    const onScreen = setupQueue({ isOnScreen: () => true });
    await onScreen.run([briefing()]);
    expect(onScreen.spoken).toEqual([]);
  });

  it("speaks without listening when the app isn't on screen", async () => {
    const setup = setupQueue({ canListen: async () => false });
    await setup.run([briefing()]);
    expect(setup.spoken).toEqual(["Fix the login page finished."]);
    expect(setup.dependencies.listen).not.toHaveBeenCalled();
  });

  it("waits for the app's own audio, then gives up after a minute", async () => {
    let busy = true;
    const waits: number[] = [];
    const setup = setupQueue({
      busy: () => busy,
      wait: async (ms) => {
        waits.push(ms);
        if (waits.length === 3) busy = false;
      },
    });
    await setup.run([briefing()]);
    expect(setup.spoken[0]).toBe("Fix the login page finished.");
    const stuck = setupQueue({ busy: () => true });
    await stuck.run([briefing()]);
    expect(stuck.spoken).toEqual([]);
    expect(stuck.logs.at(-1)).toContain("stayed busy");
  });
});
