import { ANDROID_PROMPT_FAN_WIDTH, walkPromptFan } from "@t3tools/shared/promptNavigation";
import { useAtomValue } from "@effect/atom-react";
import type { KeyboardInsetView } from "app-t3uikit";
import { Platform } from "nitro-ui-core";
import { msg } from "gt-i18n";
import { GestureRecognizerState, PanGestureRecognizer, Text, View } from "nitro-ui-renderer";
import { useLayoutEffect, useRef, useState } from "react";
import { useMessages } from "../../i18n/messages.ts";
import { preferencesAtom } from "../../state/preferences.ts";
import { useTheme } from "../../ui/theme.ts";
import { impactHaptic } from "../../ui/uikit.ts";

type Choice = { text: string; commit: () => void };
export function PromptFan(props: {
  promptStep: { current: ((step: number) => void) | null };
  inset: { readonly current: KeyboardInsetView | null };
  choices: () => (step: number) => Choice | null;
}) {
  const left = useAtomValue(preferencesAtom, (p) => p.promptFanLeft);
  const theme = useTheme();
  const m = useMessages();
  const [selection, setSelection] = useState<{ step: number; text: string } | null>(null);
  const handlers = useRef(props);
  useLayoutEffect(() => {
    handlers.current = props;
  });
  useLayoutEffect(() => {
    const ref = props.promptStep;
    ref.current = (step) => handlers.current.choices()(step)?.commit();
    return () => {
      ref.current = null;
    };
  }, [props.promptStep]);
  const [gestures] = useState(() => {
    const pan = new PanGestureRecognizer();
    let choices: ReturnType<typeof props.choices> | null = null;
    let step = 0;
    let picked: Choice | null = null;
    pan.gestureRecognizerShouldBegin = (gesture, view) => {
      const { x, y } = gesture.velocity(view);
      return Math.abs(y) > Math.abs(x);
    };
    pan.onPan = (gesture, view) => {
      if (gesture.state === GestureRecognizerState.Began) {
        choices = handlers.current.choices();
        step = 0;
        picked = null;
      }
      if (
        gesture.state === GestureRecognizerState.Ended ||
        gesture.state === GestureRecognizerState.Failed ||
        gesture.state === GestureRecognizerState.Cancelled
      ) {
        if (gesture.state === GestureRecognizerState.Ended) picked?.commit();
        choices = null;
        picked = null;
        setSelection(null);
        return;
      }
      if (!choices) return;
      const resolve = choices;
      walkPromptFan(step, gesture.translation(view).y, (next) => {
        if (next === step) return;
        const choice =
          next === 5
            ? {
                text: m(msg("Jump to bottom")),
                commit: () => handlers.current.inset.current?.scrollToNewest(),
              }
            : next === 0
              ? null
              : resolve(next);
        if (next !== 0 && !choice && step !== 5) return;
        if (step !== next && (choice || picked)) impactHaptic();
        step = choice ? next : 0;
        picked = choice;
        setSelection({ step, text: choice?.text ?? "" });
      });
    };
    return [pan];
  });
  const offset = Math.min(4, selection?.step ?? 0);
  const side = left ? { left: 0 } : { right: 0 };
  return (
    <>
      <View
        gestureRecognizers={gestures}
        layout={{
          position: "absolute",
          ...side,
          top: "50%",
          marginTop: -60,
          width: Platform.OS === "android" ? ANDROID_PROMPT_FAN_WIDTH : 12,
          height: 120,
        }}
      >
        {Array.from({ length: 9 }, (_, i) => {
          const d = Math.abs(i - 4 - offset);
          return (
            <View
              key={i}
              layout={{
                position: "absolute",
                ...side,
                top: 60 + (i - 4) * (selection ? 24 : 7),
                width: selection ? ([42, 28, 17, 11][d] ?? 7) : d ? 4 : 7,
                height: selection ? 2 : 1,
              }}
              style={{ background: d ? theme.secondary : theme.primary }}
            />
          );
        })}
      </View>
      {selection?.step ? (
        <View
          layout={{
            position: "absolute",
            ...(left ? { left: 50 } : { right: 50 }),
            top: "50%",
            marginTop: offset * 24 - 28,
            width: "68%",
            maxWidth: 260,
            padding: 12,
          }}
          style={{ background: theme.card, cornerRadius: 12 }}
        >
          <Text color={theme.primary} fontSize={12}>
            {selection.step === 5
              ? m(msg("Jump to bottom"))
              : selection.step < 0
                ? m(msg("Previous prompt"))
                : m(msg("Next prompt"))}
          </Text>
          {selection.step !== 5 ? (
            <Text color={theme.foreground} fontSize={14} numberOfLines={2}>
              {selection.text || m(msg("Attachment"))}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
