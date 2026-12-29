import * as Haptics from "expo-haptics";
import { useGT } from "gt-react-native";
import { Platform, Pressable, View } from "react-native";
import { useResolveClassNames } from "uniwind";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { cn } from "../../lib/cn";
import { LiveVoiceWaveGlyph } from "./LiveVoiceIcons";

/** In-app composer button to launch or expand GPT-Live for the current thread. */
export function ComposerLiveVoiceButton(props: {
  readonly size?: "regular" | "large";
  readonly active?: boolean;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  const gt = useGT();
  const { scale } = useAndroidControlSizing();
  const iconStyle = useResolveClassNames("text-icon");
  const active = props.active === true;
  const loading = props.loading === true;
  const large = props.size === "large";
  const iconSize = Math.round((large ? 22 : 19) * scale);
  const iconColor = active
    ? "#06211B"
    : typeof iconStyle.color === "string"
      ? iconStyle.color
      : "#64748B";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        active
          ? gt`Open live voice focus view`
          : loading
            ? gt`Starting live voice`
            : gt`Start live voice`
      }
      accessibilityState={{ busy: loading, disabled: props.disabled && !loading, selected: active }}
      disabled={props.disabled || loading}
      onPress={() => {
        void Haptics.selectionAsync();
        props.onPress();
      }}
      className={cn(
        Platform.OS === "android" && !large ? "mr-0.5 h-[44px] w-[40px]" : "size-[44px]",
        "shrink-0 items-center justify-center",
        !props.disabled && !loading && "active:opacity-70",
      )}
      style={{ opacity: props.disabled && !loading ? 0.38 : 1 }}
    >
      <View
        className="items-center justify-center rounded-full"
        style={
          active
            ? {
                width:
                  Platform.OS === "android" && !large ? 36 : Math.round((large ? 36 : 30) * scale),
                height:
                  Platform.OS === "android" && !large ? 36 : Math.round((large ? 36 : 30) * scale),
                backgroundColor: "#34D399",
              }
            : undefined
        }
      >
        {loading ? (
          <AppActivityIndicator size="small" colorClassName="accent-icon-muted" />
        ) : (
          <LiveVoiceWaveGlyph color={iconColor} size={iconSize} />
        )}
      </View>
    </Pressable>
  );
}
