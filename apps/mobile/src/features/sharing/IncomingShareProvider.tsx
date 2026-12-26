import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import * as Dialog from "../../components/ui/Dialog";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_SEND_TURN_MAX_FILE_BYTES } from "@t3tools/contracts/chatAttachment";
import {
  clearSharedPayloads,
  getResolvedSharedPayloadsAsync,
  getSharedPayloads,
  type ResolvedSharePayload,
  type SharePayload,
} from "expo-sharing";
import { type M, getMessages, msg, part, plural } from "gt-react-native";
import * as Atom from "effect/reactivity/Atom";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { CommonActions } from "@react-navigation/native";

import {
  buildIncomingShareDraft,
  isOwnedShareFileUri,
  selectIncomingShareAttachmentsForServer,
  type IncomingShareDestination,
  type IncomingShareDraft,
} from "./incoming-share-model";
import { createIncomingSharePayloadReader } from "./incoming-share-native";
import { IncomingShareInbox } from "./incoming-share-inbox";
import { persistComposerAttachmentFile } from "../../lib/composerImages";
import { subscribeAppActive } from "../../lib/appState";
import { coalescedRun } from "../../lib/coalescedRun";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { rootNavigationRef } from "../../lib/rootNavigation";
import { selectWorkspaceDetail } from "../layout/workspace/workspace-detail-selection";
import { isDraftThreadRoute } from "../threads/thread-route-state";
import { makeIncomingShareImports } from "../threads/incomingShareImport";
import { liveNewTaskFlowKeys, newTaskFlowKey } from "../threads/new-task-flow-state";
import { appAtomRegistry } from "../../state/atom-registry";
import { loadResizeImageAttachments } from "../../state/preferences";
import { serverEnvironment } from "../../state/server";
import {
  getComposerDraftSnapshot,
  mergeComposerDraftContent,
  scheduleUnusedComposerAttachmentCleanup,
  undoComposerDraftMerge,
} from "../../state/use-composer-drafts";
import {
  EMPTY_INCOMING_SHARE_PRESENTATION_STATE,
  transitionIncomingSharePresentation,
} from "./incoming-share-presentation";
import {
  loadIncomingShareDrafts,
  removeIncomingShareDraft,
  writeIncomingShareDraft,
} from "./incoming-share-storage";

function receiveSharingEnabled(): boolean {
  if (Platform.OS === "android") {
    return true;
  }
  if (Platform.OS !== "ios") {
    return false;
  }
  return Constants.expoConfig?.extra?.iosPersonalTeamBuild !== true;
}

const getIncomingSharePayloads = createIncomingSharePayloadReader({
  platform: Platform.OS,
  readPayloads: getSharedPayloads,
});

async function resolvedPayloadsForFiles(): Promise<ReadonlyArray<ResolvedSharePayload>> {
  try {
    return await getResolvedSharedPayloadsAsync();
  } catch (error) {
    // Raw iOS copied file URLs remain usable; Android's File API can read content URIs when resolution fails.
    console.warn("[incoming-share] could not resolve shared file metadata", error);
    return [];
  }
}

async function incomingShareIdForPayloads(payloads: ReadonlyArray<SharePayload>): Promise<string> {
  const fingerprint = JSON.stringify(
    payloads.map((payload) => ({
      shareType: payload.shareType,
      mimeType: payload.mimeType ?? null,
      value: payload.value,
    })),
  );
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, fingerprint);
  return `share-${digest}`;
}

async function readBase64(uri: string): Promise<string> {
  const { File } = await import("expo-file-system");
  return new File(uri).base64();
}

async function readFileSize(uri: string): Promise<number | null> {
  const { File } = await import("expo-file-system");
  return new File(uri).size ?? null;
}

