import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ActiveTurnComposerAction } from "@t3tools/client-runtime/state/composer-dispatch";

type Detached = ((followUp?: ActiveTurnComposerAction) => void) | undefined;
type ReleasedSend = {
  readonly draftKey: string;
  readonly followUp?: ActiveTurnComposerAction;
  readonly detached: Detached;
};

/**
 * Send ends dictation (or waits for its cleanup) and sends the draft once the transcript has
 * landed in it, even after the thread's screen has closed.
 */
export function useSendAfterDictation(props: {
  readonly draftKey: string;
  readonly blocked: boolean;
  readonly finishAndSubmit: (submit: () => void) => boolean;
  readonly onSubmit: (followUp?: ActiveTurnComposerAction) => void;
  /** Sends without this composer, once its screen is gone; without it the draft keeps the words. */
  readonly onDetachedSubmit?: Detached;
}) {
  const [releasedSend, setReleasedSend] = useState<ReleasedSend | null>(null);
  // Released but not yet sent: closing the screen before its effect runs hands it to `detached`.
  const unsentSend = useRef<ReleasedSend | null>(null);
  const shownDraftKey = useRef<string | null>(props.draftKey);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records which draft this mounted composer shows, for a transcript that lands after it closed or moved on
  useEffect(() => {
    shownDraftKey.current = props.draftKey;
    return () => {
      shownDraftKey.current = null;
      const unsent = unsentSend.current;
      unsentSend.current = null;
      unsent?.detached?.(unsent.followUp);
    };
  }, [props.draftKey]);
  // Anything else still blocking leaves the transcript in the draft for a fresh tap.
  const sendReleased = useEffectEvent((released: ReleasedSend) => {
    if (!props.blocked && released.draftKey === props.draftKey) props.onSubmit(released.followUp);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sends from the render where the transcript joined the draft and dictation stopped blocking sends
  useEffect(() => {
    if (!releasedSend || unsentSend.current !== releasedSend) return;
    unsentSend.current = null;
    sendReleased(releasedSend);
  }, [releasedSend]);
  return (followUp?: ActiveTurnComposerAction) => {
    const { draftKey, onDetachedSubmit: detached } = props;
    props.finishAndSubmit(() => {
      if (shownDraftKey.current !== draftKey) return detached?.(followUp);
      const released = { draftKey, followUp, detached };
      unsentSend.current = released;
      setReleasedSend(released);
    });
  };
}
