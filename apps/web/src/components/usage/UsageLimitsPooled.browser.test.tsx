import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import {
  deriveProviderInstanceEntries,
  resolveProviderInstanceInitials,
} from "~/providerInstances";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

const now = Date.parse("2026-01-01T00:00:00.000Z");

it.each([
  { showUsed: false, percent: 62.5, reading: "62.5% left", empty: "100% left" },
  { showUsed: true, percent: 37.5, reading: "37.5% used", empty: "0% used" },
])(
  "renders HTTP quota meters with showUsed=$showUsed",
  async ({ showUsed, percent, reading, empty }) => {
    using stack = new DisposableStack();
    const previous = getClientSettings();
    stack.defer(() => __setClientSettingsForTests(previous));
    __setClientSettingsForTests({ ...previous, usageLimitsShowUsed: showUsed });
    const source = {
      id: UsageLimitSourceId.make("gateway"),
      kind: "http",
      label: "Gateway",
      checkedAt: new Date(now).toISOString(),
      accounts: [],
      quotaAccounts: [
        {
          id: "plan",
          label: "Subscription",
          windows: [
            {
              id: "week",
              kind: "weekly",
              label: "3 of 8 units used",
              usedPercent: 37.5,
              resetsAt: "2026-01-01T02:00:00.000Z",
            },
            { id: "images", kind: "other", label: "Daily images", usedPercent: 0 },
            { id: "tiny", kind: "other", label: "Large allowance", usedPercent: 0.041 },
          ],
        },
        { id: "pending", label: "Reading unavailable", windows: [] },
      ],
    } as const;
    await using screen = await render(
      <RegistryContext.Provider value={appAtomRegistry}>
        <UsageLimitsPooled
          now={now}
          presentations={
            new Map([
              [
                EnvironmentId.make("primary"),
                {
                  entry: { target: { label: "Local" } },
                  serverConfig: { providers: [], usageLimitSources: [source] },
                },
              ],
            ])
          }
        />
      </RegistryContext.Provider>,
    );

    const weekly = screen.getByRole("meter", { name: "Subscription, 3 of 8 units used" });
    await expect.element(weekly).toHaveAttribute("aria-valuenow", String(percent));
    await expect.element(weekly).toHaveAttribute("aria-valuetext", `${reading} · resets in 2h 0m`);
    const fill = weekly.element().querySelector<HTMLElement>("[aria-hidden]");
    expect(fill?.style.width).toBe(`${percent}%`);
    const images = screen.getByRole("meter", { name: "Subscription, Daily images" });
    await expect.element(images).toHaveAttribute("aria-valuetext", empty);
    if (showUsed) {
      const tiny = screen.getByRole("meter", { name: "Subscription, Large allowance" });
      await expect.element(tiny).toHaveAttribute("aria-valuetext", "0.04% used");
      expect(
        tiny.element().firstElementChild?.getBoundingClientRect().width,
      ).toBeGreaterThanOrEqual(1);
      expect(images.element().firstElementChild?.getBoundingClientRect().width).toBe(0);
    }
    await expect.element(screen.getByText("Reading unavailable")).toBeVisible();
    expect(screen.getByRole("meter").elements()).toHaveLength(3);
  },
);

function claude(instanceId: string, usedPercent: number, resetsAt: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName: "Claude",
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", email: `${instanceId}@example.com` },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt: "2026-01-01T00:00:00.000Z",
      windows: [
        {
          id: "seven_day",
          kind: "weekly",
          label: "Weekly",
          usedPercent,
          resetsAt,
          windowDurationMins: 7 * 24 * 60,
        },
      ],
    },
  };
}

it.each([
  ["default account resets first", "2026-01-03T00:00:00.000Z", "2026-01-07T00:00:00.000Z"],
  ["second account resets first", "2026-01-07T00:00:00.000Z", "2026-01-03T00:00:00.000Z"],
])("popover badges match the model picker when the %s", async (_, defaultReset, secondReset) => {
  const providers = [
    claude("claudeAgent", 88, defaultReset),
    claude("claudeAgent_2", 0, secondReset),
  ];
  const entries = deriveProviderInstanceEntries(providers);
  const [defaultBadge, secondBadge] = entries.map((entry) =>
    resolveProviderInstanceInitials(entry, entries),
  );
  expect(defaultBadge).not.toBe(secondBadge);

  await using screen = await render(
    <RegistryContext.Provider value={appAtomRegistry}>
      <UsageLimitsPooled
        now={now}
        presentations={
          new Map([
            [
              EnvironmentId.make("primary"),
              { entry: { target: { label: "Local" } }, serverConfig: { providers } },
            ],
          ])
        }
      />
    </RegistryContext.Provider>,
  );

  const popoverBadge = async (segment: RegExp, left: string) => {
    await screen.getByRole("button", { name: segment }).first().hover();
    // The outgoing segment's panel stays mounted while the shared popover moves.
    const panel = () => page.getByRole("dialog").query()?.querySelector("[data-current]");
    await expect.poll(() => panel()?.textContent).toContain(left);
    return panel()?.querySelector("[aria-hidden]:not(svg)")?.textContent;
  };
  expect({
    default: await popoverBadge(/12% left/, "12%"),
    second: await popoverBadge(/100% left/, "100%"),
  }).toEqual({ default: defaultBadge, second: secondBadge });
});
