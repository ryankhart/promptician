/**
 * Custom build: the sidebar's Needs you button. Its count and list cover every thread waiting on
 * the user across all projects, whatever the sidebar's project filter, most urgent first.
 */
import {
  listThreadsNeedingYou,
  resolveNeedsYouKind,
  type NeedsYouKind,
  type ThreadNeedingYou,
} from "@t3tools/client-runtime/state/thread-needs-you";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InboxIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";

import { msg, useGT, useMessages } from "gt-react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { useUiStateStore } from "~/uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

const KIND_LOOK: Record<
  NeedsYouKind,
  { readonly label: string; readonly icon: LucideIcon; readonly className: string }
> = {
  approval: {
    label: msg("Approval"),
    icon: ShieldQuestionIcon,
    className: "text-warning-foreground",
  },
  input: {
    label: msg("Question"),
    icon: MessageCircleQuestionIcon,
    className: "text-indigo-600 dark:text-indigo-300",
  },
  request: { label: msg("Guest request"), icon: UserRoundIcon, className: "text-guest-foreground" },
  limited: {
    label: msg("Usage limit"),
    icon: CircleAlertIcon,
    className: "text-warning-foreground",
  },
  failed: { label: msg("Failed"), icon: CircleAlertIcon, className: "text-error-foreground" },
  done: { label: msg("Done"), icon: CircleCheckIcon, className: "text-success-foreground" },
};

const GROUPS: ReadonlyArray<{ readonly label: string; readonly kinds: readonly NeedsYouKind[] }> = [
  { label: msg("Asks you"), kinds: ["approval", "input", "request"] },
  { label: msg("Failed"), kinds: ["limited", "failed"] },
  { label: msg("Finished, not opened"), kinds: ["done"] },
];

function threadKey(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/** The threads waiting on the user, with the sidebar's own row status and seen state. */
export function useThreadsNeedingYou(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly openThreadKey: string | null;
}): ThreadNeedingYou<EnvironmentThreadShell>[] {
  // Re-reads each minute, so a snooze that ends or a time label stays current.
  const now = `${useNowMinute()}:00.000Z`;
  // Older servers keep no visit time, so the sidebar's local one stands in, as on its rows.
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  return listThreadsNeedingYou({
    threads: input.threads,
    now,
    isExcluded: (thread) => threadKey(thread) === input.openThreadKey,
    kindOf: (thread) => {
      const lastVisitedAt = resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localLastVisitedAtById[threadKey(thread)],
      );
      return resolveNeedsYouKind({ ...thread, lastVisitedAt });
    },
  });
}

export function SidebarNeedsYouButton(props: {
  readonly entries: ReadonlyArray<ThreadNeedingYou<EnvironmentThreadShell>>;
  readonly projectName: (thread: EnvironmentThreadShell) => string | null;
  readonly onOpenThread: (ref: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { entries } = props;
  const count = entries.length;
  const nowMs = Date.parse(`${useNowMinute()}:00.000Z`);
  const label = count === 0 ? gt`Needs you: nothing waiting` : gt`Needs you: ${{ count }} waiting`;
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarHeaderIconButton
            label={label}
            data-testid="sidebar-needs-you"
            className="overflow-visible"
          />
        }
      >
        <InboxIcon />
        {count > 0 ? (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-3xs leading-none font-semibold text-primary-foreground tabular-nums"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </MenuTrigger>
      <MenuPopup
        align="end"
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className="max-h-[min(28rem,var(--available-height))] w-[min(22rem,var(--available-width))]"
      >
        {count === 0 ? (
          <div className="px-2 py-1.5 text-sm text-muted-foreground">
            {gt`Nothing is waiting on you.`}
          </div>
        ) : (
          GROUPS.map((group) => {
            const members = entries.filter((entry) => group.kinds.includes(entry.kind));
            if (members.length === 0) return null;
            return (
              <MenuGroup key={group.label}>
                <MenuGroupLabel>{`${m(group.label)} (${members.length})`}</MenuGroupLabel>
                {members.map((entry) => {
                  const look = KIND_LOOK[entry.kind];
                  const Icon = look.icon;
                  const project = props.projectName(entry.thread);
                  const waited =
                    entry.sinceMs > 0
                      ? formatRelativeTimeLabel(new Date(entry.sinceMs).toISOString(), m, nowMs)
                      : "";
                  return (
                    <MenuItem
                      key={threadKey(entry.thread)}
                      className="items-start"
                      onClick={() =>
                        props.onOpenThread(
                          scopeThreadRef(entry.thread.environmentId, entry.thread.id),
                        )
                      }
                    >
                      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", look.className)} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-foreground">{entry.thread.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          <span className={look.className}>{m(look.label)}</span>
                          {[project, waited]
                            .filter((part) => part !== null && part !== "")
                            .map((part) => ` · ${part}`)
                            .join("")}
                        </span>
                      </span>
                    </MenuItem>
                  );
                })}
              </MenuGroup>
            );
          })
        )}
      </MenuPopup>
    </Menu>
  );
}
