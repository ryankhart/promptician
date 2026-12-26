import type {
  ServerProviderUsageLimits,
  ServerProviderUsageWindow,
} from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import {
  backlogReady,
  chooseHelper,
  helperWorkspace,
  remaining,
  subscriptionReady,
} from "./astraRouting.ts";

describe("helperWorkspace", () => {
  it("runs automatic research in place even for callers that request a worktree", () => {
    for (const isolation of [undefined, "shared", "worktree"] as const) {
      const result = helperWorkspace(true, "research", isolation, "Check installer options");
      expect(result.isolated).toBe(false);
      expect(result.task).toContain("Do not modify files");
      expect(result.task).toContain("Check installer options");
    }
  });

  it("keeps other automatic roles isolated and honors manual isolation", () => {
    for (const role of [undefined, "implementation", "review", "design", "test", "general"]) {
      expect(helperWorkspace(true, role, "shared", "task")).toEqual({
        isolated: true,
        task: "task",
      });
    }
    expect(helperWorkspace(false, "research", "worktree", "task")).toEqual({
      isolated: true,
      task: "task",
    });
    expect(helperWorkspace(false, "research", undefined, "task")).toEqual({
      isolated: false,
      task: "task",
    });
  });
});

const NOW = Date.parse("2026-12-13T20:00:00.000Z");
const MINUTE_MS = 60_000;

const isoOffset = (deltaMs: number): string =>
  DateTime.formatIso(DateTime.makeUnsafe(NOW + deltaMs));

const DEFAULT_MODEL = {
  claudeAgent: "claude-opus-5-5",
  antigravity: "gemini-4-neon",
  codex: "gpt-6.3-astra",
} as const;

const DEFAULT_AUTH_TYPE = {
  claudeAgent: "max",
  antigravity: "oauth-personal",
  codex: "chatgpt",
} as const;

type KnownId = keyof typeof DEFAULT_MODEL;

function makeWindow(
  overrides: Partial<Omit<ServerProviderUsageWindow, "resetsAt">> & {
    resetsAt?: string | undefined;
  } = {},
): ServerProviderUsageWindow {
  const hasResetsAt = Object.hasOwn(overrides, "resetsAt");
  const { resetsAt, ...rest } = overrides;
  return {
    id: "session",
    kind: "session",
    label: "5h session",
    usedPercent: 20,
    ...rest,
    ...(hasResetsAt
      ? resetsAt !== undefined
        ? { resetsAt }
        : {}
      : { resetsAt: isoOffset(60 * MINUTE_MS) }),
  };
}

function makeUsageLimits(
  overrides: Partial<ServerProviderUsageLimits> = {},
): ServerProviderUsageLimits {
  return {
    checkedAt: isoOffset(-2 * MINUTE_MS),
    windows: [makeWindow()],
    ...overrides,
  };
}

interface MakeProviderOptions {
  instanceId?: string;
  driver?: string;
  enabled?: boolean;
  installed?: boolean;
  status?: ServerProvider["status"];
  auth?: Partial<Omit<ServerProvider["auth"], "type">> & {
    type?: string | undefined;
  };
  models?: ServerProvider["models"];
  modelsRetained?: boolean;
  usageLimits?: ServerProviderUsageLimits | undefined;
}

function makeProvider(id: KnownId, options: MakeProviderOptions = {}): ServerProvider {
  const defaultWindowLabel = id === "antigravity" ? "Gemini 4 Neon" : "5h session";
  const hasUsageLimitsOverride = Object.hasOwn(options, "usageLimits");
  const authOverrides = options.auth ?? {};
  const hasAuthType = Object.hasOwn(authOverrides, "type");
  const { type: authType, ...authRest } = authOverrides;

  return {
    instanceId: (options.instanceId ?? id) as ServerProvider["instanceId"],
    driver: (options.driver ?? id) as ServerProvider["driver"],
    enabled: options.enabled ?? true,
    installed: options.installed ?? true,
    version: "1.0.0",
    status: options.status ?? "ready",
    auth: {
      status: "authenticated",
      ...(hasAuthType
        ? authType !== undefined
          ? { type: authType }
          : {}
        : { type: DEFAULT_AUTH_TYPE[id] }),
      ...authRest,
    },
    checkedAt: isoOffset(-MINUTE_MS),
    models: options.models ?? [
      {
        slug: DEFAULT_MODEL[id],
        name: DEFAULT_MODEL[id],
        isCustom: false,
        capabilities: null,
      },
    ],
    ...(options.modelsRetained !== undefined ? { modelsRetained: options.modelsRetained } : {}),
    slashCommands: [],
    skills: [],
    ...(hasUsageLimitsOverride
      ? options.usageLimits !== undefined
        ? { usageLimits: options.usageLimits }
        : {}
      : {
          usageLimits: makeUsageLimits({
            windows: [makeWindow({ label: defaultWindowLabel })],
          }),
        }),
  };
}

