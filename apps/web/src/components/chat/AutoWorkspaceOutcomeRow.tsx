import { T, useMessages } from "gt-react";
import {
  autoWorkspaceOutcomeLabel,
  type AutoWorkspaceOutcome,
} from "@t3tools/client-runtime/auto-workspace";

export function AutoWorkspaceOutcomeRow({ outcome }: { outcome: AutoWorkspaceOutcome }) {
  const m = useMessages();
  return (
    <details className="px-1 py-1 text-xs text-muted-foreground">
      <summary className="min-h-8 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
        {autoWorkspaceOutcomeLabel(outcome, m)}
        <span aria-hidden="true">{" · "}</span>
        <span className="ml-2 underline decoration-dotted underline-offset-4">
          <T>Details</T>
        </span>
      </summary>
      <p className="max-w-prose whitespace-pre-wrap py-2">{outcome.reason}</p>
      {outcome.fallback ? (
        <p className="pb-2">
          <T>Auto used the default workspace.</T>
        </p>
      ) : null}
    </details>
  );
}
