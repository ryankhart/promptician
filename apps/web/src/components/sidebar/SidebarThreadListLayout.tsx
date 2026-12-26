import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { SidebarThreadListLayout } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { ChevronDownIcon, PinIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "~/lib/utils";
import { resolveThreadStatusPill } from "../Sidebar.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The layout the thread list draws. A phone-sized web window has no room for the drawer. */
export function useSidebarThreadListLayout(isMobile: boolean): SidebarThreadListLayout {
  const layout = useClientSettings((settings) => settings.sidebarThreadListLayout);
  return isMobile && layout === "drawer" ? "list" : layout;
}

export type SidebarListTab = "pinned" | "threads" | "shelves";
const SidebarListTabSchema = Schema.Literals(["pinned", "threads", "shelves"]);
export function useSidebarListTab() {
  return useLocalStorage<SidebarListTab, SidebarListTab>(
    "t3code:sidebar:list-tab",
    "threads",
    SidebarListTabSchema,
  );
}

export type ClearPinnedState = "collapsed" | "limited" | "all";
const ClearPinnedStateSchema = Schema.Literals(["collapsed", "limited", "all"]);
export function useClearPinnedState() {
  return useLocalStorage<ClearPinnedState, ClearPinnedState>(
    "t3code:sidebar:clear-pinned",
    "limited",
    ClearPinnedStateSchema,
  );
}

/** A thread with a status word that asks for the user: a question, approval, failure or unseen finish. */
export function threadNeedsAttention(thread: EnvironmentThreadShell): boolean {
  const pill = resolveThreadStatusPill({ thread });
  // Pulsing pills are work in progress; muted ones are connection states and Waiting.
  return pill !== null && !pill.pulse && pill.colorClass !== "text-sidebar-muted-foreground";
}

export const usePinnedDrawerStore = create<{
  open: boolean;
  attention: number;
  count: number;
  setOpen: (open: boolean) => void;
  publish: (count: number, attention: number) => void;
}>((set) => ({
  open: false,
  attention: 0,
  count: 0,
  setOpen: (open) => set({ open }),
  publish: (count, attention) =>
    set((state) =>
      state.count === count && state.attention === attention ? state : { count, attention },
    ),
}));

/** Replaces the sidebar toggle in the drawer layout. */
export function PinnedDrawerButton({ className }: { className?: string }) {
  const gt = useGT();
  const open = usePinnedDrawerStore((state) => state.open);
  const attention = usePinnedDrawerStore((state) => state.attention);
  const setOpen = usePinnedDrawerStore((state) => state.setOpen);
  return (
    <button
      type="button"
      data-pinned-drawer-button=""
      aria-expanded={open}
      aria-label={
        attention > 0 ? gt`Pinned threads, ${{ count: attention }} need you` : gt`Pinned threads`
      }
      onClick={() => setOpen(!open)}
      className={cn(
        "relative inline-flex size-7 items-center justify-center rounded-md text-sidebar-foreground/80 transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
        open && "bg-sidebar-row-hover text-sidebar-foreground",
        className,
      )}
    >
      <PinIcon className="size-4" aria-hidden />
      {attention > 0 ? (
        <span className="absolute -top-0.5 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-3xs leading-none font-semibold text-primary-foreground tabular-nums">
          {attention}
        </span>
      ) : null}
    </button>
  );
}

export function PinnedDrawerPanel({ count, children }: { count: number; children: ReactNode }) {
  const gt = useGT();
  const open = usePinnedDrawerStore((state) => state.open);
  const setOpen = usePinnedDrawerStore((state) => state.setOpen);
  const attachDismiss = (panel: HTMLDivElement) => {
    const view = panel.ownerDocument.defaultView;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      // Menus and dialogs opened from a row render outside the panel.
      if (
        target === null ||
        panel.contains(target) ||
        target.closest(
          "[data-pinned-drawer-button], [role=menu], [role=dialog], [data-base-ui-portal]",
        )
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    };
    view?.addEventListener("pointerdown", onPointerDown, { capture: true });
    view?.addEventListener("keydown", onKeyDown);
    return () => {
      view?.removeEventListener("pointerdown", onPointerDown, { capture: true });
      view?.removeEventListener("keydown", onKeyDown);
    };
  };
  if (!open) return null;
  return createPortal(
    <div
      ref={attachDismiss}
      role="region"
      aria-label={gt`Pinned threads`}
      data-testid="sidebar-pinned-drawer"
      className="fixed top-[calc(var(--workspace-controls-top,0px)+var(--workspace-topbar-height,2.5rem))] bottom-2 left-2 z-40 flex w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-xl"
      // Clicking a row opens the thread; the drawer closes behind it, as on the phone.
      onClickCapture={(event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-thread-item]") && !target.closest("button[aria-haspopup]")) {
          queueMicrotask(() => setOpen(false));
        }
      }}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-sidebar-border px-3 text-xs font-medium">
        <PinIcon className="size-3.5" aria-hidden />
        <span>{gt({ context: "sidebar section" })`Pinned`}</span>
        <span className="font-normal text-sidebar-muted-foreground tabular-nums">{count}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {count === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground">
            {gt`No pinned threads`}
          </p>
        ) : (
          children
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ClearPinnedHeader(props: {
  count: number;
  attention: number;
  state: ClearPinnedState;
  onToggle: () => void;
}) {
  const gt = useGT();
  const expanded = props.state !== "collapsed";
  return (
    <button
      type="button"
      data-sidebar-row="pinned-band"
      aria-expanded={expanded}
      onClick={props.onToggle}
      className="flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-sidebar-foreground hover:bg-sidebar-row-hover"
    >
      <PinIcon className="size-3.5 text-primary" aria-hidden />
      <span>{gt({ context: "sidebar section" })`Pinned`}</span>
      <span className="font-normal text-sidebar-muted-foreground tabular-nums">{props.count}</span>
      {!expanded && props.attention > 0 ? (
        <span className="rounded-full bg-primary px-1.5 text-3xs leading-4 font-semibold text-primary-foreground tabular-nums">
          {props.attention}
        </span>
      ) : null}
      <ChevronDownIcon
        aria-hidden
        className={cn("ml-auto size-3.5 transition-transform", !expanded && "-rotate-90")}
      />
    </button>
  );
}

export function ThreadsStickyHeader({ count }: { count: number }) {
  const gt = useGT();
  return (
    <li
      className="sticky top-0 z-[2] list-none bg-sidebar px-2 pt-2 pb-1"
      data-testid="sidebar-threads-header"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-sidebar-foreground">
        <span>{gt({ context: "sidebar section" })`Threads`}</span>
        <span className="font-normal text-sidebar-muted-foreground tabular-nums">{count}</span>
        <span aria-hidden className="h-px flex-1 bg-sidebar-foreground/25" />
      </div>
    </li>
  );
}

export function SidebarListTabs(props: {
  tab: SidebarListTab;
  onTabChange: (tab: SidebarListTab) => void;
  pinnedCount: number;
  pinnedAttention: number;
  threadCount: number;
  shelfCount: number;
}) {
  const gt = useGT();
  const tabs: ReadonlyArray<{ id: SidebarListTab; label: string; count: number }> = [
    { id: "pinned", label: gt({ context: "sidebar section" })`Pinned`, count: props.pinnedCount },
    {
      id: "threads",
      label: gt({ context: "sidebar section" })`Threads`,
      count: props.threadCount,
    },
    {
      id: "shelves",
      label: gt({ context: "sidebar section" })`Shelves`,
      count: props.shelfCount,
    },
  ];
  return (
    <div role="tablist" aria-label={gt`Thread list`} className="mt-1 flex gap-1 px-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={props.tab === tab.id}
          data-testid={`sidebar-list-tab-${tab.id}`}
          onClick={() => props.onTabChange(tab.id)}
          className={cn(
            "flex h-7 min-w-0 flex-auto cursor-pointer items-center justify-center gap-1 rounded-md px-1 text-xs font-medium transition-colors",
            props.tab === tab.id
              ? "bg-sidebar-row-active text-sidebar-foreground ring-1 ring-sidebar-border"
              : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
          )}
        >
          <span className="truncate">{tab.label}</span>
          <span className="shrink-0 font-normal tabular-nums opacity-70">{tab.count}</span>
          {tab.id === "pinned" && props.pinnedAttention > 0 ? (
            <span className="shrink-0 rounded-full bg-primary px-1 text-3xs leading-3.5 font-semibold text-primary-foreground tabular-nums">
              {props.pinnedAttention}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

const CHIP_HEIGHT_REM = 1.5;
const CHIP_GAP_REM = 0.25;

export function PinnedChipStrip(props: {
  threads: readonly EnvironmentThreadShell[];
  lines: number;
  activeKey: string | null;
  onOpen: (threadRef: ScopedThreadRef) => void;
  onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  if (props.threads.length === 0) return null;
  return (
    <div
      role="list"
      aria-label={gt`Pinned threads`}
      data-testid="sidebar-pinned-chips"
      className="mx-0.5 mb-1.5 flex flex-wrap content-start gap-1 overflow-y-auto"
      style={{
        maxHeight: `${props.lines * CHIP_HEIGHT_REM + (props.lines - 1) * CHIP_GAP_REM}rem`,
      }}
    >
      {props.threads.map((thread) => {
        const threadRef = scopeThreadRef(thread.environmentId, thread.id);
        const key = scopedThreadKey(threadRef);
        const pill = resolveThreadStatusPill({ thread });
        const attention = threadNeedsAttention(thread);
        return (
          <SharedTooltipTrigger
            key={key}
            label={thread.title}
            side="bottom"
            render={
              <button
                type="button"
                role="listitem"
                data-sidebar-row={`chip:${key}`}
                aria-current={props.activeKey === key ? "page" : undefined}
                onClick={() => props.onOpen(threadRef)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  props.onContextMenu(
                    threadRef,
                    { x: event.clientX, y: event.clientY },
                    contextMenuSourceOf(event),
                  );
                }}
                className={cn(
                  "inline-flex h-6 max-w-[calc(50%-0.125rem)] min-w-0 cursor-pointer items-center gap-1 rounded-full border px-2 text-xs transition-colors",
                  props.activeKey === key
                    ? "border-primary/60 bg-primary/12 text-sidebar-foreground"
                    : "border-sidebar-border bg-sidebar-control-surface text-sidebar-foreground/90 hover:bg-sidebar-row-hover",
                  attention && "font-semibold",
                )}
              >
                {pill ? (
                  <span
                    aria-hidden
                    className={cn("size-1.5 shrink-0 rounded-full", pill.dotClass)}
                  />
                ) : null}
                <span className="truncate">{thread.title || gt`Thread`}</span>
              </button>
            }
          />
        );
      })}
    </div>
  );
}

type BoxSizes = { pinned: number; tray: number };
const BoxSizesSchema = Schema.Struct({ pinned: Schema.Number, tray: Schema.Number });
const DEFAULT_BOX_SIZES: BoxSizes = { pinned: 0.3, tray: 0.22 };
const MIN_BOX_PX = 72;

/**
 * Pinned, Threads and the shelves in their own scrolling boxes, split by draggable borders.
 * Renders list items for the sidebar's root list, so its keyboard navigation spans every box.
 */
export function SidebarBoxes(props: {
  pinned: ReactNode | null;
  main: ReactNode;
  tray: ReactNode | null;
}) {
  const gt = useGT();
  const [sizes, setSizes] = useLocalStorage<BoxSizes, BoxSizes>(
    "t3code:sidebar:boxes",
    DEFAULT_BOX_SIZES,
    BoxSizesSchema,
  );
  const startResize = (edge: "pinned" | "tray", event: React.PointerEvent<HTMLLIElement>) => {
    const handle = event.currentTarget;
    const container = handle.parentElement;
    if (!container) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const height = container.getBoundingClientRect().height;
    if (height <= 0) return;
    const startY = event.clientY;
    // Boxes shrink to fit short content, so drags start from what is on screen, not the saved cap.
    const shareOf = (testId: string, fallback: number) => {
      const element = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      return element ? element.getBoundingClientRect().height / height : fallback;
    };
    const start = {
      pinned: shareOf("sidebar-box-pinned", sizes.pinned),
      tray: shareOf("sidebar-box-tray", sizes.tray),
    };
    const onMove = (move: PointerEvent) => {
      const delta = (move.clientY - startY) / height;
      const other =
        edge === "pinned" ? (props.tray ? start.tray : 0) : props.pinned ? start.pinned : 0;
      const minShare = MIN_BOX_PX / height;
      const max = Math.max(minShare, 1 - other - minShare);
      const raw = edge === "pinned" ? start.pinned + delta : start.tray - delta;
      setSizes({ ...sizes, [edge]: Math.min(Math.max(raw, minShare), max) });
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };
  const handle = (edge: "pinned" | "tray") => (
    <li
      role="separator"
      aria-orientation="horizontal"
      aria-label={edge === "pinned" ? gt`Resize pinned box` : gt`Resize shelves box`}
      data-testid={`sidebar-box-resize-${edge}`}
      onPointerDown={(event) => startResize(edge, event)}
      onDoubleClick={() => setSizes({ ...sizes, [edge]: DEFAULT_BOX_SIZES[edge] })}
      className="group/resize relative z-[3] h-2 shrink-0 cursor-row-resize list-none touch-none"
    >
      <span
        aria-hidden
        className="absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-sidebar-border transition-colors group-hover/resize:bg-primary/60"
      />
    </li>
  );
  const box =
    "list-none min-h-0 overflow-y-auto overscroll-contain rounded-md border border-sidebar-border/70 p-0.5";
  return (
    <>
      {props.pinned ? (
        <>
          <li
            className={box}
            data-testid="sidebar-box-pinned"
            style={{ maxHeight: `${sizes.pinned * 100}%`, flexShrink: 0 }}
          >
            {props.pinned}
          </li>
          {handle("pinned")}
        </>
      ) : null}
      <li
        className={cn(box, "flex-1")}
        style={{ minHeight: MIN_BOX_PX }}
        data-testid="sidebar-box-main"
      >
        {props.main}
      </li>
      {props.tray ? (
        <>
          {handle("tray")}
          <li
            className={box}
            data-testid="sidebar-box-tray"
            style={{ maxHeight: `${sizes.tray * 100}%`, flexShrink: 0 }}
          >
            {props.tray}
          </li>
        </>
      ) : null}
    </>
  );
}
