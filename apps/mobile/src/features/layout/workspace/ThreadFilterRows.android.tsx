import IconFilterX from "@tabler/icons-react-native/IconFilterX";
import type { MenuAction } from "@react-native-menu/menu";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";
import type { AppBarMenuItem } from "../../../components/ui/AppBar.types";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText } from "../../../components/ui/AppText";
import { menuActionsFromAppBarItems } from "../../../components/ui/menuActionItems";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";

export function ThreadFilterRows(props: {
  readonly items: readonly AppBarMenuItem[];
  readonly onSelect: (action: MenuAction) => void;
  readonly onClear?: () => void;
}) {
  const gt = useGT();
  const { colors, fontSize } = useControlTheme();
  const { menuItemHeight } = useAndroidControlSizing();
  const foreground = colors["--color-foreground"];
  const row = (item: AppBarMenuItem) => {
    const submenu = "items" in item;
    const selected = !submenu && item.selected;
    const icon =
      item.id === "select-threads"
        ? "checkmark.circle"
        : item.id === "all-environments"
          ? "square.grid.2x2"
          : item.id === "search-history"
            ? "clock"
            : item.id.startsWith("project:")
              ? "folder"
              : "desktopcomputer";
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled: item.disabled }}
        disabled={item.disabled}
        onPress={() => {
          const action = menuActionsFromAppBarItems([item])[0];
          if (action) props.onSelect(action);
        }}
        className={`mx-2 flex-row items-center gap-3 rounded-lg px-2 active:bg-primary/20 ${selected ? "bg-primary/10" : ""}`}
        style={{ minHeight: menuItemHeight }}
      >
        <View className="size-[22px] items-center justify-center">
          {(!submenu && item.renderIcon?.()) || (
            <SymbolView name={icon} size={21} tintColor={foreground} />
          )}
        </View>
        <AppText numberOfLines={1} className="flex-1" style={{ fontSize }}>
          {item.title}
        </AppText>
        {selected || submenu ? (
          <SymbolView
            name={submenu ? "chevron.right" : "checkmark"}
            size={20}
            tintColor={foreground}
          />
        ) : null}
      </Pressable>
    );
  };
  return (
    <View className="pb-2">
      {props.onClear ? (
        <Pressable
          accessibilityRole="button"
          onPress={props.onClear}
          className="flex-row items-center bg-primary/15 pl-4 active:bg-primary/25"
          style={{ minHeight: 48 }}
        >
          <AppText
            className="flex-1 font-semibold"
            style={{ fontSize }}
          >{gt`Show all threads`}</AppText>
          <View className="size-12 items-center justify-center">
            <IconFilterX color={foreground} size={22} />
          </View>
        </Pressable>
      ) : null}
      {props.items.map((item) =>
        "items" in item && item.inline ? (
          <View key={item.id} className="border-t border-border">
            <AppText
              className="px-4 py-2 font-t3-medium text-foreground-muted"
              style={{ fontSize: fontSize - 2 }}
            >
              {item.title}
            </AppText>
            {item.items.map(row)}
          </View>
        ) : (
          row(item)
        ),
      )}
    </View>
  );
}
