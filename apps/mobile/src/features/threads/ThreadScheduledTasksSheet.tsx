import { useAtomValue } from "@effect/atom-react";
import { useFocusEffect, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { part, plural, T, useGT, useLocale, useMessages, Var } from "gt-react-native";
import { useCallback, useState } from "react";
import { Keyboard, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { ThemedSwitch } from "../../components/ui/ThemedSwitch";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { describeSchedule } from "../settings/SettingsScheduledTasksRouteScreen";
import { formatNextScheduledTaskRun } from "../settings/scheduledTaskPresentation";
import { openSettings } from "../settings/settings-navigation";
import type { ThreadStatusLineModel } from "./thread-context-divider";
import {
  keepTaskOrder,
  summarizeThreadScheduledTasks,
  threadScheduledTasks,
} from "./threadScheduledTasks";

type ScheduledTasksTarget = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

/** The feed's closing line for a thread with scheduled tasks; null when it has none. */
export function useThreadScheduledTasksLine(
  target: ScheduledTasksTarget & { readonly now: string; readonly ready: boolean },
): ThreadStatusLineModel | null {
  const navigation = useNavigation();
  const gt = useGT();
  const m = useMessages();
  const { environmentId, threadId } = target;
  const tasks = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  );
  if (!target.ready || tasks.data === null) return null;
  const bound = threadScheduledTasks(tasks.data.tasks, threadId);
  const summary = summarizeThreadScheduledTasks(bound, Date.parse(target.now), m);
  if (summary === null) return null;
  const open = () => {
    Keyboard.dismiss();
    navigation.navigate("ThreadScheduledTasks", { environmentId, threadId });
  };
  const showAll = gt`${plural(
    { count: bound.length },
    {
      one: part`Show ${{ count: bound.length }} scheduled task`,
      other: part`Show all ${{ count: bound.length }} scheduled tasks`,
    },
  )}`;
  return {
    key: "scheduled",
    icon: "calendar.badge.clock",
    label: summary.label,
    accessibilityLabel: `${summary.label}. ${showAll}`,
    onOpen: open,
    ...(summary.moreCount > 0
      ? {
          action: {
            label: `+${summary.moreCount}`,
            accessibilityLabel: showAll,
            disabled: false,
            onPress: open,
          },
        }
      : {}),
  };
}

export function ThreadScheduledTasksSheet({ route }: StaticScreenProps<ScheduledTasksTarget>) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const gt = useGT();
  const { environmentId, threadId } = route.params;
  const tasks = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  );
  const [now, setNow] = useState(Date.now);
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), 60_000);
      return () => clearInterval(timer);
    }, []),
  );
  const canOperate = useAtomValue(
    serverEnvironment.runScheduledTaskNow.permissionAtom(environmentId),
  );
  const setEnabled = useAtomCommand(serverEnvironment.setScheduledTaskEnabled, {
    label: "thread scheduled task enabled",
    reportFailure: false,
  });
  const runNow = useAtomCommand(serverEnvironment.runScheduledTaskNow, {
    label: "thread scheduled task run",
    reportFailure: false,
  });
  const [busy, setBusy] = useState<{ id: string; action: "run" | "toggle" } | null>(null);
  const sorted = threadScheduledTasks(tasks.data?.tasks ?? [], threadId);
  const [openOrder, setOpenOrder] = useState<ReadonlyArray<string> | null>(null);
  if (openOrder === null && tasks.data !== null) setOpenOrder(sorted.map((task) => task.id));
  const bound = openOrder === null ? sorted : keepTaskOrder(sorted, openOrder);

  const act = async (task: ScheduledTask, action: "run" | "toggle") => {
    if (busy !== null || !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope))
      return;
    setBusy({ id: task.id, action });
    const result =
      action === "run"
        ? await runNow({ environmentId, input: { id: task.id } })
        : await setEnabled({ environmentId, input: { id: task.id, enabled: !task.enabled } });
    setBusy(null);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      Dialog.alert(
        action === "run" ? gt`Could not run task` : gt`Could not update task`,
        String(squashAtomCommandFailure(result)),
      );
      // The run posts in the thread under this sheet.
    } else if (action === "run") navigation.goBack();
  };

  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={gt`Scheduled for this thread`} onClose={() => navigation.goBack()} />
      <ScreenContent>
        <ScrollView
          nestedScrollEnabled
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="px-5 pb-6"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        >
          {tasks.error !== null && bound.length === 0 ? (
            <Text className="pt-6 text-center text-sm text-danger-foreground">{tasks.error}</Text>
          ) : bound.length === 0 ? (
            <Text className="pt-6 text-center text-sm text-foreground-muted">
              {tasks.data === null ? (
                <T>Loading tasks…</T>
              ) : (
                <T>Nothing is scheduled for this thread.</T>
              )}
            </Text>
          ) : (
            bound.map((task) => (
              <ScheduledTaskRow
                key={task.id}
                task={task}
                timeZone={tasks.data?.timeZone}
                now={now}
                disabled={!canOperate || busy !== null}
                running={busy?.id === task.id && busy.action === "run"}
                onRun={() => void act(task, "run")}
                onToggle={() => void act(task, "toggle")}
              />
            ))
          )}
          <Pressable
            accessibilityRole="link"
            onPress={() => openSettings(navigation, "SettingsScheduledTasks")}
            className="flex-row items-center gap-3 py-3.5 active:opacity-70"
          >
            <Text className="min-w-0 flex-1 text-sm text-foreground-muted">
              <T>Edit or delete in Scheduled tasks</T>
            </Text>
            <SymbolView name="chevron.right" size={12} tintColorClassName="accent-icon-subtle" />
          </Pressable>
        </ScrollView>
      </ScreenContent>
    </View>
  );
}

