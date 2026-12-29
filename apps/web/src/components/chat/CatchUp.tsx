// This private recap only requests model output when opened.
import { useDeadlinePassed } from "../../hooks/useDeadline";
import {
  catchUpDeadline,
  catchUpBriefLines,
  wholeThreadBrief,
} from "@t3tools/client-runtime/catch-up";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { LoaderCircleIcon, ScrollTextIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { useServerConfigs } from "../../state/entities";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";

export interface TimelineCatchUp {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly until: string | null;
  readonly setBriefOpen: (open: boolean) => void;
}

export function useTimelineCatchUp(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly completedAt: string | null | undefined;
  readonly canOperate: boolean;
}): TimelineCatchUp | null {
  const { threadRef } = input;
  const configs = useServerConfigs();
  const [snapshot, setSnapshot] = useState<{ key: string; until: string } | null>(null);
  const config = threadRef ? configs.get(threadRef.environmentId) : undefined;
  const enabled =
    input.canOperate &&
    config?.environment.capabilities.catchUpBrief &&
    config.settings.catchUpEnabled;
  const idle = useDeadlinePassed(
    enabled ? catchUpDeadline(input.completedAt, config.settings.catchUpIdleDays) : null,
  );
  if (!threadRef || !idle) return null;
  const key = scopedThreadKey(threadRef);
  return {
    environmentId: threadRef.environmentId,
    threadId: threadRef.threadId,
    until: snapshot?.key === key ? snapshot.until : null,
    setBriefOpen: (open) => setSnapshot(open ? { key, until: new Date().toISOString() } : null),
  };
}

export function CatchUpMarkerRow({ catchUp }: { readonly catchUp: TimelineCatchUp }) {
  return (
    <div className="flex flex-col items-center py-3" data-catch-up-marker="true">
      {catchUp.until === null ? (
        <button
          type="button"
          onClick={() => catchUp.setBriefOpen(true)}
          className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-popover px-3 py-1 text-xs text-primary shadow-sm hover:bg-accent"
        >
          <ScrollTextIcon aria-hidden="true" className="size-3" />
          <T>Summarize thread</T>
        </button>
      ) : (
        <CatchUpBriefCard catchUp={catchUp} until={catchUp.until} />
      )}
    </div>
  );
}

function CatchUpBriefCard(props: { readonly catchUp: TimelineCatchUp; readonly until: string }) {
  const { catchUp } = props;
  const gt = useGT();
  const { data, error, isPending, refresh } = useEnvironmentQuery(
    orchestrationEnvironment.v2.catchUpBrief({
      environmentId: catchUp.environmentId,
      input: wholeThreadBrief(catchUp.threadId, props.until),
    }),
  );
  const unavailable =
    error !== null
      ? gt`Could not reach the host for a summary. Try again once it is connected.`
      : data != null && "unavailable" in data
        ? data.unavailable
        : null;
  const brief = data != null && "brief" in data ? data.brief : null;
  // Answers are kept for the day; Try again asks once more after one that had no brief.
  const working = isPending || (brief === null && unavailable === null);
  return (
    <section
      aria-label={gt`Summarize thread`}
      aria-busy={working}
      className="w-full rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
    >
      <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
        <ScrollTextIcon aria-hidden="true" className="size-3 text-primary" />
        <span className="flex-1">
          <T>Thread summary · Only you can see this</T>
        </span>
        <button
          type="button"
          aria-label={gt`Dismiss summary`}
          onClick={() => catchUp.setBriefOpen(false)}
          className="rounded p-0.5 hover:bg-accent hover:text-foreground"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      {working ? (
        <p className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin" />
          <T>Summarizing thread…</T>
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
