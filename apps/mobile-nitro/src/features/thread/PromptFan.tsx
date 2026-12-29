import {
  createPromptRail,
  RAIL_WIDTH,
  RAIL_PITCH,
  type RailDisplay,
  type RailPrompt,
} from "@t3tools/client-runtime/prompt-rail";
import { walkPromptFan } from "@t3tools/shared/promptNavigation";
import { useAtomValue } from "@effect/atom-react";
import type { KeyboardInsetView } from "app-t3uikit";
import { Platform } from "nitro-ui-core";
import { msg } from "gt-i18n";
import {
  GestureRecognizerState,
  PanGestureRecognizer,
  LongPressGestureRecognizer,
  type ViewRef,
  Text,
  View,
} from "nitro-ui-renderer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMessages } from "../../i18n/messages.ts";
import { preferencesAtom } from "../../state/preferences.ts";
import { useTheme } from "../../ui/theme.ts";
import { impactHaptic } from "../../ui/uikit.ts";

type Choice = { text: string; commit: () => void };
export function PromptFan(props: {
  promptStep: { current: ((step: number) => void) | null };
  inset: { readonly current: KeyboardInsetView | null };
  choices: () => {
    prompts: RailPrompt[];
    jumpTo: (key: string) => void;
    step: (step: number) => Choice | null;
  };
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
    ref.current = (step) => handlers.current.choices().step(step)?.commit();
    return () => {
      ref.current = null;
    };
  }, [props.promptStep]);
  const [gestures] = useState(() => {
    const pan = new PanGestureRecognizer();
    let choices: ReturnType<typeof props.choices>["step"] | null = null;
    let step = 0;
    let picked: Choice | null = null;
    pan.gestureRecognizerShouldBegin = (gesture, view) => {
      const { x, y } = gesture.velocity(view);
      return Math.abs(y) > Math.abs(x);
    };
    pan.onPan = (gesture, view) => {
      if (gesture.state === GestureRecognizerState.Began) {
        choices = handlers.current.choices().step;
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
  if (Platform.OS === "android")
    return <AndroidRail inset={props.inset} choices={props.choices} left={left} />;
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
          width: 12,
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

type Rail = ReturnType<typeof createPromptRail>;
function AndroidRail({
  left,
  inset,
  choices,
}: Pick<Parameters<typeof PromptFan>[0], "inset" | "choices"> & { left: boolean }) {
  const theme = useTheme();
  const m = useMessages();
  const [display, setDisplay] = useState<RailDisplay | null>(null);
  const latest = useRef(choices);
  const strip = useRef<ViewRef>(null);
  useLayoutEffect(() => {
    latest.current = choices;
  });
  const railRef = useRef<Rail | null>(null);
  useEffect(() => {
    let frame: number | undefined;
    const rail = createPromptRail({
      read: () => latest.current().prompts,
      jump: (prompt) => {
        if (prompt) latest.current().jumpTo(prompt.key);
        else inset.current?.scrollToNewest();
      },
      tick: impactHaptic,
      render(next) {
        if (frame !== undefined) cancelAnimationFrame(frame);
        if (next) {
          if (strip.current) strip.current.opacity = 1;
          setDisplay(next);
          return;
        }
        let start: number | undefined;
        const fade = (time: number) => {
          start ??= time;
          const opacity = Math.max(0, 1 - (time - start) / 160);
          if (strip.current) strip.current.opacity = opacity;
          if (opacity > 0) frame = requestAnimationFrame(fade);
          else setDisplay(null);
        };
        frame = requestAnimationFrame(fade);
      },
    });
    railRef.current = rail;
    const host = inset.current;
    host?.setOnPromptScroll((first, end, bottom) => {
      if (first < 0) rail.setBottom(bottom);
      else rail.scroll({ first, end, bottom }, true);
    });
    return () => {
      host?.setOnPromptScroll(undefined);
      if (frame !== undefined) cancelAnimationFrame(frame);
      railRef.current = null;
      rail.dispose();
    };
  }, [inset]);
  if (!display) return null;
  const side = left ? { left: 0 } : { right: 0 };
  return (
    <>
      <View
        ref={strip}
        layout={{ position: "absolute", ...side, bottom: display.bottom + 12, width: RAIL_WIDTH }}
        style={{ background: theme.card, cornerRadius: 12 }}
      >
        {Array.from({ length: display.count + 1 }, (_, i) => (
          <Dot
            key={i}
            railRef={railRef}
            slot={i}
            current={display.slot === i}
            end={display.count === i}
          />
        ))}
      </View>
      {display.preview !== null ? (
        <View
          layout={{
            position: "absolute",
            ...(left ? { left: 40 } : { right: 40 }),
            bottom: display.bottom + 12 + (display.count - display.slot) * RAIL_PITCH,
            width: "68%",
            maxWidth: 260,
            padding: 10,
          }}
          style={{ background: theme.card, cornerRadius: 12 }}
        >
          <Text color={theme.foreground} fontSize={14} numberOfLines={2}>
            {display.slot === display.count
              ? m(msg("Jump to bottom"))
              : display.preview || m(msg("Attachment"))}
          </Text>
        </View>
      ) : null}
    </>
  );
}
function Dot({
  railRef,
  slot,
  current,
  end,
}: {
  railRef: { current: Rail | null };
  slot: number;
  current: boolean;
  end: boolean;
}) {
  const theme = useTheme();
  const [gestures] = useState(() => {
    const y = (slot + 0.5) * RAIL_PITCH;
    const press = new LongPressGestureRecognizer();
    press.minimumPressDuration = 0;
    let panning = false;
    press.onLongPress = (gesture) => {
      if (gesture.state === GestureRecognizerState.Began) {
        panning = false;
        railRef.current?.press(y);
      } else if (!panning && gesture.state === GestureRecognizerState.Ended) {
        railRef.current?.release(y);
      } else if (!panning && gesture.state === GestureRecognizerState.Cancelled) {
        railRef.current?.release();
      }
    };
    const pan = new PanGestureRecognizer();
    pan.gestureRecognizerShouldBegin = (gesture, view) => {
      const v = gesture.velocity(view);
      return Math.abs(v.y) > Math.abs(v.x);
    };
    pan.onPan = (gesture, view) => {
      if (gesture.state === GestureRecognizerState.Began) panning = true;
      if (
        gesture.state === GestureRecognizerState.Began ||
        gesture.state === GestureRecognizerState.Changed
      )
        railRef.current?.move(
          y + gesture.translation(view).y,
          gesture.state === GestureRecognizerState.Began,
        );
      else railRef.current?.release();
    };
    return [press, pan];
  });
  return (
    <View
      gestureRecognizers={gestures}
      layout={{
        width: RAIL_WIDTH,
        height: RAIL_PITCH,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        layout={{ width: end ? 10 : current ? 9 : 4, height: end ? 4 : current ? 9 : 4 }}
        style={{ background: current ? theme.primary : theme.secondary, cornerRadius: 5 }}
      />
    </View>
  );
}
