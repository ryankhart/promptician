import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  SELF_HOSTED_PUSH_USER_ID,
  type SelfHostedPushDeviceRegistration,
  type SelfHostedPushTestResult,
} from "@t3tools/contracts/environmentHttp";
import { executeConnectedEnvironmentHttpRequest } from "@t3tools/client-runtime/state/environmentHttpAuth";
import { createEnvironmentCommand } from "@t3tools/client-runtime/state/runtime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { getMessages, msg } from "gt-react-native";
import { AppState, Platform } from "react-native";

import { connectionAtomRuntime } from "../../connection/runtime";
import type { SavedRemoteConnection } from "../../lib/connection";
import { loadOrCreateAgentAwarenessDeviceId, loadPreferences } from "../../persistence/imperative";
import { appAtomRegistry } from "../../state/atom-registry";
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

const REQUEST_TIMEOUT_MS = 10_000;
// Also bounds the wait before the HTTP request starts, so a registration never stays in flight.
const COMMAND_TIMEOUT_MS = 20_000;
// A failed registration retries after a minute, then backs off; an environment too old to
// accept it keeps failing.
const FIRST_RETRY_MS = 60_000;
const MAX_RETRY_MS = 30 * 60_000;
// The computer can drop this phone (Firebase rejected its token, or its data was reset), so an
// accepted registration is sent again when the app opens after this long.
const REFRESH_AFTER_MS = 60 * 60_000;

const connections = new Map<EnvironmentId, SavedRemoteConnection>();
const listeners = new Set<() => void>();
let status: SelfHostedNotificationStatus = "checking";
let subscribed = false;
let pushToken: string | null = null;
/** What each environment last accepted, and when, so an unchanged registration is not resent. */
const registered = new Map<EnvironmentId, { readonly signature: string; readonly atMs: number }>();
const failures = new Map<EnvironmentId, { readonly count: number; readonly retryAtMs: number }>();
const inFlight = new Set<EnvironmentId>();

// Each request is signed with the connection's own credential, bearer or DPoP.
const registerDevice = createEnvironmentCommand(connectionAtomRuntime, {
  label: "selfHostedNotifications.registerDevice",
  execute: (registration: SelfHostedPushDeviceRegistration) =>
    executeConnectedEnvironmentHttpRequest({
      group: "notifications",
      method: "POST",
      url: (urls) => urls.registerDevice(),
      timeoutMs: REQUEST_TIMEOUT_MS,
      request: ({ client, headers }) => client.registerDevice({ headers, payload: registration }),
    }),
});

const testDevice = createEnvironmentCommand(connectionAtomRuntime, {
  label: "selfHostedNotifications.testDevice",
  execute: (deviceId: string) =>
    executeConnectedEnvironmentHttpRequest({
      group: "notifications",
      method: "POST",
      url: (urls) => urls.testDevice({ params: { deviceId } }),
      timeoutMs: REQUEST_TIMEOUT_MS,
      request: ({ client, headers }) => client.testDevice({ headers, params: { deviceId } }),
    }),
});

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

function directEnvironmentIds(): ReadonlyArray<EnvironmentId> {
  return [...connections.values()]
    .filter((connection) => !connection.relayManaged)
    .map((connection) => connection.environmentId);
}

/** Firebase's address for this install, or null when the build or the device has no Firebase. */
async function readPushToken(): Promise<string | null> {
  if (pushToken !== null) return pushToken;
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    pushToken =
      token.type === "android" && typeof token.data === "string" && token.data.trim()
        ? token.data.trim()
        : null;
    return pushToken;
  } catch (error) {
    console.error("Self-hosted push token lookup failed", error);
    return null;
  }
}

async function registerWith(
  environmentId: EnvironmentId,
  registration: SelfHostedPushDeviceRegistration,
  force: boolean,
): Promise<void> {
  const signature = JSON.stringify(registration);
  if (inFlight.has(environmentId)) return;
  const accepted = registered.get(environmentId);
  if (
    !force &&
    accepted?.signature === signature &&
    Date.now() - accepted.atMs < REFRESH_AFTER_MS
  ) {
    return;
  }
  const failure = failures.get(environmentId);
  if (!force && failure !== undefined && Date.now() < failure.retryAtMs) return;
  inFlight.add(environmentId);
  const exit = await Effect.runPromiseExit(
    registerDevice
      .run(appAtomRegistry, { environmentId, input: registration })
      .pipe(Effect.timeout(COMMAND_TIMEOUT_MS)),
  );
  inFlight.delete(environmentId);
  if (Exit.isSuccess(exit)) {
    registered.set(environmentId, { signature, atMs: Date.now() });
    failures.delete(environmentId);
    return;
  }
  registered.delete(environmentId);
  const count = (failure?.count ?? 0) + 1;
  const delayMs = Math.min(FIRST_RETRY_MS * 2 ** (count - 1), MAX_RETRY_MS);
  failures.set(environmentId, { count, retryAtMs: Date.now() + delayMs });
  // An environment still connecting fails too, and nothing else may ask again soon.
  setTimeout(registerInBackground, delayMs);
  console.error("Self-hosted notification registration failed", environmentId, exit.cause);
}

