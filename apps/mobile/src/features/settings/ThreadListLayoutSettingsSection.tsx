import type { SidebarThreadListLayout } from "@t3tools/contracts/settings";
import { msg, useGT, useMessages } from "gt-react-native";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { cn } from "../../lib/cn";
import { useThreadListLayoutPreferences } from "../home/ThreadListLayouts";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

const LAYOUTS: ReadonlyArray<{
  readonly value: SidebarThreadListLayout;
  readonly label: string;
  readonly description: string;
}> = [
  {
    value: "drawer",
    label: msg("Pinned drawer (default)"),
    description: msg(
      "Pinned threads leave the list; swipe right or tap the pin button to see them.",
    ),
  },
  {
    value: "list",
    label: msg("One list"),
    description: msg("Pinned threads on top of the list, as on iPhone."),
  },
  {
    value: "clear",
    label: msg("Clearer list"),
    description: msg("Pinned threads in a tinted band you can fold, a few before Show more."),
  },
  {
    value: "boxes",
    label: msg("Stacked boxes"),
    description: msg(
      "Pinned, the rest, and the shelves each scroll on their own. Drag a border to resize; double-tap it to reset.",
    ),
  },
  {
    value: "tabs",
    label: msg("Tabs"),
    description: msg("Pinned · Threads · Shelves tabs above the list."),
  },
  {
    value: "chips",
    label: msg("Pinned chips"),
    description: msg("Pinned threads as small chips above the list."),
  },
];

function LayoutSketch(props: { readonly layout: SidebarThreadListLayout }) {
  const bar = (key: string, pinned = false, className?: string) => (
    <View
      key={key}
      className={cn(
        "h-1 rounded-full",
        pinned ? "bg-primary" : "bg-foreground-muted/50",
        className,
      )}
    />
  );
  const rows = (prefix: string, count: number, pinned = false) =>
    Array.from({ length: count }, (_, index) => bar(`${prefix}${index}`, pinned));
  const body = (() => {
    switch (props.layout) {
      case "drawer":
        return (
          <View className="flex-1 flex-row gap-0.5">
            <View className="w-3 gap-0.5 rounded-sm bg-primary/20 p-0.5">{rows("p", 4, true)}</View>
            <View className="flex-1 gap-0.5">{rows("r", 6)}</View>
          </View>
        );
      case "list":
        return <View className="gap-0.5">{[...rows("p", 3, true), ...rows("r", 4)]}</View>;
      case "clear":
        return (
          <View className="gap-0.5">
            <View className="gap-0.5 rounded-sm bg-primary/20 p-0.5">{rows("p", 2, true)}</View>
            {rows("r", 4)}
          </View>
        );
      case "boxes":
        return (
          <View className="gap-0.5">
            <View className="gap-0.5 rounded-sm border border-border p-0.5">
              {rows("p", 2, true)}
            </View>
            <View className="gap-0.5 rounded-sm border border-border p-0.5">{rows("r", 2)}</View>
            <View className="gap-0.5 rounded-sm border border-border p-0.5">{rows("s", 1)}</View>
          </View>
        );
      case "tabs":
        return (
          <View className="gap-0.5">
            <View className="flex-row gap-0.5">
              {bar("t0", false, "flex-1")}
              {bar("t1", true, "flex-1 h-1.5")}
              {bar("t2", false, "flex-1")}
            </View>
            {rows("r", 5)}
          </View>
        );
      case "chips":
        return (
          <View className="gap-0.5">
            <View className="flex-row flex-wrap gap-0.5">
              {Array.from({ length: 4 }, (_, index) => bar(`c${index}`, true, "h-1.5 w-[45%]"))}
            </View>
            {rows("r", 4)}
          </View>
        );
    }
  })();
  return <View className="h-12 w-10 rounded-md border border-border bg-card p-1">{body}</View>;
}

function StepperRow(props: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly display?: string;
  readonly onChange: (value: number) => void;
}) {
  const gt = useGT();
  const step = (delta: number) =>
    props.onChange(Math.min(props.max, Math.max(props.min, props.value + delta)));
  const button = (symbol: string, delta: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        delta < 0 ? gt`Fewer: ${{ label: props.label }}` : gt`More: ${{ label: props.label }}`
      }
      disabled={disabled}
      onPress={() => step(delta)}
      className="size-9 items-center justify-center rounded-lg border border-border"
      style={({ pressed }) => ({ opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <Text className="text-base text-foreground">{symbol}</Text>
    </Pressable>
  );
  return (
    <View className="min-h-12 flex-row items-center gap-3 px-4 py-2">
      <Text className="min-w-0 flex-1 text-base text-foreground">{props.label}</Text>
      {button("−", -1, props.value <= props.min)}
      <Text className="w-8 text-center text-base tabular-nums text-foreground">
        {props.display ?? props.value}
      </Text>
      {button("+", 1, props.value >= props.max)}
    </View>
  );
}

/** Android phone only, like the pinned drawer it replaces; saved on this device. */
export function ThreadListLayoutSettingsSection() {
  const gt = useGT();
  const m = useMessages();
  const preferences = useThreadListLayoutPreferences();
  const { layout, save } = preferences;
  return (
    <View className="gap-3">
      <SettingsSection title={gt`Thread list layout`}>
        {LAYOUTS.map((option, index) => (
          <ListChoiceRow
            key={option.value}
            leading={<LayoutSketch layout={option.value} />}
            label={m(option.label)}
            description={m(option.description)}
            selected={preferences.ready && layout === option.value}
            separated={index > 0}
            disabled={!preferences.ready}
            onPress={() => void save({ threadListLayout: option.value })}
          />
        ))}
      </SettingsSection>
      {layout === "clear" ? (
        <SettingsSection title={gt`Clearer list`}>
          <StepperRow
            label={gt`Pinned threads before Show more`}
            value={preferences.clearPinnedLimit}
            min={0}
            max={50}
            display={preferences.clearPinnedLimit === 0 ? gt`All` : undefined}
            onChange={(value) => void save({ threadListClearPinnedLimit: value })}
          />
        </SettingsSection>
      ) : null}
      {layout === "chips" ? (
        <SettingsSection title={gt`Pinned chips`}>
          <StepperRow
            label={gt`Chip strip height (lines)`}
            value={preferences.chipLines}
            min={1}
            max={6}
            onChange={(value) => void save({ threadListChipLines: value })}
          />
        </SettingsSection>
      ) : null}
      {layout === "boxes" ? (
        <SettingsSection title={gt`Stacked boxes`}>
          <SettingsSwitchRow
            icon="pin"
            label={gt`Pinned box`}
            value={preferences.boxesShowPinned}
            onValueChange={(value) => void save({ threadListBoxesShowPinned: value })}
          />
          <SettingsSwitchRow
            icon="tray.and.arrow.up"
            label={gt`Working, Snoozed and Settled box`}
            value={preferences.boxesShowTray}
            onValueChange={(value) => void save({ threadListBoxesShowTray: value })}
          />
        </SettingsSection>
      ) : null}
      <Text className="px-2 text-sm text-foreground-muted">
        {gt`Switching only changes the view; pins, their order, snoozes and settled threads stay as they are.`}
      </Text>
    </View>
  );
}
