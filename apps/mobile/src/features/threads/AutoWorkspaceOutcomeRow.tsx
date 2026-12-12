import { T, useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  autoWorkspaceOutcomeLabel,
  type AutoWorkspaceOutcome,
} from "@t3tools/client-runtime/auto-workspace";
import { AppText as Text } from "../../components/ui/AppText";
import { Sheet } from "../../components/ui/Sheet";

export function AutoWorkspaceOutcomeRow({ outcome }: { outcome: AutoWorkspaceOutcome }) {
  const [open, setOpen] = useState(false);
  const gt = useGT();
  const m = useMessages();
  const insets = useSafeAreaInsets();
  const label = autoWorkspaceOutcomeLabel(outcome, m);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`${{ label }}. Show workspace choice details.`}
        accessibilityState={{ expanded: open }}
        className="min-h-[48px] flex-row items-center gap-2 px-1"
        onPress={() => setOpen(true)}
      >
        <Text className="shrink text-xs text-foreground-secondary">{label}</Text>
        <Text className="text-xs text-foreground-secondary underline">
          <T>Details</T>
        </Text>
      </Pressable>
      {open ? (
        <Sheet title={gt`Workspace choice`} onClose={() => setOpen(false)}>
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{
              gap: 12,
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: Math.max(20, insets.bottom),
            }}
          >
            <Text className="font-t3-medium text-sm text-foreground">{label}</Text>
            <Text selectable className="text-sm text-foreground-secondary">
              {outcome.reason}
            </Text>
            {outcome.fallback ? (
              <Text className="text-sm text-foreground-secondary">
                <T>Auto used the default workspace.</T>
              </Text>
            ) : null}
          </ScrollView>
        </Sheet>
      ) : null}
    </>
  );
}