/** `persisted` marks a copy this app saved itself, which needs no ownership check. */
async function removeOwnedFile(uri: string, persisted = false): Promise<void> {
  if (!uri.startsWith("file:")) {
    return;
  }
  try {
    const { File, Paths } = await import("expo-file-system");
    // Delete only app-owned files; iOS open-in-place shares can reference the sender's original.
    const owned =
      persisted ||
      isOwnedShareFileUri(uri, {
        platform: Platform.OS,
        cacheUri: Paths.cache.uri,
        otherRootUris: [
          Paths.document.uri,
          ...Object.values(Paths.appleSharedContainers ?? {}).map((directory) => directory.uri),
        ],
      });
    if (!owned) {
      return;
    }
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch (error) {
    console.warn("[incoming-share] could not remove temporary shared file", error);
  }
}

async function removeReplayedPayloadFiles(payloads: ReadonlyArray<SharePayload>): Promise<void> {
  const uris = new Set<string>();
  for (const payload of payloads) {
    if (["image", "file", "audio", "video"].includes(payload.shareType)) {
      uris.add(payload.value);
    }
  }
  if (uris.size === 0) {
    return;
  }
  const resolvedPayloads = payloads.some((payload) =>
    ["file", "audio", "video"].includes(payload.shareType),
  )
    ? []
    : await resolvedPayloadsForFiles();
  for (const payload of resolvedPayloads) {
    if (["image", "file", "audio", "video"].includes(payload.shareType) && payload.contentUri) {
      uris.add(payload.contentUri);
    }
  }
  await Promise.all([...uris].map((uri) => removeOwnedFile(uri)));
}

// The share the latest share-sheet handoff carried, set while a refresh reads it.
let latestHandoffShareId: string | null = null;
// A share just sent from the share sheet, until a screen shows it. It opens the
// picker even over an open new-thread draft instead of joining that draft.
let freshShareId: string | null = null;

// Share the queue across remounts so lifecycle notifications cannot ingest one handoff twice.
const incomingShareInbox = new IncomingShareInbox({
  loadDrafts: loadIncomingShareDrafts,
  writeDraft: writeIncomingShareDraft,
  removeDraft: removeIncomingShareDraft,
  getPayloads: getIncomingSharePayloads,
  clearPayloads: clearSharedPayloads,
  buildDraft: async ({ payloads, id, createdAt }) => {
    const cleanupUris = new Set<string>();
    const persistedUris = new Set<string>();
    const hasGenericFilePayload = payloads.some((payload) =>
      ["file", "audio", "video"].includes(payload.shareType),
    );
    const resolvedPayloads =
      !hasGenericFilePayload && payloads.some((payload) => payload.shareType === "image")
        ? await resolvedPayloadsForFiles()
        : [];
    const draft = await buildIncomingShareDraft({
      payloads,
      resolvedPayloads,
      fileReader: {
        readBase64,
        persistFile: async (uri, name, maxBytes = PROVIDER_SEND_TURN_MAX_FILE_BYTES) => {
          const persistedUri = await persistComposerAttachmentFile(uri, name, maxBytes);
          persistedUris.add(persistedUri);
          return persistedUri;
        },
        readSize: readFileSize,
        removeOwnedFile: (uri) => {
          cleanupUris.add(uri);
        },
      },
      id,
      createdAt,
      resizeImages: await loadResizeImageAttachments(),
    });
    return {
      draft,
      cleanup: async () => {
        await Promise.all(
          [...cleanupUris].map((uri) => removeOwnedFile(uri, persistedUris.has(uri))),
        );
      },
      rollback: async () => {
        await Promise.all([...persistedUris].map((uri) => removeOwnedFile(uri, true)));
      },
    };
  },
  cleanupReplayedPayloads: removeReplayedPayloadFiles,
  idForPayloads: async (payloads) => {
    const id = await incomingShareIdForPayloads(payloads);
    latestHandoffShareId = id;
    return id;
  },
  now: () => new Date().toISOString(),
  onClearError: (error) => {
    console.warn("[incoming-share] could not acknowledge native payload", error);
  },
  onCleanupError: (error) => {
    console.warn("[incoming-share] could not remove temporary shared file", error);
  },
});

interface IncomingShareSnapshot {
  readonly drafts: ReadonlyArray<IncomingShareDraft>;
  readonly isLoading: boolean;
}

let snapshot: IncomingShareSnapshot = { drafts: [], isLoading: true };
const snapshotListeners = new Set<() => void>();
let presentation = EMPTY_INCOMING_SHARE_PRESENTATION_STATE;

// A share that arrives while a new-task draft is on screen goes into that draft, by its flow key.
const handedSharesAtom = Atom.make<Readonly<Record<string, string>>>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("mobile:incoming-share-handed"),
);

