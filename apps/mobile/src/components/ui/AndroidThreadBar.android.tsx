import { useIsFocused } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { Alert, Pressable, StatusBar, Text, View } from "react-native";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";
import type { AppBarAction, AppBarMenu, AppBarProps } from "./AppBar.types";
import { SymbolView } from "./AppSymbol.android";
import { selectMenuItem, menuActionsFromAppBarItems } from "./menuActionItems";
import { useToolbarLayout } from "./useToolbarLayout";

function Action({ action }: { readonly action: AppBarAction }) {
  const tint =
    action.tintColorClassName === "accent-danger-foreground"
      ? "#ff969f"
      : action.tintColorClassName === "accent-warning-foreground"
        ? "#ffcf80"
        : action.icon === "checkmark.circle" || action.selected
          ? "#a7e7c9"
          : "#f6f5fb";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel}
      accessibilityState={{
        selected: action.selected ?? false,
        disabled: action.disabled ?? false,
      }}
      disabled={action.disabled}
      onPress={action.onPress}
      style={{
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
        opacity: action.disabled ? 0.55 : 1,
      }}
      android_ripple={{ color: "#ffffff26", borderless: true }}
    >
      <SymbolView name={action.icon} size={22} tintColor={tint} />
    </Pressable>
  );
}

export function AndroidThreadBar(props: {
  readonly title: string;
  readonly subtitle: string | null | undefined;
  readonly project: NonNullable<AppBarProps["androidProjectMenu"]>;
  readonly actions: readonly AppBarAction[];
  readonly menus: readonly AppBarMenu[];
  readonly onBack: (() => void) | undefined;
}) {
  const focused = useIsFocused();
  const gt = useGT();
  const { paddingTop } = useToolbarLayout();
  const { project } = props;
  return (
    <View
      style={{
        paddingTop,
        paddingBottom: 14,
        backgroundColor: "#201b32",
        experimental_backgroundImage: "linear-gradient(115deg, #342558, #201b32 75%)",
      }}
    >
      {focused ? <StatusBar barStyle="light-content" /> : null}
      <View className="flex-row items-center" style={{ paddingHorizontal: 4 }}>
        {props.onBack ? (
          <Action
            action={{
              accessibilityLabel: gt`Navigate up`,
              icon: "arrow.left",
              onPress: props.onBack,
            }}
          />
        ) : null}
        <AndroidAnchoredMenu
          style={{ flex: 1 }}
          title={project.title}
          actions={menuActionsFromAppBarItems(project.items)}
          onPressAction={({ nativeEvent }) => selectMenuItem(project.items, nativeEvent.event)}
        >
          {(open) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={project.title}
              onPress={open}
              className="flex-row items-center gap-1"
              style={{ minHeight: 48 }}
            >
              <Text
                numberOfLines={1}
                className="shrink text-sm font-semibold"
                style={{ color: "#e2d1ff" }}
              >
                {project.title}
              </Text>
              <SymbolView name="chevron.down" size={15} tintColor="#e2d1ff" />
            </Pressable>
          )}
        </AndroidAnchoredMenu>
        {props.actions.map((action) => (
          <Action key={action.accessibilityLabel} action={action} />
        ))}
        {props.menus.map((menu) => (
          <AndroidAnchoredMenu
            key={menu.title}
            title={menu.title}
            actions={menuActionsFromAppBarItems(menu.items)}
            onPressAction={({ nativeEvent }) => selectMenuItem(menu.items, nativeEvent.event)}
          >
            {(open) => (
              <Action action={{ accessibilityLabel: menu.title, icon: menu.icon, onPress: open }} />
            )}
          </AndroidAnchoredMenu>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        style={{ paddingHorizontal: 17, minHeight: 44, justifyContent: "center" }}
        onPress={() =>
          Alert.alert(
            project.title,
            [props.title, props.subtitle].filter(Boolean).join("\n\n"),
            undefined,
            { cancelable: true },
          )
        }
      >
        <Text
          numberOfLines={2}
          className="text-xl font-bold"
          style={{ color: "#f6f5fb", letterSpacing: -0.5 }}
        >
          {props.title}
        </Text>
        {project.status ? (
          <Text className="text-xs" style={{ color: "#e2d1ff" }}>
            {project.status}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}
