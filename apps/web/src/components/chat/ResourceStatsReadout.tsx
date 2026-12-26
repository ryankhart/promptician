import { useAtomValue } from "@effect/atom-react";
import {
  hottestResourceStatsMeter,
  type ResourceStatsMeter,
  resourceStatsMeters,
} from "@t3tools/client-runtime/resource-stats-meters";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT } from "gt-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { useEnvironment } from "../../state/environments";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";

const LEVEL_TEXT = { ok: "text-foreground", high: "text-warning", critical: "text-destructive" };
const LEVEL_FILL = {
  ok: "bg-foreground/70",
  high: "bg-warning",
  critical: "bg-destructive",
};
const LEVEL_STROKE = {
  ok: "text-foreground/70",
  high: "text-warning",
  critical: "text-destructive",
};

function MeterBar({ meter, className }: { meter: ResourceStatsMeter; className: string }) {
  return (
    <span className={cn("relative overflow-hidden rounded-full bg-foreground/15", className)}>
      <span
        className={cn("absolute inset-y-0 left-0 rounded-full", LEVEL_FILL[meter.level])}
        style={{ width: `${meter.percent}%` }}
      />
    </span>
  );
}

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 16;

/** The last 2 minutes on a fixed 0–100% scale, so a flat line near the bottom means idle. */
function Sparkline({ meter }: { meter: ResourceStatsMeter }) {
  const values = meter.history;
  const step = values.length > 1 ? SPARK_WIDTH / (values.length - 1) : 0;
  const points = values
    .map(
      (value, index) =>
        `${(index * step).toFixed(1)},${(SPARK_HEIGHT - 1 - (value / 100) * (SPARK_HEIGHT - 2)).toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg
      aria-hidden
      className={LEVEL_STROKE[meter.level]}
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
    >
      <line
        x1={0}
        x2={SPARK_WIDTH}
        y1={SPARK_HEIGHT - 0.5}
        y2={SPARK_HEIGHT - 0.5}
        className="stroke-foreground/15"
      />
      {values.length > 1 ? (
        <>
          <polygon
            points={`0,${SPARK_HEIGHT} ${points} ${((values.length - 1) * step).toFixed(1)},${SPARK_HEIGHT}`}
            fill="currentColor"
            opacity={0.14}
          />
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.2} />
        </>
      ) : null}
    </svg>
  );
}

/** CPU, RAM, GPU and VRAM of the machine the thread runs on; hover for the last 2 minutes. */
export const ResourceStatsReadout = memo(function ResourceStatsReadout({
  environmentId,
}: {
  environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const environment = useEnvironment(environmentId);
  const result = useAtomValue(serverEnvironment.resourceStats({ environmentId, input: {} }));
  const connected = useAtomValue(
    environmentPresentations.presentationsAtom,
    (presentations) => presentations.get(environmentId)?.connection.phase === "connected",
  );
  // A dropped connection keeps the last sample; hide it rather than show frozen numbers.
  const samples = connected && AsyncResult.isSuccess(result) ? result.value : [];
  const meters = resourceStatsMeters(samples);
  const hottest = hottestResourceStatsMeter(meters);
  if (hottest === null) return null;
  const summary = meters.map((meter) => `${meter.label} ${meter.long}`).join(", ");
  return (
    <PreviewCard>
      <PreviewCardTrigger
        delay={250}
        closeDelay={120}
        render={
          <div
            role="group"
            tabIndex={0}
            aria-label={gt`Machine load: ${{ summary }}`}
            className="hidden shrink-0 cursor-default items-center gap-2.5 font-mono text-2xs text-muted-foreground tabular-nums [-webkit-app-region:no-drag] @xs/chat-header:flex"
          />
        }
      >
        {/* Narrow headers keep only the busiest meter, so the thread title keeps its room. */}
        <span className="inline-flex items-center gap-1 @3xl/chat-header:hidden">
          <span>{hottest.label}</span>
          <span className={LEVEL_TEXT[hottest.level]}>{hottest.short}</span>
        </span>
        {meters.map((meter) => (
          <span key={meter.key} className="hidden items-center gap-1 @3xl/chat-header:inline-flex">
            <span>{meter.label}</span>
            <span className={cn("hidden @5xl/chat-header:inline", LEVEL_TEXT[meter.level])}>
              {meter.short}
            </span>
            <MeterBar meter={meter} className="h-[3px] w-5" />
          </span>
        ))}
      </PreviewCardTrigger>
      <PreviewCardPopup side="bottom" align="end" className="w-[24rem]">
        <div className="p-3 text-xs">
          <div className="mb-2 flex justify-between gap-3 text-muted-foreground">
            <span className="flex min-w-0 gap-1">
              {environment?.label ? (
                <span className="truncate">{`${environment.label} ·`}</span>
              ) : null}
              <span className="shrink-0">{gt`CPU and GPU: 10-second average`}</span>
            </span>
            <span className="shrink-0">{gt`last 2 min`}</span>
          </div>
          <div className="grid grid-cols-[2.5rem_4rem_1fr_auto] items-center gap-x-2 gap-y-2">
            {meters.map((meter) => (
              <div key={meter.key} className="contents">
                <span>{meter.label}</span>
                <MeterBar meter={meter} className="h-1.5 w-full" />
                <Sparkline meter={meter} />
                <span
                  className={cn(
                    "whitespace-nowrap text-right font-mono tabular-nums",
                    LEVEL_TEXT[meter.level],
                  )}
                >
                  {meter.long}
                </span>
              </div>
            ))}
          </div>
        </div>
      </PreviewCardPopup>
    </PreviewCard>
  );
});