/** The share handed to the open draft of `flowKey`, if any. */
export const handedShareIdAtom = Atom.family((flowKey: string) =>
  Atom.make((get) => get(handedSharesAtom)[flowKey] ?? null).pipe(
    Atom.withLabel("mobile:incoming-share-handed:flow"),
  ),
);

export const noHandedShareIdAtom = Atom.make<string | null>(null).pipe(
  Atom.withLabel("mobile:incoming-share-handed:none"),
);

function isPendingShare(shareId: string | undefined): boolean {
  return shareId !== undefined && snapshot.drafts.some((draft) => draft.id === shareId);
}

/** Hands the oldest pending share to the draft on screen once that draft's own imports finished. */
function handPendingShareToOpenDraft(route: { readonly key: string; readonly params?: object }) {
  const pendingShareId = snapshot.drafts[0]?.id;
  const flowKey = newTaskFlowKey(route);
  if (pendingShareId === undefined || flowKey === undefined) return;
  const draft = (route.params as { draft?: { incomingShareId?: string | string[] } }).draft;
  const routeShareId = Array.isArray(draft?.incomingShareId)
    ? draft.incomingShareId[0]
    : draft?.incomingShareId;
  const handed = appAtomRegistry.get(handedSharesAtom);
  if (isPendingShare(routeShareId) || isPendingShare(handed[flowKey])) return;
  if (Object.values(handed).includes(pendingShareId)) return;
  appAtomRegistry.set(handedSharesAtom, { ...handed, [flowKey]: pendingShareId });
}

function publish(drafts: ReadonlyArray<IncomingShareDraft>) {
  snapshot = { drafts, isLoading: false };
  for (const listener of snapshotListeners) listener();
  presentPendingIncomingShare();
}

function subscribeIncomingShares(onChange: () => void) {
  snapshotListeners.add(onChange);
  return () => {
    snapshotListeners.delete(onChange);
  };
}

function getIncomingShareSnapshot() {
  return snapshot;
}

function reportRefreshFailure(cause: unknown, m: M) {
  console.warn(
    "[incoming-share] refresh failed",
    cause,
    cause instanceof Error ? cause.cause : null,
  );
  const message =
    cause instanceof Error
      ? (errorDisplayMessage(cause, m) ?? cause.message)
      : m(msg("Could not import shared content."));
  Dialog.alert(m(msg("Could not import shared content")), message, [
    { text: m(msg("Dismiss")), style: "cancel" },
    { text: m(msg("Retry")), onPress: () => void refreshIncomingShares() },
  ]);
}

/**
 * A share the user backed out of stays first in line, so a later share would
 * never be shown. A new share from the share sheet replaces it instead, and
 * sharing the same thing again shows it again.
 */
async function replaceAbandonedShare(
  drafts: ReadonlyArray<IncomingShareDraft>,
  handoffShareId: string | null,
): Promise<ReadonlyArray<IncomingShareDraft>> {
  const abandonedShareId = presentation.dismissedShareId;
  if (handoffShareId === null || abandonedShareId === null) return drafts;
  // Its picker still on screen, or a new-thread draft taking it in, means it is in use.
  const rootState = rootNavigationRef.isReady() ? rootNavigationRef.getRootState() : undefined;
  const topRoute = rootState?.routes[rootState.index];
  const topShareId = (topRoute?.params as { incomingShareId?: string } | undefined)
    ?.incomingShareId;
  if (topRoute?.name === "NewTaskProject" && topShareId === abandonedShareId) return drafts;
  if (Object.values(appAtomRegistry.get(handedSharesAtom)).includes(abandonedShareId)) {
    return drafts;
  }
  presentation = EMPTY_INCOMING_SHARE_PRESENTATION_STATE;
  if (abandonedShareId === handoffShareId) return drafts;
  const abandoned = drafts.find((draft) => draft.id === abandonedShareId);
  const remaining = await incomingShareInbox.consume(abandonedShareId);
  if (abandoned) scheduleUnusedComposerAttachmentCleanup(abandoned.attachments);
  return remaining;
}

