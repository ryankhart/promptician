// oxlint-disable effecttsgo/node-builtin-import -- Thread dispatch needs unique command and message IDs from Node crypto.
import * as NodeCrypto from "node:crypto";
import { CommandId, MessageId, type ThreadId, type RunId } from "@t3tools/contracts/baseSchemas";
import type { MessageClient } from "@t3tools/contracts/composerContext";
import { VoiceApiError } from "@t3tools/contracts/voice";
import { truncate } from "@t3tools/shared/String";
import * as Effect from "effect/Effect";

import type { ThreadManagementServiceShape } from "../orchestration-v2/ThreadManagementService.ts";

/** Only the thread-management entry points a spoken request needs. */
export type VoiceDelegationThreads = Pick<
  ThreadManagementServiceShape,
  "getThreadShell" | "sendToThread" | "waitForThread" | "getThreadRecords"
>;

/** Matches the realtime voice call's own budget for one delegated request. */
const VOICE_REQUEST_TIMEOUT_MS = 10 * 60 * 1_000;

const unavailable = (message: string) =>
  new VoiceApiError({ reason: "upstream_unavailable", message });

const describe = (error: unknown): string => {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { readonly message: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return "The selected agent could not be reached.";
};

/** A reconnect can check the actual thread without starting or steering a turn. */
export const voiceTaskStatus = Effect.fn("voiceTaskStatus")(function* (
  threads: VoiceDelegationThreads,
  threadId: ThreadId,
  instanceId: string,
) {
  const shell = yield* threads.getThreadShell(threadId);
  if (!shell || shell.archivedAt !== null || shell.modelSelection.instanceId !== instanceId)
    return "This task isn't available to this Codex account.";
  const runId = shell.activeRunId ?? shell.latestRunId;
  if (!runId) return "No requests yet in this task.";
  const { runs, messages } = yield* threads.getThreadRecords(threadId, ["runs", "messages"], {
    runIds: [runId],
    messageRunIds: [runId],
    messageRoles: ["assistant"],
  });
  const run = runs.find((entry) => entry.id === runId);
  if (!run || run.providerInstanceId !== instanceId)
    return "This run isn't available to this Codex account.";
  const latest = messages.findLast(
    (message) =>
      message.runId === runId && message.role === "assistant" && message.text.trim().length > 0,
  );
  return [run.status, latest?.text.slice(0, 2000)].filter(Boolean).join("\n");
});

/**
 * Run one spoken request as a normal turn in `threadId` and resolve with the
 * text the selected agent produced, so voice never becomes a second way to
 * reach a provider.
 */
export const delegateVoiceRequest = Effect.fn("delegateVoiceRequest")(function* (
  threads: VoiceDelegationThreads,
  threadId: ThreadId,
  instanceId: string,
  prompt: string,
  client?: MessageClient,
  announced?: Set<RunId>,
) {
  const shell = yield* threads
    .getThreadShell(threadId)
    .pipe(Effect.mapError((error) => unavailable(describe(error))));
  if (shell === null || shell.archivedAt !== null) {
    return yield* unavailable("Open an existing, active Promptician task before starting voice.");
  }
  if (shell.modelSelection.instanceId !== instanceId) {
    return yield* unavailable(
      "Select the Codex account used for this call in the thread before asking it to work.",
    );
  }
  if (shell.activeRunId !== null) {
    const { runs } = yield* threads
      .getThreadRecords(threadId, ["runs"], {
        runIds: [shell.activeRunId],
      })
      .pipe(Effect.mapError((error) => unavailable(describe(error))));
    const active = runs.find((run) => run.id === shell.activeRunId);
    if (!active || active.providerInstanceId !== instanceId) {
      return yield* unavailable("The active task must use the same Codex account as this call.");
    }
  }
  // Pin the checked selection so a concurrent provider switch cannot redirect a spoken turn.
  const sent = yield* threads
    .sendToThread({
      projectId: shell.projectId,
      commandId: CommandId.make(`voice:${NodeCrypto.randomUUID()}`),
      threadId,
      messageId: MessageId.make(NodeCrypto.randomUUID()),
      modelSelection: shell.modelSelection,
      text: prompt,
      titleSeed: truncate(prompt.replace(/\s+/gu, " ")),
      ...(client ? { context: { version: 1 as const, records: [], client } } : {}),
      attachments: [],
      mode: "auto",
      createdBy: "user",
      creationSource: "web",
    })
    .pipe(Effect.mapError((error) => unavailable(describe(error))));
  const waited = yield* threads
    .waitForThread({
      projectId: shell.projectId,
      threadId,
      runId: sent.run.id,
      timeoutMs: VOICE_REQUEST_TIMEOUT_MS,
    })
    .pipe(Effect.mapError((error) => unavailable(describe(error))));
  if (waited.timedOut || waited.run === null) {
    return yield* unavailable(
      "The selected agent is still working. Check the task for its answer.",
    );
  }
  if (waited.run.providerInstanceId !== instanceId) {
    return yield* unavailable("The resulting turn belongs to a different account.");
  }
  if (waited.run.status !== "completed") {
    const latest = yield* threads.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));
    return yield* unavailable(
      latest?.lastError ?? "The selected agent's turn stopped before completing.",
    );
  }
  // A queued message can be promoted into an existing run while we wait.
  const answerRunId = waited.run.id;
  // Only this run's messages: a provider can still be flushing the previous
  // turn's messages when this one starts, and voice must never read those out.
  const records = yield* threads
    .getThreadRecords(threadId, ["messages"], {
      messageRunIds: [answerRunId],
      messageRoles: ["assistant"],
    })
    .pipe(Effect.mapError((error) => unavailable(describe(error))));
  const answer = records.messages
    .filter((message) => message.role === "assistant" && message.runId === answerRunId)
    .map((message) => message.text.trim())
    .filter((text) => text.length > 0)
    .join("\n\n");
  // Several spoken instructions can finish in one turn. Speak its answer once per call.
  if (announced?.has(answerRunId)) return "";
  announced?.add(answerRunId);
  return answer || "The agent completed without a text response. Check the task for results.";
});
