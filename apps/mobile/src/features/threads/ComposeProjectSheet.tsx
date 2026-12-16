import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, {
  cancelAnimation,
  clamp,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function ComposeProjectSheet({ children }: { children: ReactNode }) {
  const gt = useGT();
  const navigation = useNavigation();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [full, setFull] = useState(height - insets.top);
  const compact = Math.min(full, Math.max(320, height * 0.5));
  const [expanded, setExpanded] = useState(false);
  const progress = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const travel = full - compact;
  const isExpanded = travel > 0 && expanded;
  const style = useAnimatedStyle(() => ({ height: compact + travel * progress.value }));
  const resize = (open: boolean) => {
    setExpanded(open);
    progress.set(withTiming(open ? 1 : 0));
  };
  const drag = usePanGesture({
    enabled: travel > 0,
    activeOffsetY: [-6, 6],
    onActivate: () => {
      cancelAnimation(progress);
      dragStart.set(progress.value);
    },
    onUpdate: ({ translationY }) => {
      if (travel > 0) progress.set(clamp(dragStart.value - translationY / travel, 0, 1));
    },
    onDeactivate: ({ velocityY, canceled }) => {
      const open = Math.abs(velocityY) > 500 ? velocityY < 0 : progress.value > 0.5;
      runOnJS(resize)(canceled ? expanded : open);
    },
  });

  return (
    <KeyboardAvoidingView
      behavior="padding"
      className="flex-1 bg-black/50"
      style={{ paddingTop: insets.top }}
    >
      <Pressable
        className="absolute inset-0"
        accessibilityRole="button"
        accessibilityLabel={gt`Close`}
        onPress={() => {
          if (navigation.canGoBack()) navigation.goBack();
        }}
      />
      <View
        className="flex-1 justify-end"
        pointerEvents="box-none"
        onLayout={(event) => setFull(event.nativeEvent.layout.height)}
      >
        <Animated.View
          className="max-h-full w-full max-w-[720px] self-center overflow-hidden rounded-t-[28px] bg-header"
          style={style}
        >
          <GestureDetector gesture={drag}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isExpanded ? gt`Show less` : gt`Show more`}
              disabled={travel <= 0}
              accessibilityState={{ expanded: isExpanded }}
              onPress={() => resize(!expanded)}
              className="h-11 items-center justify-center"
            >
              <View className="h-1 w-10 rounded-full bg-header-foreground/40" />
            </Pressable>
          </GestureDetector>
          {children}
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  );
}