// A resume while a refresh runs may carry a native handoff that refresh already
// passed, so it queues one more refresh instead of joining the running one.
const refreshIncomingShares = coalescedRun(async () => {
  const enabled = receiveSharingEnabled();
  try {
    latestHandoffShareId = null;
    const drafts = await incomingShareInbox.refresh({ ingestNative: enabled });
    const remaining = await replaceAbandonedShare(drafts, latestHandoffShareId);
    if (latestHandoffShareId !== null) freshShareId = latestHandoffShareId;
    publish(remaining);
  } catch (cause) {
    const persisted = await incomingShareInbox.refresh({ ingestNative: false }).catch(() => null);
    publish(persisted ?? snapshot.drafts);
    reportRefreshFailure(cause, await getMessages());
  }
});

function shareIdOfRoute(
  route: { readonly name: string; readonly params?: object } | undefined,
): string | undefined {
  const params = route?.params as
    | {
        readonly incomingShareId?: string | string[];
        readonly draft?: { readonly incomingShareId?: string | string[] };
      }
    | undefined;
  const shareId =
    route?.name === "NewTaskProject" ? params?.incomingShareId : params?.draft?.incomingShareId;
  return Array.isArray(shareId) ? shareId[0] : shareId;
}

/**
 * Opens the oldest pending share as a new-task draft unless the user already
 * dismissed it. Runs whenever the inbox or the root navigation state changes.
 */
export function presentPendingIncomingShare(): void {
  if (!rootNavigationRef.isReady()) return;
  const state = rootNavigationRef.getRootState();
  if (!state) return;
  const route = state.routes[state.index];
  const routeShareId = shareIdOfRoute(route);
  if (freshShareId !== null && (!isPendingShare(freshShareId) || routeShareId === freshShareId)) {
    freshShareId = null;
  }
  if (freshShareId === null && route && isDraftThreadRoute(route)) {
    handPendingShareToOpenDraft(route);
  }
  // The picker counts as showing its share, so a share consumed there does not
  // let the next one dismiss itself while the picker closes.
  const isShareRoute =
    isDraftThreadRoute(route) || (route?.name === "NewTaskProject" && routeShareId !== undefined);
  const transition = transitionIncomingSharePresentation(presentation, {
    isShareSheetPresented: isShareRoute && freshShareId === null,
    pendingShareId: freshShareId ?? snapshot.drafts[0]?.id ?? null,
  });
  presentation = transition.state;
  if (!transition.shareIdToPresent) return;
  // An interrupted import can only finish in the project it reserved.
  const destination = snapshot.drafts[0]?.destination;
  rootNavigationRef.dispatch(
    selectWorkspaceDetail({
      name: "Thread",
      params: { draft: { ...destination, incomingShareId: transition.shareIdToPresent } },
    }),
  );
}

/** App-lifetime: loads the inbox and re-ingests native handoffs on every resume. */
export function startIncomingShareInbox(): () => void {
  void refreshIncomingShares();
  return receiveSharingEnabled()
    ? subscribeAppActive(() => void refreshIncomingShares())
    : () => {};
}

async function consumeShare(shareId: string) {
  publish(await incomingShareInbox.consume(shareId));
}

async function reserveShare(shareId: string, destination: IncomingShareDestination) {
  publish(await incomingShareInbox.reserve(shareId, destination));
}

async function releaseShareReservation(
  shareId: string,
  expectedDestination: IncomingShareDestination,
) {
  publish(await incomingShareInbox.releaseReservation(shareId, expectedDestination));
}

