import { msg, useGT, useMessages } from "gt-react-native";
import { use, useMemo, useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import type { MarkdownStyle } from "react-native-enriched-markdown";
import { buildProseInlineDiff, type InlineDiffLine } from "@t3tools/shared/proseInlineDiff";

import { Menu } from "../components/ui/Menu";
import { CopyTextButton } from "../features/threads/CopyTextButton";
import { useMarkdownCodeHighlight } from "../features/threads/markdownCodeHighlightState";
import { copyTextWithHaptic } from "../lib/copyTextWithHaptic";
import { type HighlightScheme, withTokenStarts } from "../lib/highlights";
import { themeColorWithAlpha } from "../lib/mobileTheme";
import { CodeBlockFrame, CodeBlockHeaderButton } from "./CodeBlockFrame";
import { fencedCodeMarkdown } from "./codeBlockMarkdown";
import {
  MarkdownReplyStreamingContext,
  markDiffFenceWords,
  type DiffFenceToken,
} from "./diffFenceWordHighlights";
import type { NativeMarkdownTextStyle } from "./SelectableMarkdownText.types";

// Header names from enriched-markdown's CodeBlockLanguages.cpp that are not the fence capitalized.
const FENCE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  cc: "C++",
  cpp: "C++",
  cxx: "C++",
  cs: "C#",
  csharp: "C#",
  graphql: "GraphQL",
  objc: "Objective-C",
  objectivec: "Objective-C",
  php: "PHP",
  rb: "Ruby",
  scss: "SCSS",
  sql: "SQL",
  toml: "TOML",
  xml: "XML",
};

// Behind the changed words of a ```diff fence: GitHub's red and green, stronger in dark mode.
const DIFF_WORD_BACKGROUNDS = {
  light: { deletion: "rgba(244, 63, 94, 0.28)", addition: "rgba(16, 185, 129, 0.28)" },
  dark: { deletion: "rgba(244, 63, 94, 0.42)", addition: "rgba(16, 185, 129, 0.42)" },
} as const;

// Whole removed and added lines of a prose diff, matching the highlighter's diff colors.
const DIFF_LINE_COLORS = {
  light: { deletion: "rgb(225, 29, 72)", addition: "rgb(5, 150, 105)" },
  dark: { deletion: "rgb(251, 113, 133)", addition: "rgb(52, 211, 153)" },
} as const;

/** A prose diff with each replaced line merged: removed words struck through in red beside the added words in green. */
function proseDiffLineElements(
  lines: ReadonlyArray<InlineDiffLine>,
  scheme: HighlightScheme,
  textColor: string | undefined,
) {
  return lines.flatMap((line) => {
    const separator = line.key > 0 ? "\n" : "";
    if (line.kind !== "merged") {
      const color =
        line.kind === "deletion" || line.kind === "addition"
          ? DIFF_LINE_COLORS[scheme][line.kind]
          : undefined;
      return [
        separator,
        <Text
          key={line.key}
          style={color ? { color } : line.kind === "meta" ? { opacity: 0.6 } : undefined}
        >
          {line.text}
        </Text>,
      ];
    }
    return [
      separator,
      <Text key={line.key}>
        <Text style={{ opacity: 0.6 }}>{line.marker}</Text>
        {line.segments.map((segment) =>
          segment.kind === "same" ? (
            segment.text
          ) : (
            <Text
              key={segment.key}
              style={{
                color: textColor,
                backgroundColor: DIFF_WORD_BACKGROUNDS[scheme][segment.kind],
                textDecorationLine: segment.kind === "deletion" ? "line-through" : "none",
              }}
            >
              {segment.text}
            </Text>
          ),
        )}
      </Text>,
    ];
  });
}

// The native block's long-press menu, with its labels and iOS symbols.
const CODE_MENU_ACTIONS = [
  {
    id: "copy-code",
    title: msg({ context: "verb, copies the code" })`Copy`,
    image: "doc.on.doc",
  },
  { id: "copy-markdown", title: msg("Copy as Markdown"), image: "doc.text" },
];

