import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { SELF_HOSTED_PUSH_USER_ID } from "@t3tools/contracts/environmentHttp";
import type { DesktopNotificationEvent } from "@t3tools/contracts/ipc";
import {
  type AgentAwarenessState,
  formatAgentNotificationContent,
  formatAgentNotificationTestContent,
} from "@t3tools/shared/agentAwareness";
import { hashTelemetryId } from "@t3tools/shared/telemetryId";

import { FCM_MESSAGE_TTL_MS } from "./FcmSender.ts";

/** Android notification channels the phone app creates; each can be silenced on its own. */
type SelfHostedPushChannel = "agent-alerts" | "agent-finished" | "agent-reminders";

export interface SelfHostedPushAlert {
  /** The phone shows each id once. */
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** A thread deep link, or "/" for the thread list. */
  readonly path: string;
  readonly channel: SelfHostedPushChannel;
}

export interface WaitingThread {
  readonly threadId: ThreadId;
  /** Changes whenever the thread starts waiting again, so each wait reminds once. */
  readonly identity: string;
  readonly title: string;
  readonly deepLink: string;
  readonly waitingSinceMs: number;
}

const REMINDER_TITLES_SHOWN = 5;
const REMINDER_TITLE_CHARACTERS = 100;

function shortTitle(title: string): string {
  const characters = Array.from(title.trim());
  return characters.length <= REMINDER_TITLE_CHARACTERS
    ? characters.join("")
    : `${characters.slice(0, REMINDER_TITLE_CHARACTERS - 1).join("")}…`;
}

function eventForPhase(phase: AgentAwarenessState["phase"]): DesktopNotificationEvent | null {
  switch (phase) {
    case "waiting_for_approval":
      return "approval";
    case "waiting_for_input":
      return "input";
    case "completed":
      return "completion";
    case "failed":
      return "failure";
    default:
      return null;
  }
}

export function reminderIdentity(state: AgentAwarenessState): string {
  return `${state.phase}:${state.notificationVersion}`;
}

/** The same title and body the desktop app shows for this event. */
export function alertForState(
  state: AgentAwarenessState,
  completionPreview: string | null,
): SelfHostedPushAlert | null {
  const event = eventForPhase(state.phase);
  if (event === null) return null;
  return {
    id: hashTelemetryId(`${state.threadId}:${reminderIdentity(state)}:${state.updatedAt}`),
    ...formatAgentNotificationContent({
      event,
      projectTitle: state.projectTitle,
      threadTitle: state.threadTitle,
      showContext: true,
      completionPreview,
    }),
    path: state.deepLink,
    channel: event === "completion" ? "agent-finished" : "agent-alerts",
  };
}

export function testAlert(nowMs: number): SelfHostedPushAlert {
  return {
    id: `test:${nowMs}`,
    ...formatAgentNotificationTestContent(),
    path: "/",
    channel: "agent-alerts",
  };
}

/** Threads that have waited long enough and were not yet in a reminder for this wait. */
export function dueReminders(input: {
  readonly waiting: ReadonlyArray<WaitingThread>;
  readonly remindAfterMinutes: number;
  readonly reminded: ReadonlyMap<string, string>;
  readonly nowMs: number;
}): ReadonlyArray<WaitingThread> {
  const cutoff = input.nowMs - input.remindAfterMinutes * 60_000;
  return input.waiting
    .filter(
      (thread) =>
        thread.waitingSinceMs <= cutoff && input.reminded.get(thread.threadId) !== thread.identity,
    )
    .toSorted((a, b) => a.waitingSinceMs - b.waitingSinceMs);
}

/** One notification for every due thread, however many there are. */
export function reminderAlert(
  due: ReadonlyArray<WaitingThread>,
  nowMs: number,
): SelfHostedPushAlert | null {
  const first = due[0];
  if (first === undefined) return null;
  const titles = due.slice(0, REMINDER_TITLES_SHOWN).map((thread) => shortTitle(thread.title));
  const more = due.length - titles.length;
  return {
    id: hashTelemetryId(`reminder:${nowMs}:${due.map((thread) => thread.threadId).join(",")}`),
    title:
      due.length === 1 ? "A thread is waiting on you" : `${due.length} threads are waiting on you`,
    body: [...titles, ...(more > 0 ? [`and ${more} more`] : [])].join("\n"),
    path: due.length === 1 ? first.deepLink : "/",
    channel: "agent-reminders",
  };
}

/**
 * The data message the phone app's native handler turns into a notification. It
 * ignores a message whose device and user hash are not its own.
 */
export function alertData(input: {
  readonly deviceId: string;
  readonly alert: SelfHostedPushAlert;
  readonly nowMs: number;
}): Record<string, string> {
  return {
    t3_kind: "agent_activity",
    device_id: input.deviceId,
    user_hash: hashTelemetryId(`${SELF_HOSTED_PUSH_USER_ID}:${input.deviceId}`),
    updated_at: String(input.nowMs),
    max_age_ms: String(FCM_MESSAGE_TTL_MS),
    alert_id: input.alert.id,
    alert_title: input.alert.title,
    alert_body: input.alert.body,
    alert_path: input.alert.path,
    alert_channel: input.alert.channel,
  };
}
