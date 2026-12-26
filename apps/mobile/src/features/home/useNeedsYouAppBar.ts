// Custom build: the Needs you button for the Android thread list bars (Home and the split-view sidebar).
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT, useMessages } from "gt-react-native";
import { Platform } from "react-native";

import type { AppBarNeedsYou } from "../../components/ui/AppBar.types";
import { useProjects } from "../../state/entities";
import { mobilePreferencesAtom } from "../../state/preferences";
import {
  buildNeedsYouActions,
  listMobileThreadsNeedingYou,
  needsYouActionId,
} from "./needsYouMenu";

export function useNeedsYouAppBar(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly now: string;
  readonly hasConnections: boolean;
  readonly settlementEnvironmentIds?: ReadonlySet<string>;
  readonly snoozeEnvironmentIds?: ReadonlySet<string>;
  readonly onOpenThread: (thread: EnvironmentThreadShell) => void;
}): AppBarNeedsYou | undefined {
  const gt = useGT();
  const m = useMessages();
  const projects = useProjects();
  const preferences = useAtomValue(mobilePreferencesAtom);
  const enabled =
    Platform.OS === "android" &&
    input.hasConnections &&
    AsyncResult.isSuccess(preferences) &&
    preferences.value.needsYouEnabled !== false;
  if (!enabled) return undefined;
  const entries = listMobileThreadsNeedingYou(input);
  return {
    accessibilityLabel:
      entries.length > 0
        ? gt`Needs you, ${{ count: entries.length }} waiting`
        : gt`Needs you, nothing waiting`,
    badgeCount: entries.length,
    title: gt`Needs you`,
    actions: buildNeedsYouActions({ entries, projects, nowMs: Date.parse(input.now), m }),
    onSelect: (id) => {
      const entry = entries.find((candidate) => needsYouActionId(candidate.thread) === id);
      if (entry) input.onOpenThread(entry.thread);
    },
  };
}