describe("subscriptionReady", () => {
  it("accepts subscription-authenticated providers with case-insensitive plan types", () => {
    expect(
      subscriptionReady(
        makeProvider("antigravity", { auth: { type: "OAuth-Personal" } }),
        "antigravity",
      ),
    ).toBe(true);
    expect(subscriptionReady(makeProvider("codex", { auth: { type: "ChatGPT" } }), "codex")).toBe(
      true,
    );
    expect(
      subscriptionReady(makeProvider("claudeAgent", { auth: { type: "Pro" } }), "claudeAgent"),
    ).toBe(true);
    expect(
      subscriptionReady(makeProvider("claudeAgent", { auth: { type: "MAX" } }), "claudeAgent"),
    ).toBe(true);
  });

  it("rejects non-subscription auth types, missing auth type, and unauthenticated providers", () => {
    expect(
      subscriptionReady(makeProvider("antigravity", { auth: { type: "api-key" } }), "antigravity"),
    ).toBe(false);
    expect(subscriptionReady(makeProvider("codex", { auth: { type: "apiKey" } }), "codex")).toBe(
      false,
    );
    expect(
      subscriptionReady(makeProvider("claudeAgent", { auth: { type: "api" } }), "claudeAgent"),
    ).toBe(false);
    expect(
      subscriptionReady(
        makeProvider("claudeAgent", { auth: { type: "enterprise" } }),
        "claudeAgent",
      ),
    ).toBe(false);
    expect(
      subscriptionReady(makeProvider("claudeAgent", { auth: { type: undefined } }), "claudeAgent"),
    ).toBe(false);
    expect(
      subscriptionReady(
        makeProvider("claudeAgent", { auth: { status: "unauthenticated" } }),
        "claudeAgent",
      ),
    ).toBe(false);
  });

  it("rejects custom endpoints, retained models, custom-only models, and unhealthy provider states", () => {
    expect(
      subscriptionReady(
        makeProvider("claudeAgent", {
          auth: { endpoint: "https://proxy.example.com" },
        }),
        "claudeAgent",
      ),
    ).toBe(false);
    expect(
      subscriptionReady(makeProvider("claudeAgent", { modelsRetained: true }), "claudeAgent"),
    ).toBe(false);
    expect(
      subscriptionReady(
        makeProvider("antigravity", {
          models: [
            {
              slug: DEFAULT_MODEL.antigravity,
              name: "Custom Neon",
              isCustom: true,
              capabilities: null,
            },
          ],
        }),
        "antigravity",
      ),
    ).toBe(false);
    expect(subscriptionReady(makeProvider("codex", { models: [] }), "codex")).toBe(false);
    expect(subscriptionReady(makeProvider("codex", { enabled: false }), "codex")).toBe(false);
    expect(subscriptionReady(makeProvider("codex", { installed: false }), "codex")).toBe(false);
    expect(subscriptionReady(makeProvider("codex", { status: "warning" }), "codex")).toBe(false);
    expect(
      subscriptionReady(makeProvider("claudeAgent", { instanceId: "claude-work" }), "claudeAgent"),
    ).toBe(false);
    expect(subscriptionReady(makeProvider("claudeAgent", { driver: "codex" }), "claudeAgent")).toBe(
      false,
    );
  });
});

