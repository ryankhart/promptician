import { Platform } from "react-native";
import { useState } from "react";
import { useGT } from "gt-react-native";
import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import {
  draftCitationRanges,
  parseAssistantCitationHref,
} from "@t3tools/shared/assistantCitations";
import { AssistantCitationSheet } from "../components/AssistantCitationSheet";
import { copyTextWithHaptic } from "../lib/copyTextWithHaptic";
import type { SelectableMarkdownTextProps } from "./SelectableMarkdownText.types";

import { MobileEnrichedMarkdownText } from "./EnrichedMarkdownText";
import { themeColorWithAlpha } from "../lib/mobileTheme";
import { useUniwindTheme } from "../lib/useUniwindTheme";

export type {
  MarkdownFileContextMenu,
  MarkdownFileContextMenuAction,
  MarkdownImageRenderer,
  MarkdownImageRequest,
  MarkdownImageSourceResolver,
  MarkdownLinkCustomization,
  NativeMarkdownTextStyle,
  SelectableMarkdownSkill,
} from "./SelectableMarkdownText.types";

export function SelectableMarkdownText(props: SelectableMarkdownTextProps) {
  const [citation, setCitation] = useState<AssistantCitation | null>(null);
  const gt = useGT();
  const hasCitations = props.markdown.includes("t3-citation:");
  const theme = useUniwindTheme();
  const [shown, setShown] = useState<{ markdown: string; text: string } | null>(null);
  const hasDraft = Boolean(props.draftCitations?.length);
  const merged =
    hasDraft && shown?.markdown === props.markdown
      ? draftCitationRanges(shown.text, props.draftCitations ?? [])
      : [];
  const selectionColor = themeColorWithAlpha(theme["--color-focus"], 0.32);
  const selectionHandleColor = theme["--color-focus"];
  const textStyle =
    Platform.OS === "android"
      ? { selectionColor, selectionHandleColor, ...props.textStyle }
      : props.textStyle;
  return (
    <>
      <MobileEnrichedMarkdownText
        {...props}
        textStyle={textStyle}
        onRenderedTextChange={
          hasDraft || props.onRenderedTextChange
            ? (event) => {
                const { text } = event;
                setShown((previous) =>
                  previous?.markdown === props.markdown && previous.text === text
                    ? previous
                    : { markdown: props.markdown, text },
                );
                props.onRenderedTextChange?.(event);
              }
            : undefined
        }
        highlights={
          merged.length
            ? [
                ...merged.map((range) => ({
                  ...range,
                  color: themeColorWithAlpha(theme["--color-focus"], 0.22),
                  borderRadius: 3,
                })),
                ...(props.highlights ?? []),
              ]
            : props.highlights
        }
        onLinkPress={
          hasCitations
            ? (href) => {
                const quote = parseAssistantCitationHref(href);
                if (quote) setCitation(quote);
                else props.onLinkPress?.(href);
              }
            : props.onLinkPress
        }
        fileContextMenu={
          hasCitations
            ? (href) =>
                parseAssistantCitationHref(href)
                  ? {
                      title: gt`Assistant quote`,
                      actions: [
                        { id: "open-quote", title: gt`Open quote` },
                        { id: "copy-quote", title: gt`Copy quote` },
                      ],
                    }
                  : props.fileContextMenu?.(href)
            : props.fileContextMenu
        }
        onFileContextMenuAction={
          hasCitations
            ? (href, actionId) => {
                const quote = parseAssistantCitationHref(href);
                if (quote) {
                  if (actionId === "open-quote") setCitation(quote);
                  else if (actionId === "copy-quote") copyTextWithHaptic(quote.text);
                } else props.onFileContextMenuAction?.(href, actionId);
              }
            : props.onFileContextMenuAction
        }
      />
      {citation ? (
        <AssistantCitationSheet citation={citation} onClose={() => setCitation(null)} />
      ) : null}
    </>
  );
}
