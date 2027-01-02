import { readAloudShownText } from "@t3tools/shared/read-aloud";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react-native";
import { I18nManager, Platform, View, type ViewInstance } from "react-native";
import type {
  HighlightLayoutEvent,
  RenderedTextChangeEvent,
  TextHighlight,
} from "react-native-enriched-markdown";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { SelectableMarkdownText } from "../../native/SelectableMarkdownText";
import type { SelectableMarkdownTextProps } from "../../native/SelectableMarkdownText.types";
import { alertReadAloudError, useReadAloudHighlight } from "./ReadAloudButton";
import { useReadAloudSettings } from "./useReadAloudSettings";
import { followReadAloud } from "./readAloudFollow";
import { readAloudSelectionSource, readAloudTapSource } from "./readAloudTap";
import { warmDirectEdge } from "./directEdge";
import { readAloudController } from "./playback";

/** The web's `--read-aloud-block` and `--read-aloud-word`: its info blue at these strengths. */
const READ_ALOUD_TINT = {
  light: { block: "rgba(59, 130, 246, 0.09)", word: "rgba(59, 130, 246, 0.32)" },
  dark: { block: "rgba(59, 130, 246, 0.22)", word: "rgba(59, 130, 246, 0.55)" },
};
const NO_HIGHLIGHTS: ReadonlyArray<TextHighlight> = [];

// Built on the first word read in a view, not for every reply on screen, and kept per render.
const locators = new WeakMap<
  RenderedTextChangeEvent,
  {
    readonly markdown: string;
    readonly math: boolean;
    readonly locate: ReturnType<typeof readAloudShownText>;
  }
>();
function locator(markdown: string, shown: RenderedTextChangeEvent, math: boolean) {
  const cached = locators.get(shown);
  if (cached?.markdown === markdown && cached.math === math) return cached.locate;
  const locate = readAloudShownText(markdown, shown.text, { math });
  locators.set(shown, { markdown, math, locate });
  return locate;
}

/**
 * A reply read aloud can read: tints what is read and keeps it in view; a tap reads from a word,
 * and a finished (`readable`) reply reads from a selection. `readAloud.markdown` is all the text
 * read, which can be more than this view shows.
 */
export function ReadAloudMarkdownText(
  props: SelectableMarkdownTextProps & {
    readonly readAloud: {
      readonly id: string;
      readonly markdown: string;
      readonly rawReply: string;
      readonly readable: boolean;
    };
  },
) {
  const { readAloud, ...markdownProps } = props;
  const settings = useReadAloudSettings();
  const warmTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelWarm = () => clearTimeout(warmTimer.current);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel the connection timer when the reply leaves the list.
  useEffect(() => () => clearTimeout(warmTimer.current), []);
  const highlight = useReadAloudHighlight(readAloud.id);
  const reading = useSyncExternalStore(readAloudController.subscribe, () =>
    readAloudController.isReading(readAloud.id),
  );
  const gt = useGT();
  const { themeAppearance, mathRenderingEnabled: math } = useAppearancePreferences();
  const [shown, setShown] = useState<RenderedTextChangeEvent | null>(null);
  const container = useRef<ViewInstance>(null);
  const ranges = highlight && shown ? locator(readAloud.markdown, shown, math)(highlight) : null;
  // Keep the primary range last so Follow Along still measures the same block.
  const opaque = shown?.blocks.find(
    (block) =>
      block.kind !== "text" &&
      ranges?.word &&
      ranges.word.start < block.end &&
      ranges.word.end > block.start,
  );
  const tint = READ_ALOUD_TINT[themeAppearance === "dark" ? "dark" : "light"];
  const tableCue = opaque?.kind === "table" && highlight?.targets?.length;
  const tableTint =
    themeAppearance === "dark" ? "rgba(59, 130, 246, 0.28)" : "rgba(59, 130, 246, 0.16)";
  const highlights = ranges
    ? [
        ...(highlight?.targets?.slice(1).flatMap((target) => {
          const extra = shown && locator(readAloud.markdown, shown, math)(target);
          const range = extra?.word ?? extra?.block;
          const table =
            range &&
            shown?.blocks.some(
              (block) =>
                block.kind === "table" && range.start < block.end && range.end > block.start,
            );
          return range ? [{ ...range, color: table ? tableTint : tint.word, borderRadius: 4 }] : [];
        }) ?? []),
        ...(tableCue && ranges.word
          ? [{ ...ranges.word, color: tableTint, borderRadius: 4 }]
          : ranges.block
            ? [{ ...ranges.block, color: tint.block, borderRadius: 4 }]
            : []),
        ...(ranges.word && !opaque
          ? [{ ...ranges.word, color: tint.word, borderRadius: 4, padding: 1 }]
          : []),
      ]
    : NO_HIGHLIGHTS;
  const onHighlightLayout = ({ highlights: rects }: HighlightLayoutEvent) => {
    if (!highlights.length) return;
    const target = rects.at(-1);
    if (!target) return;
    container.current?.measureInWindow((_x, y, width) =>
      followReadAloud(
        readAloud.id,
        { top: y + target.y, height: target.height },
        (I18nManager.isRTL ? width - target.x - target.width / 2 : target.x + target.width / 2) /
          Math.max(1, width),
      ),
    );
  };
  return (
    <View
      ref={container}
      {...(settings.provider === "edge" && readAloud.readable && Platform.OS === "android"
        ? {
            onTouchStart: () => {
              cancelWarm();
              warmTimer.current = setTimeout(warmDirectEdge, 320);
            },
            onTouchMove: cancelWarm,
            onTouchCancel: cancelWarm,
            onTouchEnd: cancelWarm,
          }
        : {})}
      collapsable={false}
      style={{ flexShrink: 1, minWidth: 0 }}
    >
      <SelectableMarkdownText
        {...markdownProps}
        highlights={highlights}
        // Only while the reply is read, so taps elsewhere keep their native behavior.
        onTextPress={
          reading && shown
            ? (tap) => {
                const place = readAloudTapSource(readAloud.markdown, shown, tap, { math });
                const moved = !place
                  ? null
                  : place.word
                    ? readAloudController.seek(readAloud.id, place.from)
                    : readAloudController.jump(readAloud.id, place.from);
                void moved?.then(() => alertReadAloudError(readAloud.id, gt`Could not read aloud`));
              }
            : undefined
        }
        onReadFromSelection={
          readAloud.readable && settings.provider !== "off" && shown
            ? (selection) => {
                const from = readAloudSelectionSource(readAloud.markdown, shown, selection, {
                  math,
                });
                void readAloudController
                  .start(
                    readAloud.id,
                    readAloud.rawReply,
                    settings,
                    from ?? undefined,
                    from !== null,
                    undefined,
                    { windowsDrivePaths: markdownProps.windowsDrivePaths },
                  )
                  .then(() => alertReadAloudError(readAloud.id, gt`Could not read aloud`));
              }
            : undefined
        }
        onRenderedTextChange={setShown}
        onHighlightLayout={onHighlightLayout}
      />
    </View>
  );
}