/** A fence in a language enriched-markdown cannot colour, drawn like its native block. */
export function HighlightedCodeBlock(props: {
  readonly code: string;
  readonly fence: string;
  readonly language: string;
  /** False only while the library withholds an unclosed fence (`streamingAnimation`, which T3 never enables, so always true today); highlighting waits for it. */
  readonly complete: boolean;
  readonly scheme: HighlightScheme;
  readonly textStyle: NativeMarkdownTextStyle;
  readonly codeStyle: NonNullable<MarkdownStyle["codeBlock"]>;
}) {
  const { code, codeStyle, textStyle } = props;
  const gt = useGT();
  const resolve = useMessages();
  const [wrapped, setWrapped] = useState(false);
  const lines = useMarkdownCodeHighlight({
    code,
    language: props.language,
    theme: props.scheme,
    enabled: props.complete,
  });
  const fence = props.fence.toLowerCase();
  const replyStreaming = use(MarkdownReplyStreamingContext);
  const markChangedWords = props.language === "diff" && props.complete && !replyStreaming;
  const tokens = useMemo(
    () => (lines && markChangedWords ? markDiffFenceWords(code, lines) : lines),
    [code, lines, markChangedWords],
  );
  // A finished diff of a prose file (Markdown, text) shows each edit on one line.
  const proseLines = useMemo(
    () => (markChangedWords ? buildProseInlineDiff(code) : null),
    [code, markChangedWords],
  );
  const text = (
    // Not selectable: as in the native block, a long-press opens the copy menu instead.
    <Text
      style={{
        color: codeStyle.color,
        fontFamily: codeStyle.fontFamily,
        fontSize: codeStyle.fontSize,
        lineHeight: codeStyle.lineHeight,
      }}
    >
      {proseLines
        ? proseDiffLineElements(proseLines, props.scheme, codeStyle.color)
        : ((tokens ? withTokenStarts<DiffFenceToken>(tokens) : undefined)?.flatMap(
            (line, lineIndex) => {
              const separator = lineIndex > 0 ? "\n" : "";
              return [
                separator,
                ...line.map(({ token, start }) => {
                  return (
                    <Text
                      key={start}
                      style={
                        token.diffWord
                          ? {
                              // Plain text color on the stronger background, as on desktop.
                              color: codeStyle.color,
                              backgroundColor: DIFF_WORD_BACKGROUNDS[props.scheme][token.diffWord],
                            }
                          : token.color
                            ? { color: token.color }
                            : undefined
                      }
                    >
                      {token.content}
                    </Text>
                  );
                }),
              ];
            },
          ) ?? code)}
    </Text>
  );
  // Inside the scroller: on iOS an ancestor JS responder disables a ScrollView's panning.
  const content = (
    <Menu
      shouldOpenOnLongPress
      actions={CODE_MENU_ACTIONS.map((action) => ({ ...action, title: resolve(action.title) }))}
      style={{ flexGrow: 1 }}
      onPressAction={({ nativeEvent }) => {
        copyTextWithHaptic(
          nativeEvent.event === "copy-markdown" ? fencedCodeMarkdown(code, props.fence) : code,
        );
      }}
    >
      <Pressable style={{ padding: codeStyle.padding }}>{text}</Pressable>
    </Menu>
  );
  return (
    <CodeBlockFrame
      label={FENCE_DISPLAY_NAMES[fence] ?? fence.charAt(0).toUpperCase() + fence.slice(1)}
      textStyle={textStyle}
      actions={
        <>
          <CodeBlockHeaderButton
            icon="text.alignleft"
            label={wrapped ? gt`Disable line wrap` : gt`Wrap lines`}
            textStyle={textStyle}
            active={wrapped}
            onPress={() => setWrapped((value) => !value)}
          />
          <CopyTextButton
            accessibilityLabel={gt`Copy code`}
            text={code}
            buttonSize={18}
            iconSize={14}
            tintColor={themeColorWithAlpha(textStyle.codeColor, 0.6)}
            copiedTintColor={textStyle.codeColor}
          />
        </>
      }
    >
      {wrapped ? (
        content
      ) : (
        <ScrollView
          horizontal
          // As in the thread feed: with the keyboard open, the first long-press reaches the copy menu.
          keyboardShouldPersistTaps="always"
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {content}
        </ScrollView>
      )}
    </CodeBlockFrame>
  );
}
