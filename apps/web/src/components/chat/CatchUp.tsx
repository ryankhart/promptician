// Custom build: "Catch me up". A "since your last visit" marker in the chat, and a short brief of
// everything after it from the thread title model. The brief is a note on this screen only: it
// never starts a run or joins the conversation.
import { useAtomValue } from "@effect/atom-react";
import {
  catchUpBriefLines,
  catchUpBriefRange,
  catchUpMarkerInEffect,
  catchUpMarkerOnOpen,
  catchUpOnVisibility,
  type CatchUpTrips,
  type CatchUpMarker,
} from "@t3tools/client-runtime/catch-up";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { LoaderCircleIcon, ScrollTextIcon, XIcon } from "lucide-react";
import * as DateTime from "effect/DateTime";
import { Atom } from "effect/reactivity";
import { useEffect, useEffectEvent, useState } from "react";

import { subscribeDocumentActivity, getDocumentActivity } from "../../lib/documentActivity";
import { useServerConfigs, useThreadLastVisitedAt } from "../../state/entities";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { environmentThreadShells } from "../../state/threads";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

/** What the timeline needs to draw the marker and its brief. */
export interface TimelineCatchUp {
  readonly marker: CatchUpMarker;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** This session may ask the host's model; read-only sessions see the marker only. */
  readonly canAsk: boolean;
  readonly briefOpen: boolean;
  readonly setBriefOpen: (open: boolean) => void;
}

// Only the visit mark, so the hook does not re-render on every streaming tick of the shell.
const shellLastVisitedAt = Atom.family((key: string) =>
  Atom.map(
    environmentThreadShells.threadShellAtom(parseThreadKey(key)),
    (shell) => shell?.lastVisitedAt,
  ),
);
const NO_VISIT_ATOM = Atom.make<string | null | undefined>(undefined);

interface CatchUpState {
  readonly threadKey: string | null;
  /** The marker latched on opening, or kept when the window last went out of sight. */
  readonly marker: CatchUpMarker | null;
  readonly trips: CatchUpTrips;
  /** The `since` of the marker whose brief is open. */
  readonly briefSince: string | null;
}

const NOT_OPENED: CatchUpState = { threadKey: null, marker: null, trips: [], briefSince: null };

/**
 * Latches the thread's visit mark when it opens, before this look moves it, and moves the
 * marker to when the window went out of sight once something arrived meanwhile.
 */
