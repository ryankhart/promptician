import {
  ASSISTANT_CITATION_MAX_COMMENT_LENGTH,
  type AssistantCitation,
} from "@t3tools/contracts/assistantCitations";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useId, useRef, useState } from "react";
import { T, useGT, useMessages } from "gt-react-native";
import { Keyboard, Platform, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOpenLinkedThread } from "../features/threads/useOpenLinkedThread";
import { requestThreadMessageJump } from "@t3tools/client-runtime/thread-message-jump";
import {
  ComposerDictationCancelAction,
  ComposerDictationError,
  ComposerDictationPrimaryAction,
  ComposerDictationStatus,
} from "../features/voice-input/ComposerDictationControl";
import { cancelDictation } from "../features/voice-input/VoiceInputProvider";
import { useVoiceInputController } from "../features/voice-input/useVoiceInputController";
import { resolveVoiceComposerPresentation } from "../features/voice-input/voiceInputPresentation";
import { copyTextWithHaptic } from "../lib/copyTextWithHaptic";
import { AppText as Text } from "./ui/AppText";
import { ListActionRow } from "./ui/ListActionRow";
import { ListSection } from "./ui/ListSection";
import { Sheet } from "./ui/Sheet";

const CONTEXT_CHARS = 80;

function contextBefore(prefix: string) {
  const flat = prefix.replace(/\s+/g, " ");
  if (flat.length <= CONTEXT_CHARS) return flat.trimStart();
  const cut = flat.slice(-CONTEXT_CHARS);
  // A space only at the quote's edge marks no partial word to drop.
  const start = cut.indexOf(" ") + 1;
  return `…${cut.slice(start < cut.length ? start : 0)}`;
}

function contextAfter(suffix: string) {
  const flat = suffix.replace(/\s+/g, " ");
  if (flat.length <= CONTEXT_CHARS) return flat.trimEnd();
  const cut = flat.slice(0, CONTEXT_CHARS);
  const end = cut.lastIndexOf(" ");
  return `${cut.slice(0, end > 0 ? end : -1)}…`;
}

