import { useAtomMount } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";

import { useAppForeground } from "../../lib/appState";
import { foregroundThreadSyncAtom } from "../../state/threads";

const IDLE_ATOM = Atom.make(undefined);

/** Keeps unsettled threads in sync only while the app is on screen; push notifications cover the background. */
export function ForegroundThreadSync() {
  useAtomMount(useAppForeground() ? foregroundThreadSyncAtom : IDLE_ATOM);
  return null;
}