export function useTimelineCatchUp<T>(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly canOperate: boolean;
  readonly items: ReadonlyArray<T>;
  readonly createdAt: (item: T) => string | null | undefined;
}): TimelineCatchUp | null {
  const { threadRef, items, createdAt } = input;
  const uiThreadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  const serverConfigs = useServerConfigs();
  const serverConfig = threadRef === null ? undefined : serverConfigs.get(threadRef.environmentId);
  const enabled =
    serverConfig?.environment.capabilities.catchUpBrief === true &&
    serverConfig.settings.catchUpEnabled;
  const shellVisitedAt = useAtomValue(
    threadRef === null ? NO_VISIT_ATOM : shellLastVisitedAt(threadKey(threadRef)),
  );
  // A thread opened by link can show from its detail before the sidebar's shell arrives.
  const detailVisitedAt = useThreadLastVisitedAt(shellVisitedAt === undefined ? threadRef : null);
  const localVisitedAt = useUiStateStore((state) =>
    uiThreadKey === null ? undefined : state.threadLastVisitedAtById[uiThreadKey],
  );
  const lastVisitedAt = resolveThreadLastVisitedAt(
    shellVisitedAt !== undefined || detailVisitedAt === null
      ? shellVisitedAt
      : DateTime.formatIso(detailVisitedAt),
    localVisitedAt,
  );
  const [state, setState] = useState<CatchUpState>(NOT_OPENED);
  // Read in render, before the visit tracker records this look and moves the mark; waits for
  // the mark or the rows to load, so a thread still loading is not taken as never visited.
  if (
    state.threadKey !== uiThreadKey &&
    (uiThreadKey === null || lastVisitedAt !== undefined || items.length > 0)
  ) {
    setState({
      ...NOT_OPENED,
      threadKey: uiThreadKey,
      marker:
        uiThreadKey === null
          ? null
          : // oxlint-disable-next-line react/purity -- Reads the clock only in the render-phase adjustment that runs when the thread changes.
            catchUpMarkerOnOpen(lastVisitedAt, new Date().toISOString()),
    });
  }

  const onVisibility = useEffectEvent((visible: boolean) => {
    const change = { visible, now: new Date().toISOString(), items, createdAt };
    setState((current) => catchUpOnVisibility(current, change));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the window going out of and back into sight
  useEffect(() => subscribeDocumentActivity(() => onVisibility(getDocumentActivity().visible)), []);

  const marker = catchUpMarkerInEffect(state.marker, state.trips, items, createdAt);
  if (!enabled || threadRef === null || state.threadKey !== uiThreadKey || marker === null) {
    return null;
  }
  return {
    marker,
    environmentId: threadRef.environmentId,
    threadId: threadRef.threadId,
    canAsk: input.canOperate,
    briefOpen: state.briefSince === marker.since,
    setBriefOpen: (open) =>
      setState((current) => ({ ...current, briefSince: open ? marker.since : null })),
  };
}

/** The marker row content: a divider, the button, and the brief once asked for. */
export function CatchUpMarkerRow(props: { readonly catchUp: TimelineCatchUp }) {
  const { catchUp } = props;
  return (
    <div className="pb-3" data-catch-up-marker="true">
      <div className="flex items-center gap-2 text-xs text-primary">
        <span className="h-px flex-1 bg-primary/40" />
        <span className="shrink-0 font-medium">
          <T>Since your last visit</T>
        </span>
        {catchUp.canAsk && !catchUp.briefOpen ? (
          <button
            type="button"
            onClick={() => catchUp.setBriefOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/50 bg-popover px-2.5 py-0.5 text-xs text-primary shadow-sm transition-colors hover:bg-accent"
          >
            <ScrollTextIcon aria-hidden="true" className="size-3" />
            <T>Catch me up</T>
          </button>
        ) : null}
        <span className="h-px flex-1 bg-primary/40" />
      </div>
      {catchUp.briefOpen ? <CatchUpBriefCard catchUp={catchUp} /> : null}
    </div>
  );
}

function CatchUpBriefCard(props: { readonly catchUp: TimelineCatchUp }) {
  const { catchUp } = props;
  const gt = useGT();
  const { data, error, isPending, refresh } = useEnvironmentQuery(
    orchestrationEnvironment.v2.catchUpBrief({
      environmentId: catchUp.environmentId,
      input: { threadId: catchUp.threadId, ...catchUpBriefRange(catchUp.marker) },
    }),
  );
  const unavailable =
    error !== null
      ? gt`Could not reach the host for a brief. Try again once it is connected.`
      : data != null && "unavailable" in data
        ? data.unavailable
        : null;
  const brief = data != null && "brief" in data ? data.brief : null;
  // Answers are kept for the day; Try again asks once more after one that had no brief.
  const working = isPending || (brief === null && unavailable === null);
  return (
    <section
      aria-label={gt`Catch me up`}
      aria-busy={working}
      className="mt-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
    >
      <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
        <ScrollTextIcon aria-hidden="true" className="size-3 text-primary" />
        <span className="flex-1">
          <T>Catch me up · only you see this; the agent does not</T>
        </span>
        <button
          type="button"
          aria-label={gt`Dismiss the brief`}
          onClick={() => catchUp.setBriefOpen(false)}
          className="rounded p-0.5 hover:bg-accent hover:text-foreground"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      {working ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin" />
          <T>Catching you up…</T>
        </p>
      ) : brief !== null ? (
        <BriefText text={brief} />
      ) : (
        <p className="text-muted-foreground">
          {unavailable}{" "}
          <button
            type="button"
            onClick={refresh}
            className="text-primary underline-offset-2 hover:underline"
          >
            <T>Try again</T>
          </button>
        </p>
      )}
    </section>
  );
}

function BriefText(props: { readonly text: string }) {
  return (
    <div className="space-y-1">
      {catchUpBriefLines(props.text).map((line) =>
        line.bullet ? (
          <p key={line.key} className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span className="min-w-0 flex-1 wrap-break-word">{line.text}</span>
          </p>
        ) : (
          <p key={line.key} className="wrap-break-word">
            {line.text}
          </p>
        ),
      )}
    </div>
  );
}
