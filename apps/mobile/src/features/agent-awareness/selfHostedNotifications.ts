import {
  SELF_HOSTED_PUSH_USER_ID,
  type SelfHostedPushDeviceRegistration,
  type SelfHostedPushTestResult,
} from "@t3tools/contracts";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { msg } from "gt-react-native";
import { AppState, Platform } from "react-native";

import { m } from "../../i18n/messages";
import type { SavedRemoteConnection } from "../../lib/connection";
import { loadOrCreateAgentAwarenessDeviceId, loadPreferences } from "../../persistence/imperative";
import { hasCloudPublicConfig } from "../cloud/publicConfig";
import {
  configureAndroidAgentNotifications,
  supportsAndroidAgentNotifications,
} from "./androidNotifications";

export type SelfHostedNotificationStatus = "checking" | "enabled" | "disabled" | "unsupported";

export const DEFAULT_WAITING_REMINDER_MINUTES = 120;

/** `no-push-token`: permission is granted, but Google gave this install no push address. */
export type SelfHostedRegistrationOutcome =
  | "registered"
  | "unsupported"
  | "permission-denied"
  | "no-push-token";

const connections = new Map<string, SavedRemoteConnection>();
const listeners = new Set<() => void>();
let status: SelfHostedNotificationStatus = "checking";
let subscribed = false;

function setStatus(next: SelfHostedNotificationStatus): void {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

export function getSelfHostedNotificationStatus(): SelfHostedNotificationStatus {
  return status;
}

export function subscribeSelfHostedNotificationStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Builds signed in to T3 Connect get their pushes from the relay instead. */
function supported(): boolean {
  return (
    Platform.OS === "android" && !hasCloudPublicConfig() && supportsAndroidAgentNotifications()
  );
}

function directConnections(): ReadonlyArray<SavedRemoteConnection> {
  return [...connections.values()].filter(
    (connection) => connection.bearerToken && !connection.relayManaged,
  );
}

function deviceUrl(connection: SavedRemoteConnection, suffix = ""): string {
  return `${connection.httpBaseUrl.replace(/\/+$/, "")}/api/notifications/device${suffix}`;
}

/** Firebase's address for this install, or null when the build or the device has no Firebase. */
async function readPushToken(): Promise<string | null> {
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    return token.type === "android" && typeof token.data === "string" && token.data.trim()
      ? token.data.trim()
      : null;
  } catch (error) {
    console.error("Self-hosted push token lookup failed", error);
    return null;
  }
}

async function registerWithConnection(
  connection: SavedRemoteConnection,
  registration: SelfHostedPushDeviceRegistration,
): Promise<void> {
  const response = await fetch(deviceUrl(connection), {
    method: "POST",
    headers: {
      authorization: `Bearer ${connection.bearerToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(registration),
  });
  if (!response.ok) throw new Error(`Device registration failed (${response.status})`);
}

export async function refreshSelfHostedNotificationRegistration(): Promise<SelfHostedRegistrationOutcome> {
  if (!supported()) {
    setStatus("unsupported");
    return "unsupported";
  }
  const permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted) {
    setStatus("disabled");
    return "permission-denied";
  }
  const [deviceId, pushToken, preferences] = await Promise.all([
    loadOrCreateAgentAwarenessDeviceId(),
    readPushToken(),
    loadPreferences(),
  ]);
  if (pushToken === null) {
    setStatus("disabled");
    return "no-push-token";
  }
  // The native handler shows only pushes addressed to this device and this stand-in user.
  configureAndroidAgentNotifications(deviceId, SELF_HOSTED_PUSH_USER_ID, false);
  const registration = {
    deviceId,
    pushToken,
    label: Constants.deviceName?.trim() || m(msg("Android device")),
    remindAfterMinutes:
      preferences.waitingReminderMinutes === undefined
        ? DEFAULT_WAITING_REMINDER_MINUTES
        : preferences.waitingReminderMinutes,
  };
  setStatus("enabled");
  // One unreachable environment must not keep the others from registering.
  const results = await Promise.allSettled(
    directConnections().map((connection) => registerWithConnection(connection, registration)),
  );
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Self-hosted notification registration failed", result.reason);
    }
  }
  return "registered";
}

export async function requestSelfHostedNotificationPermission(): Promise<SelfHostedRegistrationOutcome> {
  if (!supported()) return "unsupported";
  const result = await Notifications.requestPermissionsAsync();
  if (!result.granted) {
    setStatus("disabled");
    return "permission-denied";
  }
  return refreshSelfHostedNotificationRegistration();
}

export interface SelfHostedTestOutcome {
  readonly environmentLabel: string;
  readonly result: SelfHostedPushTestResult["result"] | "unreachable";
}

/** Asks every directly connected environment to push one notification to this phone. */
export async function sendSelfHostedTestNotification(): Promise<
  ReadonlyArray<SelfHostedTestOutcome>
> {
  const deviceId = await loadOrCreateAgentAwarenessDeviceId();
  return Promise.all(
    directConnections().map(async (connection): Promise<SelfHostedTestOutcome> => {
      const environmentLabel = connection.environmentLabel;
      try {
        const response = await fetch(
          deviceUrl(connection, `/${encodeURIComponent(deviceId)}/test`),
          { method: "POST", headers: { authorization: `Bearer ${connection.bearerToken}` } },
        );
        if (!response.ok) return { environmentLabel, result: "unreachable" };
        const body = (await response.json()) as SelfHostedPushTestResult;
        return { environmentLabel, result: body.result };
      } catch {
        return { environmentLabel, result: "unreachable" };
      }
    }),
  );
}

function refreshInBackground(): void {
  void refreshSelfHostedNotificationRegistration().catch((error: unknown) => {
    console.error("Self-hosted notification registration failed", error);
  });
}

export function setSelfHostedNotificationConnections(
  next: ReadonlyArray<SavedRemoteConnection>,
): void {
  connections.clear();
  for (const connection of next) connections.set(connection.environmentId, connection);
  refreshInBackground();
  if (!subscribed && supported()) {
    subscribed = true;
    AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") refreshInBackground();
    });
    // Firebase can replace the token at any time; the environments need the new one.
    Notifications.addPushTokenListener(refreshInBackground);
  }
}
