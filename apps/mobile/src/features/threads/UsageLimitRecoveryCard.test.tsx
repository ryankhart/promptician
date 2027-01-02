import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import { MOBILE_THEME_IDS } from "@t3tools/shared/themePalettes";
import {
  CHATGPT_USAGE_LIMIT_CODE,
  CHATGPT_WORKSPACE_USAGE_LIMIT_CODE,
} from "@t3tools/shared/usageLimits";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vite-plus/test";

type ButtonProps = { label: string; disabled?: boolean; onPress: () => void };

vi.mock("react-native", () => ({
  Linking: { openURL: vi.fn() },
  Pressable: ({ children, disabled, onPress }: ButtonProps & { children: ReactNode }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
  View: ({ children, className }: { children: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));
vi.mock("../../lib/copyTextWithHaptic", () => ({ tryCopyTextWithHaptic: vi.fn() }));
vi.mock("../../components/ProviderIcon", () => ({ ProviderIcon: () => null }));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children, className }: { children: ReactNode; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));
vi.mock("../../components/ui/Button", () => ({
  Button: ({ label, disabled, onPress }: ButtonProps) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("../../state/threads", () => ({ threadEnvironment: { updateMetadata: {} } }));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));

import {
  getMobileThemeVariables,
  themeColorContrastRatio,
  type MobileThemeVariables,
} from "../../lib/mobileTheme";
import { UsageLimitRecoveryCard } from "./UsageLimitRecoveryCard";

const DAY_MS = 24 * 60 * 60 * 1000;

function failedThread(
  resetAt: string | null,
  lastErrorCode?: string,
  lastErrorClass = "usage_limit",
): EnvironmentThreadShell {
  return {
    id: "thread-1",
    updatedAt: new Date(0).toISOString(),
    snoozedUntil: null,
    latestRun: { runId: "run-1", completedAt: new Date(0).toISOString() },
    limitRecovery: null,
    runtime: { status: "failed", lastErrorClass, lastErrorCode, usageLimitResetAt: resetAt },
  } as unknown as EnvironmentThreadShell;
}

function themedColor(element: Element, prefix: "bg" | "text", variables: MobileThemeVariables) {
  const color = [...element.classList]
    .filter((name) => name.startsWith(`${prefix}-`))
    .map((name) => variables[`--color-${name.slice(prefix.length + 1)}` as keyof typeof variables])
    .find((value) => value !== undefined);
  if (color === undefined) throw new Error(`No ${prefix} color in "${element.className}".`);
  return color;
}

describe("UsageLimitRecoveryCard", () => {
  it("shows an older weekly failure's matching quota date without enabling recovery", () => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers({ now: 0 });
    const container = document.createElement("div");
    const root = createRoot(container);
    using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
    const instanceId = ProviderInstanceId.make("opencodeV2");
    const base = failedThread(null, "provider.quota");
    const thread = {
      ...base,
      modelSelection: { instanceId, model: "gateway/vendor/model" },
      runtime: {
        ...base.runtime!,
        providerInstanceId: instanceId,
        lastError: "Weekly included input token limit exceeded.",
      },
    };
    const render = (integration: string, days: number[], resetAt: string | null = null) => {
      const windows = days.map((day) => ({
        id: String(day),
        kind: "weekly" as const,
        label: "Input",
        usedPercent: 93,
        resetsAt: new Date(day * DAY_MS).toISOString(),
      }));
      const source = {
        id: UsageLimitSourceId.make(integration),
        label: "Quota",
        kind: "http" as const,
        accounts: [],
        checkedAt: new Date(0).toISOString(),
        quotaAccounts: [
          {
            id: "pro",
            label: "Plan",
            windows: [
              {
                id: "images",
                kind: "other" as const,
                label: "Images",
                usedPercent: 0,
                resetsAt: new Date(DAY_MS).toISOString(),
              },
              ...windows,
            ],
          },
        ],
      };
      act(() =>
        root.render(
          <UsageLimitRecoveryCard
            thread={{ ...thread, runtime: { ...thread.runtime, usageLimitResetAt: resetAt } }}
            environmentId={"env-1" as EnvironmentId}
            usageLimitSources={[source]}
          />,
        ),
      );
    };
    const date = (day: number) =>
      new Date(day * DAY_MS).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    render("gateway", [4]);
    expect(container.textContent).toContain(`Resets ${date(4)}`);
    expect(container.querySelector("button")).toBeNull();
    render("another", [4]);
    expect(container.textContent).toContain("did not report a reset time");
    render("gateway", [4, 5]);
    expect(container.textContent).toContain("did not report a reset time");
    render("gateway", [11]);
    expect(container.textContent).toContain("did not report a reset time");
    render("gateway", [4], new Date(2 * DAY_MS).toISOString());
    expect(container.textContent).toContain(`Resets ${date(2)}`);
    expect(container.textContent).toContain("Resume at reset");
  });

  it.each(MOBILE_THEME_IDS)("keeps its actions readable on the card in %s", (themeId) => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers({ now: 0 });
    const container = document.createElement("div");
    const root = createRoot(container);
    using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
    act(() =>
      root.render(
        <UsageLimitRecoveryCard
          thread={failedThread(new Date(DAY_MS).toISOString())}
          environmentId={"env-1" as EnvironmentId}
        />,
      ),
    );
    const labels = [...container.querySelectorAll("button > span")];
    expect(labels.map((label) => label.textContent)).toEqual([
      "Resume at reset",
      "Snooze until reset",
    ]);
    for (const appearance of ["light", "dark"] as const) {
      const variables = getMobileThemeVariables(themeId, appearance);
      const card = themedColor(container.firstElementChild!, "bg", variables);
      for (const label of labels) {
        expect(
          themeColorContrastRatio(themedColor(label, "text", variables), card),
          `${appearance}: ${label.textContent}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  // Older servers report ChatGPT sharing limits as provider errors and may store a reset.
  it.each([
    [CHATGPT_USAGE_LIMIT_CODE, "usage_limit", null, ["Manage usage"]],
    [CHATGPT_WORKSPACE_USAGE_LIMIT_CODE, "usage_limit", null, ["Copy request for admin"]],
    [
      CHATGPT_USAGE_LIMIT_CODE,
      "usage_limit",
      new Date(DAY_MS).toISOString(),
      ["Manage usage", "Resume at reset", "Snooze until reset"],
    ],
  ])("shows one ChatGPT notice for %s (%s, reset %s)", (code, errorClass, resetAt, actions) => {
    using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
    vi.useFakeTimers({ now: 0 });
    const container = document.createElement("div");
    const root = createRoot(container);
    using _root = { [Symbol.dispose]: () => act(() => root.unmount()) };
    act(() =>
      root.render(
        <UsageLimitRecoveryCard
          thread={failedThread(resetAt, code, errorClass)}
          environmentId={"env-1" as EnvironmentId}
        />,
      ),
    );
    expect(container.textContent).toContain("ChatGPT usage limit reached");
    expect(container.textContent).not.toContain("did not report a reset time");
    expect([...container.querySelectorAll("button")].map((button) => button.textContent)).toEqual(
      actions,
    );
  });
});