function ScheduledTaskRow(props: {
  readonly task: ScheduledTask;
  readonly timeZone: string | undefined;
  readonly now: number;
  readonly disabled: boolean;
  readonly running: boolean;
  readonly onRun: () => void;
  readonly onToggle: () => void;
}) {
  const { task } = props;
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const schedule = describeSchedule(task, props.timeZone, m, locale);
  return (
    <View className="flex-row items-center gap-3 border-b border-border py-3.5">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-t3-medium text-sm text-foreground" numberOfLines={2}>
          {task.title}
        </Text>
        <Text className="text-xs text-foreground-muted" numberOfLines={2}>
          {!task.enabled
            ? gt`${{ schedule }} · Paused`
            : task.nextRunAt
              ? gt`${{ schedule }} · ${{ nextRun: formatNextScheduledTaskRun(task.nextRunAt, props.now, m) }}`
              : schedule}
        </Text>
        {task.blockedByPolicy ? (
          <Text className="text-xs text-foreground-muted" numberOfLines={2}>
            {task.blockedByPolicy}
          </Text>
        ) : null}
        {task.lastRunError ? (
          <Text className="text-xs text-danger-foreground" numberOfLines={2}>
            <T>
              Last run failed: <Var>{task.lastRunError}</Var>
            </T>
          </Text>
        ) : null}
        {task.schedule.type === "webhook" ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Run ${{ title: task.title }} now`}
            accessibilityState={{ disabled: props.disabled, busy: props.running }}
            disabled={props.disabled}
            onPress={props.onRun}
            hitSlop={8}
            className={`mt-1.5 self-start active:opacity-70 ${props.disabled ? "opacity-50" : ""}`}
          >
            <Text className="font-t3-medium text-sm text-foreground">
              {props.running ? gt`Starting…` : gt`Run now`}
            </Text>
          </Pressable>
        )}
      </View>
      <ThemedSwitch
        accessibilityLabel={
          task.enabled ? gt`Pause ${{ title: task.title }}` : gt`Resume ${{ title: task.title }}`
        }
        disabled={props.disabled}
        value={task.enabled}
        onValueChange={props.onToggle}
      />
    </View>
  );
}
