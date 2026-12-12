// Custom build: "Catch me up". A "since your last visit" marker in the chat, and a short brief of
// everything after it from the thread title model. The brief is a note on this screen only: it
// never starts a run or joins the conversation.
import {
  catchUpBriefLines,
  catchUpBriefRange,
  catchUpMarkerInEffect,
  catchUpMarkerOnOpen,
  catchUpOnVisibility,
  type CatchUpTrips,
  type CatchUpMarker,
} from "@t3tools/client-runtime/catch-up";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useState } from "react";
import { AppState, Pressable, View, type ColorValue } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";

/** What the feed needs to draw the marker and its brief. */
export interface FeedCatchUp {
  readonly marker: CatchUpMarker;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** This session may ask the host's model; read-only sessions see the marker only. */
  readonly canAsk: boolean;
  readonly briefOpen: boolean;
  readonly setBriefOpen: (open: boolean) => void;
}

interface CatchUpState {
  readonly threadKey: string | null;
  /** The marker latched on opening, or kept when the app last went to the background. */
  readonly marker: CatchUpMarker | null;
  readonly trips: CatchUpTrips;
  /** The `since` of the marker whose brief is open. */
  readonly briefSince: string | null;
}

const NOT_OPENED: CatchUpState = { threadKey: null, marker: null, trips: [], briefSince: null };

/**
 * Latches the thread's visit mark when it opens, before this look moves it, and moves the
 * marker to when the app went to the background once something arrived meanwhile.
 */
export function useFeedCatchUp<T>(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** Off for a draft, an older host, or with the Labs switch off. */
  readonly enabled: boolean;
  readonly lastVisitedAt: string | null | undefined;
  readonly canAsk: boolean;
  readonly items: ReadonlyArray<T>;
  readonly createdAt: (item: T) => string | null | undefined;
}): FeedCatchUp | null {
  const { environmentId, threadId, items, createdAt } = input;
  const threadKey = `${environmentId}\u0000${threadId}`;
  const [state, setState] = useState<CatchUpState>(NOT_OPENED);
  // Read in render, before this look is recorded as a visit and moves the mark; waits for the
  // mark or the rows to load, so a thread still loading is not taken as never visited.
  if (state.threadKey !== threadKey && (input.lastVisitedAt != null || items.length > 0)) {
    setState({
      ...NOT_OPENED,
      threadKey,
      // oxlint-disable-next-line react/purity -- Reads the clock only in the render-phase adjustment that runs when the thread changes.
      marker: catchUpMarkerOnOpen(input.lastVisitedAt, new Date().toISOString()),
    });
  }

  const onVisibility = useEffectEvent((visible: boolean) => {
    const change = { visible, now: new Date().toISOString(), items, createdAt };
    setState((current) => catchUpOnVisibility(current, change));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the app going to the background and back
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (appState) =>
      onVisibility(appState === "active"),
    );
    return () => subscription.remove();
  }, []);

  const marker = catchUpMarkerInEffect(state.marker, state.trips, items, createdAt);
  if (!input.enabled || state.threadKey !== threadKey || marker === null) return null;
  return {
    marker,
    environmentId,
    threadId,
    canAsk: input.canAsk,
    briefOpen: state.briefSince === marker.since,
    setBriefOpen: (open) =>
      setState((current) => ({ ...current, briefSince: open ? marker.since : null })),
  };
}

/** A divider above the first new row, with the button, and the brief once asked for. */
export function CatchUpMarkerRow(props: {
  readonly catchUp: FeedCatchUp;
  readonly iconColor: ColorValue;
}) {
  const { catchUp } = props;
  const gt = useGT();
  return (
    <View className="mb-3" testID="catch-up-marker">
      <View className="flex-row items-center gap-2 px-1 py-1">
        <View className="h-px min-w-4 flex-1 bg-primary/30" />
        <Text className="font-t3-medium text-xs text-primary-text">
          <T>Since your last visit</T>
        </Text>
        {catchUp.canAsk && !catchUp.briefOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Catch me up`}
            onPress={() => catchUp.setBriefOpen(true)}
            hitSlop={8}
            className="flex-row items-center gap-1 rounded-full border border-primary/60 px-2.5 py-1 active:opacity-70"
          >
            <SymbolView
              name="text.bubble"
              size={12}
              tintColor={props.iconColor}
              type="monochrome"
            />
            <Text className="font-t3-medium text-xs text-primary-text">
              <T>Catch me up</T>
            </Text>
          </Pressable>
        ) : null}
        <View className="h-px min-w-4 flex-1 bg-primary/30" />
      </View>
      {catchUp.briefOpen ? (
        <CatchUpBriefCard catchUp={catchUp} iconColor={props.iconColor} />
      ) : null}
    </View>
  );
}

function CatchUpBriefCard(props: {
  readonly catchUp: FeedCatchUp;
  readonly iconColor: ColorValue;
}) {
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
    <View
      accessibilityLabel={gt`Catch me up`}
      className="mt-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2"
    >
      <View className="mb-1 flex-row items-center gap-2">
        <SymbolView name="text.bubble" size={12} tintColor={props.iconColor} type="monochrome" />
        <Text className="flex-1 text-xs text-foreground-muted">
          <T>Catch me up · only you see this; the agent does not</T>
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Dismiss the brief`}
          onPress={() => catchUp.setBriefOpen(false)}
          hitSlop={10}
          className="active:opacity-70"
        >
          <SymbolView name="xmark" size={14} tintColor={props.iconColor} type="monochrome" />
        </Pressable>
      </View>
      {working ? (
        <View className="flex-row items-center gap-2">
          <AppActivityIndicator size="small" />
          <Text className="text-sm text-foreground-muted">
            <T>Catching you up…</T>
          </Text>
        </View>
      ) : brief !== null ? (
        <View className="gap-1">
          {catchUpBriefLines(brief).map((line) => (
            <View key={line.key} className="flex-row gap-2">
              {line.bullet ? <Text className="text-sm text-primary-text">•</Text> : null}
              <Text className="flex-1 text-sm text-foreground">{line.text}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View className="gap-1">
          <Text className="text-sm text-foreground-muted">{unavailable}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            hitSlop={8}
            className="self-start active:opacity-70"
          >
            <Text className="font-t3-medium text-sm text-primary-text">
              <T>Try again</T>
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