describe("remaining", () => {
  it("filters by modelIds, providerIds, and Antigravity Gemini label, taking the tightest window", () => {
    const claude = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            id: "sonnet-only",
            label: "Sonnet weekly",
            modelIds: ["claude-sonnet-4-6"],
            usedPercent: 98,
          }),
          makeWindow({
            id: "other-provider",
            label: "Other instance",
            providerIds: ["claude-alt"],
            usedPercent: 95,
          }),
          makeWindow({
            id: "shared-session",
            label: "Session",
            modelIds: [],
            providerIds: [],
            usedPercent: 32,
          }),
          makeWindow({
            id: "opus-weekly",
            label: "Opus weekly",
            modelIds: ["claude-opus-5-5"],
            providerIds: ["claudeAgent"],
            usedPercent: 45.4,
          }),
        ],
      }),
    });

    // Math.floor(100 - 45.4) === 54
    expect(remaining(claude, "claude-opus-5-5", NOW)).toBe(54);

    const antigravity = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            id: "claude-bucket",
            label: "Claude quota",
            usedPercent: 99,
          }),
          makeWindow({
            id: "gemini-bucket",
            label: "Gemini 4 Neon",
            modelIds: ["gemini-4-neon"],
            usedPercent: 28,
          }),
        ],
      }),
    });

    expect(remaining(antigravity, "gemini-4-neon", NOW)).toBe(72);

    const antigravityNoGeminiWindow = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            id: "claude-only",
            label: "Claude 5h",
            usedPercent: 10,
          }),
        ],
      }),
    });

    expect(remaining(antigravityNoGeminiWindow, "gemini-4-neon", NOW)).toBeNull();
  });

  it("rejects stale, future, unparseable, and expired window data while accepting the 15-minute boundary", () => {
    const atBoundary = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        checkedAt: isoOffset(-15 * MINUTE_MS),
        windows: [makeWindow({ usedPercent: 30, resetsAt: isoOffset(1) })],
      }),
    });
    expect(remaining(atBoundary, "gpt-6.3-astra", NOW)).toBe(70);

    const stale = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        checkedAt: isoOffset(-15 * MINUTE_MS - 1),
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });
    expect(remaining(stale, "gpt-6.3-astra", NOW)).toBeNull();

    const futureCheckedAt = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        checkedAt: isoOffset(1_000),
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });
    expect(remaining(futureCheckedAt, "gpt-6.3-astra", NOW)).toBeNull();

    const invalidCheckedAt = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        checkedAt: "not-a-timestamp",
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });
    expect(remaining(invalidCheckedAt, "gpt-6.3-astra", NOW)).toBeNull();

    const expiredReset = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 10, resetsAt: isoOffset(0) })],
      }),
    });
    expect(remaining(expiredReset, "gpt-6.3-astra", NOW)).toBeNull();

    // Expired window for a different model does not invalidate the requested model.
    const expiredUnrelatedModel = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            id: "other-model",
            modelIds: ["claude-sonnet-4-6"],
            usedPercent: 90,
            resetsAt: isoOffset(-MINUTE_MS),
          }),
          makeWindow({
            id: "opus",
            modelIds: ["claude-opus-5-5"],
            usedPercent: 25,
            resetsAt: undefined,
          }),
        ],
      }),
    });
    expect(remaining(expiredUnrelatedModel, "claude-opus-5-5", NOW)).toBe(75);
  });

  it("returns null when usageLimits are missing, unavailable, require access, or have zeroSpendCap", () => {
    expect(
      remaining(makeProvider("claudeAgent", { usageLimits: undefined }), "claude-opus-5-5", NOW),
    ).toBeNull();
    expect(
      remaining(
        makeProvider("claudeAgent", {
          usageLimits: makeUsageLimits({
            unavailable: { reason: "probeFailed" },
          }),
        }),
        "claude-opus-5-5",
        NOW,
      ),
    ).toBeNull();
    expect(
      remaining(
        makeProvider("claudeAgent", {
          usageLimits: makeUsageLimits({ needsUsageAccess: true }),
        }),
        "claude-opus-5-5",
        NOW,
      ),
    ).toBeNull();
    expect(
      remaining(
        makeProvider("claudeAgent", {
          usageLimits: makeUsageLimits({ zeroSpendCap: true }),
        }),
        "claude-opus-5-5",
        NOW,
      ),
    ).toBeNull();
  });
});

