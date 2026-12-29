import {
  catchUpBriefLines,
  wholeThreadBrief,
  type FeedCatchUp,
} from "@t3tools/client-runtime/catch-up";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View, type ColorValue } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";

export function CatchUpMarkerRow(props: {
  readonly catchUp: FeedCatchUp;
  readonly iconColor: ColorValue;
}) {
  const gt = useGT();
  const [until, setUntil] = useState<string | null>(null);
  if (until !== null)
    return <CatchUpBriefCard {...props} until={until} dismiss={() => setUntil(null)} />;
  return (
    <View className="items-center py-2" testID="catch-up-marker">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Summarize thread`}
        onPress={() => setUntil(new Date().toISOString())}
        hitSlop={8}
        className="flex-row items-center gap-1 rounded-full border border-primary/60 px-4 py-2 active:opacity-70"
      >
        <SymbolView name="text.bubble" size={12} tintColor={props.iconColor} type="monochrome" />
        <Text className="font-t3-medium text-xs text-primary-text">
          <T>Summarize thread</T>
        </Text>
      </Pressable>
    </View>
  );
}

function CatchUpBriefCard(props: {
  readonly until: string;
  readonly dismiss: () => void;
  readonly catchUp: FeedCatchUp;
  readonly iconColor: ColorValue;
}) {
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
    <View
      accessibilityLabel={gt`Summarize thread`}
      className="mt-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2"
    >
      <View className="mb-1 flex-row items-center gap-2">
        <SymbolView name="text.bubble" size={12} tintColor={props.iconColor} type="monochrome" />
        <Text className="flex-1 text-xs text-foreground-muted">
          <T>Thread summary · Only you can see this</T>
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Dismiss summary`}
          onPress={() => props.dismiss()}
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
            <T>Summarizing thread…</T>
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
