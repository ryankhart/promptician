import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import { useEffect, type ReactNode } from "react";

import { READ_ALOUD_VOICE_NAME } from "../../lib/readAloudVoiceName";
import type { Preferences } from "../../persistence/mobile-preferences";
import { mobilePreferencesAtom } from "../../state/preferences";
import { usePreparedConnection } from "../../state/session";
import { stopReadAloudFor } from "../read-aloud/readAloudPlayer";
import {
  DEFAULT_READ_ALOUD_VOICE,
  readAloudBaseUrl,
  resolveReadAloudServerUrl,
} from "../read-aloud/readAloudServer";

/**
 * Talk mode speaks through the PC's read-aloud server, which can extend a reply's speech while
 * the agent is still writing it; the app's read aloud synthesizes only finished text.
 */
export function useReadAloudServerUrl(environmentId: EnvironmentId | null): string | null {
  const prepared = usePreparedConnection(environmentId);
  return resolveReadAloudServerUrl(
    Option.isSome(prepared)
      ? readAloudBaseUrl(prepared.value.target._tag, prepared.value.httpBaseUrl)
      : null,
  );
}

/** The Edge voice chosen under Read aloud, else the one saved before Edge moved there. */
export function useReadAloudVoice(): string {
  return readAloudVoiceFrom(useAtomValue(mobilePreferencesAtom));
}

/** useReadAloudVoice for callers outside React, from the preferences atom's value. */
export function readAloudVoiceFrom(
  preferences: AsyncResult.AsyncResult<Preferences, unknown>,
): string {
  if (!AsyncResult.isSuccess(preferences)) return DEFAULT_READ_ALOUD_VOICE;
  const { readAloud, readAloudVoice } = preferences.value;
  if (readAloud?.provider === "edge" && READ_ALOUD_VOICE_NAME.test(readAloud.voice))
    return readAloud.voice;
  return readAloudVoice ?? DEFAULT_READ_ALOUD_VOICE;
}

/** Leaving a thread stops talk mode's reply from it that is still being spoken. */
export function ReadAloudOwner(props: { readonly ownerKey: string; readonly children: ReactNode }) {
  const { ownerKey } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops audio from this thread when its screen goes away or shows another thread.
  useEffect(() => () => stopReadAloudFor(ownerKey), [ownerKey]);
  return props.children;
}