describe("chooseHelper", () => {
  it("prefers Neon for design, research, and test roles and Opus for implementation and review", () => {
    const providers = [
      makeProvider("antigravity", {
        usageLimits: makeUsageLimits({
          windows: [makeWindow({ label: "Gemini 4 Neon", usedPercent: 25 })],
        }),
      }),
      makeProvider("claudeAgent", {
        usageLimits: makeUsageLimits({
          windows: [makeWindow({ label: "Session", usedPercent: 30 })],
        }),
      }),
    ];

    for (const role of ["design", "research", "test"]) {
      expect(chooseHelper(providers, role, NOW, 0.5)).toEqual({
        target: {
          providerInstanceId: "antigravity",
          model: "gemini-4-neon",
        },
        reason: `Neon for ${role} (75% left)`,
      });
    }

    for (const role of ["implementation", "review"]) {
      expect(chooseHelper(providers, role, NOW, 0.5)).toEqual({
        target: {
          providerInstanceId: "claudeAgent",
          model: "claude-opus-5-5",
        },
        reason: `Opus for ${role} (70% left)`,
      });
    }
  });

  it("paces each subscription against its own week without relaxing session limits", () => {
    const helper = (
      id: "antigravity" | "claudeAgent",
      usedPercent: number,
      minutesLeft = 5040,
      session = 0,
    ) =>
      makeProvider(id, {
        usageLimits: makeUsageLimits({
          windows: [
            makeWindow({
              id: "weekly",
              kind: "weekly",
              label: "Gemini weekly",
              windowDurationMins: 10080,
              resetsAt: isoOffset(minutesLeft * MINUTE_MS),
              usedPercent,
            }),
            makeWindow({ label: "Gemini session", usedPercent: session }),
          ],
        }),
      });
    const neon = helper("antigravity", 74);
    const opus = helper("claudeAgent", 55);
    expect(chooseHelper([neon, opus], "research", NOW, 0).target?.providerInstanceId).toBe(
      "claudeAgent",
    );
    expect(chooseHelper([neon, helper("claudeAgent", 61)], "research", NOW, 0).target).toBeNull();
    expect(
      chooseHelper([helper("antigravity", 50), helper("claudeAgent", 40)], "research", NOW, 0.5)
        .target?.providerInstanceId,
    ).toBe("claudeAgent");
    expect(chooseHelper([neon], "research", NOW, 0.5).reason).toContain(
      "24 points ahead of weekly pace",
    );
    const slowed = helper("antigravity", 60);
    expect(chooseHelper([slowed], "research", NOW, 0.249).target).toBeTruthy();
    expect(chooseHelper([slowed], "research", NOW, 0.25).target).toBeNull();
    expect(chooseHelper([helper("antigravity", 99, 60)], "research", NOW, 0.5).target).toBeTruthy();
    expect(
      chooseHelper([helper("antigravity", 99, 60, 80)], "research", NOW, 0.5).target,
    ).toBeNull();
    expect(chooseHelper([helper("antigravity", 100, 60)], "research", NOW, 0.5).target).toBeNull();
  });

  it("ignores unrelated Claude limits and preserves the reserve without a weekly clock", () => {
    const opus = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            id: "seven_day_fable",
            kind: "weekly",
            usedPercent: 100,
            resetsAt: isoOffset(-1),
          }),
          makeWindow({ id: "seven_day", kind: "weekly", usedPercent: 20, resetsAt: undefined }),
        ],
      }),
    });
    expect(chooseHelper([opus], "review", NOW, 0.5).target?.providerInstanceId).toBe("claudeAgent");
    const neon = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [
          makeWindow({
            label: "Gemini weekly",
            kind: "weekly",
            usedPercent: 90,
            resetsAt: undefined,
            windowDurationMins: 10080,
          }),
        ],
      }),
    });
    expect(chooseHelper([neon], "research", NOW, 0.5).target).toBeNull();
  });

  it("falls back when the preferred helper is at or below the 20% reserve threshold and accepts 21%", () => {
    const neonAtReserve = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ label: "Gemini 4 Neon", usedPercent: 80 })],
      }),
    });
    const opusHealthy = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ label: "Session", usedPercent: 35 })],
      }),
    });

    expect(chooseHelper([neonAtReserve, opusHealthy], "test", NOW, 0.5)).toEqual({
      target: {
        providerInstanceId: "claudeAgent",
        model: "claude-opus-5-5",
      },
      reason: "Neon reserve 20%, Opus for test (65% left)",
    });

    const neonAboveReserve = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ label: "Gemini 4 Neon", usedPercent: 79 })],
      }),
    });

    expect(chooseHelper([neonAboveReserve, opusHealthy], "test", NOW, 0.5)).toEqual({
      target: {
        providerInstanceId: "antigravity",
        model: "gemini-4-neon",
      },
      reason: "Neon for test (21% left)",
    });
  });

  it("falls back when the preferred helper has stale usage or non-subscription auth", () => {
    const opusStale = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        checkedAt: isoOffset(-20 * MINUTE_MS),
        windows: [makeWindow({ usedPercent: 5 })],
      }),
    });
    const neonHealthy = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ label: "Gemini 4 Neon", usedPercent: 40 })],
      }),
    });

    expect(chooseHelper([opusStale, neonHealthy], "implementation", NOW, 0.5)).toEqual({
      target: {
        providerInstanceId: "antigravity",
        model: "gemini-4-neon",
      },
      reason: "Opus usage unknown, Neon for implementation (60% left)",
    });

    const neonApiKey = makeProvider("antigravity", {
      auth: { type: "api-key" },
    });
    const opusHealthy = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 15 })],
      }),
    });

    expect(chooseHelper([neonApiKey, opusHealthy], "research", NOW, 0.5)).toEqual({
      target: {
        providerInstanceId: "claudeAgent",
        model: "claude-opus-5-5",
      },
      reason: "Neon unavailable, Opus for research (85% left)",
    });
  });

  it("declines with combined reasons when neither helper qualifies and never routes to codex", () => {
    const codexFull = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 0 })],
      }),
    });
    const opusLow = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 85 })],
      }),
    });

    expect(chooseHelper([codexFull, opusLow], "review", NOW, 0.5)).toEqual({
      target: null,
      reason: "Opus reserve 15%, Neon unavailable",
    });

    expect(chooseHelper([codexFull], "design", NOW, 0.5)).toEqual({
      target: null,
      reason: "Neon unavailable, Opus unavailable",
    });
  });
});

