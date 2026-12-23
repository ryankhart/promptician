import type { LimitAccount } from "@t3tools/shared/usageLimits";

// Filter before pooling so a Pro account cannot supply a session bar for a Plus account.
export function dashboardAccounts(accounts: readonly LimitAccount[]): readonly LimitAccount[] {
  return accounts.map((account) => {
    if (
      account.driver !== "codex" ||
      !/^(?:ChatGPT )?Pro(?:[ _-]+\$?\d+)?(?: Subscription)?$/i.test(account.plan?.trim() ?? "")
    ) {
      return account;
    }
    return {
      ...account,
      limits: {
        ...account.limits,
        windows: account.limits.windows.filter((window) => window.kind !== "session"),
      },
    };
  });
}
