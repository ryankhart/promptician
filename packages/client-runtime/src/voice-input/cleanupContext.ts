import type { SpeechCleanupContext } from "@t3tools/contracts/speech";
import type { OrchestrationV2ConversationMessage } from "@t3tools/contracts/orchestrationV2";

export function speechCleanupContext(
  project: string | null | undefined,
  model: string,
  messages: readonly OrchestrationV2ConversationMessage[] = [],
): SpeechCleanupContext {
  const recent: string[] = [];
  for (let i = messages.length - 1; i >= 0 && recent.length < 3 && i >= messages.length - 16; i--) {
    const message = messages[i]!;
    if (
      message.role === "system" ||
      message.streaming ||
      message.workflowScript ||
      message.notification ||
      message.delegatedCompletion ||
      message.senderThreadId ||
      message.scheduledTaskId ||
      message.idleCompaction
    )
      continue;
    const excerpt = message.text.slice(-400).trim();
    if (excerpt) recent.unshift(excerpt);
  }
  return { project: project?.slice(0, 100) ?? "", model: model.slice(0, 100), recent };
}