describe("backlogReady", () => {
  it("requires at least 50% remaining quota and enforces the exact boundary", () => {
    const codexAt50 = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 50 })],
      }),
    });
    const codexAt49 = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 50.1 })],
      }),
    });
    const neonAt60 = makeProvider("antigravity", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ label: "Gemini 4 Neon", usedPercent: 40 })],
      }),
    });
    const opusAt55 = makeProvider("claudeAgent", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 45 })],
      }),
    });

    expect(backlogReady([codexAt50], "codex", "gpt-6.3-astra", NOW)).toBe(true);
    expect(backlogReady([codexAt49], "codex", "gpt-6.3-astra", NOW)).toBe(false);
    expect(backlogReady([neonAt60], "antigravity", "gemini-4-neon", NOW)).toBe(true);
    expect(backlogReady([opusAt55], "claudeAgent", "claude-opus-5-5", NOW)).toBe(true);
  });

  it("returns false for stale usage, non-subscription auth, wrong model, or unknown instances", () => {
    const codexHealthy = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });
    const codexStale = makeProvider("codex", {
      usageLimits: makeUsageLimits({
        checkedAt: isoOffset(-30 * MINUTE_MS),
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });
    const codexApiKey = makeProvider("codex", {
      auth: { type: "api-key" },
      usageLimits: makeUsageLimits({
        windows: [makeWindow({ usedPercent: 10 })],
      }),
    });

    expect(backlogReady([codexStale], "codex", "gpt-6.3-astra", NOW)).toBe(false);
    expect(backlogReady([codexApiKey], "codex", "gpt-6.3-astra", NOW)).toBe(false);
    expect(backlogReady([codexHealthy], "codex", "claude-opus-5-5", NOW)).toBe(false);
    expect(backlogReady([codexHealthy], "openrouter", "gpt-6.3-astra", NOW)).toBe(false);
    expect(backlogReady([codexHealthy], "toString", "gpt-6.3-astra", NOW)).toBe(false);
  });
});
