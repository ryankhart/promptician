import { useAtomValue } from "@effect/atom-react";
import {
  hottestResourceStatsMeter,
  type ResourceStatsMeter,
  resourceStatsMeters,
} from "@t3tools/client-runtime/resource-stats-meters";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ResourceStatsSample } from "@t3tools/contracts/resourceStats";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";

const LEVEL_TEXT = {
  ok: "text-foreground",
  high: "text-warning-foreground",
  critical: "text-danger-foreground",
} as const;
const LEVEL_FILL = {
  ok: "bg-foreground-muted",
  high: "bg-warning-foreground",
  critical: "bg-danger-foreground",
} as const;
export const LEVEL_TINT = {
  ok: undefined,
  high: "accent-warning-foreground",
  critical: "accent-danger-foreground",
} as const;

const NO_SAMPLES: ReadonlyArray<ResourceStatsSample> = [];

// A dropped connection keeps the last sample; empty it rather than show frozen numbers.
const liveSamplesAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const presentation = get(environmentPresentations.presentationAtom(environmentId));
    const result = get(serverEnvironment.resourceStats({ environmentId, input: {} }));
    return presentation?.connection.phase === "connected" && AsyncResult.isSuccess(result)
      ? result.value
      : NO_SAMPLES;
  }),
);

/** CPU, RAM, GPU and VRAM of the environment's machine; empty until the first sample arrives. */
export function useResourceStatsMeters(
  environmentId: EnvironmentId,
): ReadonlyArray<ResourceStatsMeter> {
  return resourceStatsMeters(useAtomValue(liveSamplesAtom(environmentId)));
}

// Only the hottest level, so the thread header re-renders when it changes, not every sample.
const hottestLevelAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    return (
      hottestResourceStatsMeter(resourceStatsMeters(get(liveSamplesAtom(environmentId))))?.level ??
      null
    );
  }),
);

/** Null while the machine has no live readings. */
export function useHottestResourceStatsLevel(environmentId: EnvironmentId) {
  return useAtomValue(hottestLevelAtom(environmentId));
}

function MeterBar({ meter, height }: { meter: ResourceStatsMeter; height: number }) {
  return (
    <View className="overflow-hidden rounded-full bg-border" style={{ height }}>
      <View
        className={`h-full rounded-full ${LEVEL_FILL[meter.level]}`}
        style={{ width: `${meter.percent}%` }}
      />
    </View>
  );
}

/** One labelled bar per meter, for the sheet. */
export function ResourceStatsRows({ meters }: { meters: ReadonlyArray<ResourceStatsMeter> }) {
  return (
    <View className="gap-4">
      {meters.map((meter) => (
        <View key={meter.key} className="gap-1.5">
          <View className="flex-row justify-between">
            <Text className="text-sm text-foreground">{meter.label}</Text>
            <Text className={`font-t3-medium text-sm tabular-nums ${LEVEL_TEXT[meter.level]}`}>
              {meter.long}
            </Text>
          </View>
          <MeterBar meter={meter} height={6} />
        </View>
      ))}
    </View>
  );
}

/** Two-by-two tiles for the empty space on a new thread. */
export function ResourceStatsTiles({ environmentId }: { environmentId: EnvironmentId }) {
  const meters = useResourceStatsMeters(environmentId);
  if (meters.length === 0) return null;
  return (
    <View className="w-full max-w-[360px] flex-row flex-wrap justify-between gap-y-2.5">
      {meters.map((meter) => (
        <View
          key={meter.key}
          accessible
          accessibilityLabel={`${meter.label} ${meter.long}`}
          className="w-[48.5%] gap-1.5 rounded-xl border border-border bg-card px-3 py-2.5"
        >
          <Text className="text-xs text-foreground-muted">{meter.label}</Text>
          <Text className={`font-t3-medium text-lg tabular-nums ${LEVEL_TEXT[meter.level]}`}>
            {meter.long}
          </Text>
          <MeterBar meter={meter} height={4} />
        </View>
      ))}
    </View>
  );
}
