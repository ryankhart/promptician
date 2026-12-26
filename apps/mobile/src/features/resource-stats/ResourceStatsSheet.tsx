import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { T, useGT } from "gt-react-native";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { serverEnvironment } from "../../state/server";
import { ResourceStatsRows, useResourceStatsMeters } from "./ResourceStatsMeters";

/** The thread's machine: CPU and GPU load averaged over 10 seconds, RAM and VRAM as of now. */
export function ResourceStatsSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId }>) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const gt = useGT();
  const meters = useResourceStatsMeters(route.params.environmentId);
  const label = useAtomValue(serverEnvironment.configValueAtom(route.params.environmentId))
    ?.environment.label;
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={label ?? gt`Machine load`} onClose={() => navigation.goBack()} />
      <ScreenContent>
        <ScrollView
          nestedScrollEnabled
          className="flex-1"
          contentContainerClassName="gap-4 px-5 pt-2"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        >
          <Text className="text-xs text-foreground-muted">
            <T>CPU and GPU: 10-second average, updated every 5 seconds</T>
          </Text>
          {meters.length === 0 ? (
            <Text className="pt-4 text-center text-sm text-foreground-muted">
              <T>Waiting for the machine to report…</T>
            </Text>
          ) : (
            <ResourceStatsRows meters={meters} />
          )}
        </ScrollView>
      </ScreenContent>
    </View>
  );
}
