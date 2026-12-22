import { elapsedShare } from "@t3tools/shared/usageLimits";
import { windowLimitsModel } from "./provider/claudeUsageLimits.ts";
import type { ServerProvider } from "@t3tools/contracts";
export const routingInstructions = `Astra automatic routing is enabled by the owner. On top-level tasks only, immediately delegate independent work that saves time or adds a useful second perspective. Keep trivial work local. Respect explicit model pins, project restrictions, privacy and requests to work alone. Use delegate_task with target.model="auto", a concise title and role. Use role design or research for visual or document work, implementation for edits, review for critique, test for verification. Use research only for read-only work. Research helpers share the parent folder. Use implementation for any edits. All other automatic helpers get separate checkouts. Pass only necessary context. Explain the chosen helper and reason briefly as it runs, without pausing. Follow the normal delegation lifecycle. If the router declines, continue yourself and explain why. Never substitute an API or enable overages. Review helper diffs, integrate only accepted changes, test together, and deliver one answer. Never recursively delegate from a child.`;

export function helperWorkspace(
  automatic: boolean,
  role: string | undefined,
  isolation: "shared" | "worktree" | undefined,
  task: string,
) {
  // Older callers request a worktree for every role, including read-only research.
  if (automatic && role === "research") {
    return {
      isolated: false,
      task: `Read-only research in the parent's folder. Do not modify files or change workspace state. Return findings in your reply.\n\n${task}`,
    };
  }
  return { isolated: automatic || isolation === "worktree", task };
}

const models = {
  claudeAgent: "claude-opus-5-5",
  antigravity: "gemini-4-neon",
  codex: "gpt-6.3-astra",
} as const;
type Id = keyof typeof models;
export function subscriptionReady(p: ServerProvider, id: Id) {
  if (
    p.instanceId !== id ||
    p.driver !== id ||
    !p.enabled ||
    !p.installed ||
    p.status !== "ready" ||
    p.auth.status !== "authenticated" ||
    p.auth.endpoint ||
    p.modelsRetained ||
    !p.models.some((m) => m.slug === models[id] && !m.isCustom)
  )
    return false;
  const type = p.auth.type?.toLowerCase();
  return id === "antigravity"
    ? type === "oauth-personal"
    : id === "codex"
      ? type === "chatgpt"
      : type === "pro" || type === "max";
}

function usageWindows(p: ServerProvider, model: string, now: number, automatic = false) {
  const limits = p.usageLimits;
  if (!limits || limits.unavailable || limits.needsUsageAccess || limits.zeroSpendCap) return null;
  const age = now - Date.parse(limits.checkedAt);
  if (!Number.isFinite(age) || age < 0 || age > 15 * 60_000) return null;
  const windows = limits.windows.filter(
    (w) =>
      (!automatic || p.instanceId !== "claudeAgent" || windowLimitsModel(w, model)) &&
      (!w.modelIds?.length || w.modelIds.includes(model)) &&
      (!w.providerIds?.length || w.providerIds.includes(p.instanceId)) &&
      (p.instanceId !== "antigravity" || /gemini/i.test(w.label)),
  );
  if (
    !windows.length ||
    windows.some((w) => w.resetsAt !== undefined && !(Date.parse(w.resetsAt) > now))
  )
    return null;
  return windows;
}

export function remaining(p: ServerProvider, model: string, now: number) {
  const windows = usageWindows(p, model, now);
  return windows ? Math.floor(100 - Math.max(...windows.map((w) => w.usedPercent))) : null;
}

export function chooseHelper(
  providers: readonly ServerProvider[],
  role: string,
  now: number,
  sample: number,
) {
  const preferNeon = role === "design" || role === "research" || role === "test";
  const order = preferNeon
    ? (["antigravity", "claudeAgent"] as const)
    : (["claudeAgent", "antigravity"] as const);
  const reasons: string[] = [];
  const candidates = order.flatMap((id) => {
    const provider = providers.find((p) => subscriptionReady(p, id));
    const name = id === "antigravity" ? "Neon" : "Opus";
    if (!provider) {
      reasons.push(name + " unavailable");
      return [];
    }
    const model = models[id];
    const windows = usageWindows(provider, model, now, true);
    if (!windows?.length) {
      reasons.push(name + " usage unknown");
      return [];
    }
    let gap = -Infinity;
    let left = 100;
    for (const w of windows) {
      const available = Math.floor(100 - w.usedPercent);
      left = Math.min(left, available);
      const elapsed = w.kind === "weekly" ? elapsedShare(w, now) : null;
      if (available <= (elapsed === null ? 20 : 0)) {
        reasons.push(name + " reserve " + available + "%");
        return [];
      }
      if (elapsed !== null) {
        gap = Math.max(gap, w.usedPercent - elapsed * 100);
      }
    }
    if (gap > 10 || (gap > 5 && sample >= 0.25)) {
      reasons.push(name + " " + Math.ceil(gap) + " points ahead of weekly pace");
      return [];
    }
    const priority = Number.isFinite(gap) && gap < -5 ? 1 : 0;
    return [
      {
        target: { providerInstanceId: provider.instanceId, model },
        priority,
        reason: [...reasons, name + " for " + role + " (" + left + "% left)"].join(", "),
      },
    ];
  });
  const chosen = candidates.sort((a, b) => b.priority - a.priority)[0];
  if (!chosen) return { target: null, reason: reasons.join(", ") };
  return { target: chosen.target, reason: chosen.reason };
}

export function backlogReady(
  providers: readonly ServerProvider[],
  instance: string,
  model: string,
  now: number,
) {
  const provider = providers.find(
    (p) =>
      p.instanceId === instance &&
      Object.hasOwn(models, instance) &&
      models[instance as Id] === model &&
      subscriptionReady(p, instance as Id),
  );
  return provider !== undefined && (remaining(provider, model, now) ?? 0) >= 50;
}