/** Moves shares into new-task drafts; see makeIncomingShareImports. */
export const incomingShareImports = makeIncomingShareImports({
  registry: appAtomRegistry,
  getShare: (shareId) => snapshot.drafts.find((draft) => draft.id === shareId) ?? null,
  reserve: reserveShare,
  release: releaseShareReservation,
  consume: consumeShare,
  readDraft: getComposerDraftSnapshot,
  undoMerge: undoComposerDraftMerge,
  mergeIntoDraft: mergeComposerDraftContent,
  selectAttachments: (share, environmentId, m) =>
    selectIncomingShareAttachmentsForServer(
      {
        attachments: share.attachments,
        serverConfig: appAtomRegistry.get(
          serverEnvironment.configValueAtom(EnvironmentId.make(environmentId)),
        ),
      },
      m,
    ),
  releaseUnusedAttachments: scheduleUnusedComposerAttachmentCleanup,
  onWarnings: async (warnings) => {
    const m = await getMessages();
    Dialog.alert(m(msg("Some shared content was skipped")), warnings.join("\n"));
  },
  onImportFailure: async (target, error) => {
    const m = await getMessages();
    Dialog.alert(
      m(msg("Could not import shared content")),
      error instanceof Error
        ? (errorDisplayMessage(error, m) ?? error.message)
        : m(msg("The shared content could not be saved.")),
      [
        {
          text: m(msg("Cancel import")),
          style: "cancel",
          onPress: () => void incomingShareImports.cancel(target),
        },
        { text: m(msg("Retry")), onPress: () => incomingShareImports.retry(target) },
      ],
      { cancelable: false },
    );
  },
  onCancelFailure: async (target, error) => {
    const m = await getMessages();
    Dialog.alert(
      m(msg("Could not cancel import")),
      error instanceof Error
        ? (errorDisplayMessage(error, m) ?? error.message)
        : m(msg("The shared content could not be restored safely.")),
      [
        { text: m(msg("Retry import")), onPress: () => incomingShareImports.retry(target) },
        { text: m(msg("Retry cancel")), onPress: () => void incomingShareImports.cancel(target) },
      ],
      { cancelable: false },
    );
  },
  leave: (target) => {
    rootNavigationRef.dispatch({
      ...CommonActions.goBack(),
      source: target.routeKey,
      target: rootNavigationRef.getRootState()?.key,
    });
  },
});

/**
 * Puts a pending share into an existing thread's composer draft, never sending it.
 * The merge records the share id, so a retry after a failed acknowledgement adds nothing twice.
 */
export async function addIncomingShareToThread(
  shareId: string,
  thread: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId },
): Promise<void> {
  const m = await getMessages();
  const share = snapshot.drafts.find((draft) => draft.id === shareId);
  if (!share) throw new Error(m(msg("The shared content is no longer in the inbox.")));
  const selected = selectIncomingShareAttachmentsForServer(
    {
      attachments: share.attachments,
      serverConfig: appAtomRegistry.get(serverEnvironment.configValueAtom(thread.environmentId)),
    },
    m,
  );
  if (selected.status === "pending") {
    throw new Error(m(msg("Server attachment support is still loading.")));
  }
  const draftKey = scopedThreadKey(thread.environmentId, thread.threadId);
  const { skippedAttachmentCount } = await mergeComposerDraftContent(draftKey, {
    text: share.text,
    attachments: selected.attachments,
    sourceShareId: shareId,
  });
  await consumeShare(shareId);
  const retainedIds = new Set(
    getComposerDraftSnapshot(draftKey).attachments.map((attachment) => attachment.id),
  );
  scheduleUnusedComposerAttachmentCleanup(
    share.attachments.filter((attachment) => !retainedIds.has(attachment.id)),
  );
  const warnings = [...share.warnings, ...selected.warnings];
  if (skippedAttachmentCount > 0) {
    warnings.push(
      m(
        msg`${plural(
          { count: skippedAttachmentCount },
          {
            one: part`${{ count: skippedAttachmentCount }} shared file was skipped because this draft reached the attachment limit.`,
            other: part`${{ count: skippedAttachmentCount }} shared files were skipped because this draft reached the attachment limit.`,
          },
        )}`,
      ),
    );
  }
  if (warnings.length > 0) {
    Dialog.alert(m(msg("Some shared content was skipped")), warnings.join("\n"));
  }
}

/** Abandons the share imports of draft routes that left the stack. */
export function pruneIncomingShareImports(state: Parameters<typeof liveNewTaskFlowKeys>[0]) {
  const live = liveNewTaskFlowKeys(state);
  void incomingShareImports.prune(live);
  const handed = appAtomRegistry.get(handedSharesAtom);
  if (Object.keys(handed).some((flowKey) => !live.has(flowKey))) {
    appAtomRegistry.set(
      handedSharesAtom,
      Object.fromEntries(Object.entries(handed).filter(([flowKey]) => live.has(flowKey))),
    );
  }
}

export function useIncomingShare() {
  const { drafts, isLoading } = useSyncExternalStore(
    subscribeIncomingShares,
    getIncomingShareSnapshot,
  );
  return {
    pendingShare: drafts[0] ?? null,
    isLoading,
    getShare: (shareId: string) => drafts.find((draft) => draft.id === shareId) ?? null,
    releaseShareReservation,
  };
}