/** This phone's registration, or why it has none. */
async function currentRegistration(): Promise<
  SelfHostedPushDeviceRegistration | Exclude<SelfHostedRegistrationOutcome, "registered">
> {
  if (!supported()) {
    setStatus("unsupported");
    return "unsupported";
  }
  const permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted) {
    setStatus("disabled");
    return "permission-denied";
  }
  const [deviceId, token, preferences] = await Promise.all([
    loadOrCreateAgentAwarenessDeviceId(),
    readPushToken(),
    loadPreferences(),
  ]);
  if (token === null) {
    setStatus("disabled");
    return "no-push-token";
  }
  // The native handler shows only pushes addressed to this device and this stand-in user.
  configureAndroidAgentNotifications(deviceId, SELF_HOSTED_PUSH_USER_ID, false);
  setStatus("enabled");
  const m = await getMessages();
  return {
    deviceId,
    pushToken: token,
    label: Constants.deviceName?.trim() || m(msg("Android device")),
    remindAfterMinutes:
      preferences.waitingReminderMinutes === undefined
        ? DEFAULT_WAITING_REMINDER_MINUTES
        : preferences.waitingReminderMinutes,
  };
}

/**
 * Registers this phone with every directly connected environment that does not yet have its
 * current registration. `force` sends it again everywhere, as after a settings change.
 */
async function register(force: boolean): Promise<SelfHostedRegistrationOutcome> {
  const registration = await currentRegistration();
  if (typeof registration === "string") return registration;
  await Promise.all(
    directEnvironmentIds().map((environmentId) => registerWith(environmentId, registration, force)),
  );
  return "registered";
}

export function refreshSelfHostedNotificationRegistration(): Promise<SelfHostedRegistrationOutcome> {
  return register(true);
}

export async function requestSelfHostedNotificationPermission(): Promise<SelfHostedRegistrationOutcome> {
  if (!supported()) return "unsupported";
  const result = await Notifications.requestPermissionsAsync();
  if (!result.granted) {
    setStatus("disabled");
    return "permission-denied";
  }
  return register(true);
}

export interface SelfHostedTestOutcome {
  readonly environmentLabel: string;
  readonly result: SelfHostedPushTestResult["result"] | "unreachable";
}

async function testWith(
  environmentId: EnvironmentId,
  deviceId: string,
): Promise<SelfHostedTestOutcome["result"]> {
  const exit = await Effect.runPromiseExit(
    testDevice
      .run(appAtomRegistry, { environmentId, input: deviceId })
      .pipe(Effect.timeout(COMMAND_TIMEOUT_MS)),
  );
  return Exit.isSuccess(exit) ? exit.value.result : "unreachable";
}

/**
 * Asks every directly connected environment to push one notification to this phone. One that
 * no longer knows this phone is sent its registration again first.
 */
export async function sendSelfHostedTestNotification(): Promise<
  ReadonlyArray<SelfHostedTestOutcome>
> {
  const deviceId = await loadOrCreateAgentAwarenessDeviceId();
  return Promise.all(
    directEnvironmentIds().map(async (environmentId): Promise<SelfHostedTestOutcome> => {
      const environmentLabel = connections.get(environmentId)?.environmentLabel ?? environmentId;
      const result = await testWith(environmentId, deviceId);
      if (result !== "not_registered") return { environmentLabel, result };
      const registration = await currentRegistration();
      if (typeof registration === "string") return { environmentLabel, result };
      await registerWith(environmentId, registration, true);
      return { environmentLabel, result: await testWith(environmentId, deviceId) };
    }),
  );
}

function registerInBackground(): void {
  void register(false).catch((error: unknown) => {
    console.error("Self-hosted notification registration failed", error);
  });
}

export function setSelfHostedNotificationConnections(
  next: ReadonlyArray<SavedRemoteConnection>,
): void {
  connections.clear();
  for (const connection of next) connections.set(connection.environmentId, connection);
  for (const environmentId of [...registered.keys(), ...failures.keys()]) {
    if (connections.has(environmentId)) continue;
    registered.delete(environmentId);
    failures.delete(environmentId);
  }
  // Cheap when nothing changed: only environments missing this registration are sent it.
  registerInBackground();
  if (!subscribed && supported()) {
    subscribed = true;
    AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") registerInBackground();
    });
    // Firebase can replace the token at any time. Expo also reports each token read as new, so
    // only a different token counts.
    Notifications.addPushTokenListener((token) => {
      if (typeof token.data !== "string" || token.data.trim() === pushToken) return;
      pushToken = token.data.trim() || null;
      registerInBackground();
    });
  }
}
