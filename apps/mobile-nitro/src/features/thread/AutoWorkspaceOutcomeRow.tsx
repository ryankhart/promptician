import {
  autoWorkspaceOutcomeLabel,
  type AutoWorkspaceOutcome,
} from "@t3tools/client-runtime/auto-workspace";
import { msg } from "gt-i18n";
import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useMessages } from "../../i18n/messages.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

export function AutoWorkspaceOutcomeRow({ outcome }: { outcome: AutoWorkspaceOutcome }) {
  const [open, setOpen] = useState(false);
  const m = useMessages();
  const theme = useTheme();
  return (
    <View layout={{ paddingLeft: 20, paddingRight: 20, paddingBottom: 4 }}>
      <Pressable
        onPress={() => setOpen(!open)}
        layout={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}
      >
        <Text fontSize={12} color={theme.secondary}>
          {autoWorkspaceOutcomeLabel(outcome, m)}
        </Text>
        <Text fontSize={12} color={theme.secondary}>
          {m(msg("Details"))}
        </Text>
      </Pressable>
      {open ? (
        <Text fontSize={14} color={theme.secondary}>
          {outcome.reason}
        </Text>
      ) : null}
      {open && outcome.fallback ? (
        <Text fontSize={12} color={theme.secondary}>
          {m(msg("Auto used the default workspace."))}
        </Text>
      ) : null}
    </View>
  );
}