export function AssistantCitationSheet(props: {
  readonly citation: AssistantCitation;
  readonly dictate?: boolean;
  readonly onClose: () => void;
  readonly onRemove?: () => void;
  readonly onCommentChange?: (comment: string) => void;
  readonly canChangeComment?: (comment: string) => boolean;
}) {
  const gt = useGT();
  const openLinkedThread = useOpenLinkedThread();
  const insets = useSafeAreaInsets();
  const citation = props.citation;
  const [comment, setComment] = useState(citation.comment ?? "");
  const draft = useRef(comment);
  function updateComment(text: string) {
    draft.current = text;
    setComment(text);
  }
  const [selection, setSelection] = useState({ start: comment.length, end: comment.length });
  const id = useId();
  const ownerKey = props.onCommentChange ? `quote-comment:${id}` : null;
  const label = gt`Comment on quote`;
  const voice = useVoiceInputController({
    ownerKey,
    label,
    selection,
    readDraftMessage: () => draft.current,
    onChangeDraftMessage: updateComment,
    onChangeSelection: setSelection,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A dismissed quote has no persistent draft to receive a pending transcript.
  useEffect(
    () => () => {
      if (ownerKey) cancelDictation(ownerKey);
    },
    [ownerKey],
  );
  const start = voice.start;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Wait for the sheet to register its microphone owner before starting.
  useEffect(() => {
    if (!props.dictate) return;
    const frame = requestAnimationFrame(start);
    return () => cancelAnimationFrame(frame);
  }, [props.dictate, start]);
  const finish = () => {
    voice.finishAndSubmit(() => {
      const text = draft.current;
      if (
        !text.trim() ||
        text.length > ASSISTANT_CITATION_MAX_COMMENT_LENGTH ||
        props.canChangeComment?.(text) === false
      )
        return;
      props.onCommentChange?.(text);
      props.onClose();
    });
  };
  const presentation = resolveVoiceComposerPresentation(
    voice.state,
    useMessages(),
    false,
    false,
    voice.elapsedSeconds,
  );
  const commentChanged = comment.trim() !== (citation.comment ?? "");
  const overLimit = comment.length > ASSISTANT_CITATION_MAX_COMMENT_LENGTH;
  const commentTooLong =
    overLimit || (commentChanged && props.canChangeComment?.(comment) === false);
  const cannotClose = commentTooLong || voice.isBusy;
  const close = () => {
    if (cannotClose) return;
    if (props.onCommentChange && commentChanged) {
      props.onCommentChange(comment);
    }
    props.onClose();
  };
  return (
    <Sheet
      title={gt({ context: "noun, a quoted passage" })`Quote`}
      onClose={close}
      dismissDisabled={cannotClose}
    >
      <ScrollView
        contentInsetAdjustmentBehavior={Platform.OS === "ios" ? "automatic" : "never"}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          gap: 24,
          paddingBottom: Math.max(20, insets.bottom),
        }}
      >
        <View className="flex-row gap-3 rounded-2xl bg-grouped-card p-4">
          <View className="w-1 rounded-full bg-primary" />
          <Text selectable textRole="body" className="min-w-0 flex-1 text-foreground-muted">
            {contextBefore(citation.prefix)}
            <Text className="font-t3-medium text-foreground">{citation.text}</Text>
            {contextAfter(citation.suffix)}
          </Text>
        </View>
        {props.onCommentChange ? (
          <ListSection title={gt({ context: "noun" })`Comment`}>
            <TextInput
              accessibilityLabel={label}
              placeholder={gt`Add an optional comment…`}
              placeholderTextColorClassName="accent-foreground-muted"
              multiline
              maxLength={overLimit ? undefined : ASSISTANT_CITATION_MAX_COMMENT_LENGTH}
              selection={selection}
              onSelectionChange={({ nativeEvent }) => setSelection(nativeEvent.selection)}
              readOnly={voice.freezesEditor}
              value={comment}
              onChangeText={updateComment}
              className="min-h-12 px-4 pt-3 text-base text-foreground"
              style={{ textAlignVertical: "top" }}
            />
            <View className="h-12 flex-row items-center justify-end px-1 pb-1">
              {voice.isBusy ? (
                <>
                  <ComposerDictationCancelAction
                    presentation={presentation}
                    onCancel={voice.cancel}
                  />
                  <ComposerDictationStatus
                    audioLevels={voice.audioLevels}
                    elapsedSeconds={voice.elapsedSeconds}
                    phase={voice.state.phase}
                    presentation={presentation}
                  />
                </>
              ) : null}
              <ComposerDictationPrimaryAction
                state={voice.state}
                presentation={presentation}
                isAvailable={voice.isAvailable}
                onStart={() => {
                  if (Platform.OS === "android") Keyboard.dismiss();
                  voice.start();
                }}
                labelled={props.dictate === true}
                confirmLabel={gt`Done`}
                onConfirm={props.dictate ? finish : voice.stop}
                onCancel={voice.cancel}
              />
            </View>
            {props.dictate && !voice.isAvailable ? (
              <Text textRole="body" className="px-4 pb-3 text-foreground-muted">
                <T>Dictation unavailable</T>
              </Text>
            ) : null}
            <ComposerDictationError
              error={voice.state.phase === "error" ? voice.state.error : null}
              onDismiss={voice.cancel}
            />
            {commentTooLong ? (
              <Text textRole="body" className="px-4 pb-3 text-foreground-muted">
                <T>
                  This comment makes the message too long to send. Shorten it to save and close.
                </T>
              </Text>
            ) : null}
          </ListSection>
        ) : citation.comment ? (
          <ListSection title={gt({ context: "noun" })`Comment`}>
            <Text selectable textRole="body" className="px-4 py-3 text-foreground">
              {citation.comment}
            </Text>
          </ListSection>
        ) : null}
        <ListSection>
          <ListActionRow
            icon="arrow.up.right"
            label={gt`Go to message`}
            disabled={cannotClose}
            onPress={() => {
              if (cannotClose) return;
              close();
              requestThreadMessageJump(scopedThreadKey(citation), citation.messageId);
              openLinkedThread(citation);
            }}
          />
          <ListActionRow
            icon="doc.on.doc"
            label={gt`Copy quote`}
            onPress={() => copyTextWithHaptic(citation.text)}
          />
          {props.onRemove ? (
            <ListActionRow
              icon="trash"
              label={gt`Remove from draft`}
              disabled={voice.isBusy}
              tone="danger"
              onPress={props.onRemove}
            />
          ) : null}
        </ListSection>
      </ScrollView>
    </Sheet>
  );
}
