import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { McpServerFailure } from "@t3tools/client-runtime/tools-settings";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { resolveThreadOpenRoute } from "../../lib/sideChatPane";
import { useThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { InlineButton } from "../ui/button";

export function McpFailureDescription({
  environmentId,
  failure,
  checkouts,
}: {
  readonly environmentId: EnvironmentId;
  readonly failure: McpServerFailure;
  readonly checkouts: ReadonlyMap<ProjectId, { readonly label: string }>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { provider, signIn, reportingThreadId } = failure;
  const threadId = signIn?.threadId ?? reportingThreadId;
  const ref = threadId ? scopeThreadRef(environmentId, threadId) : null;
  const thread = useThreadShell(ref);
  // Project-scoped failures already show the checkout beside the server name.
  const project = !failure.projectId && thread ? checkouts.get(thread.projectId)?.label : undefined;
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <span>
        {signIn ? gt`${{ provider }} needs a sign-in` : gt`Failed to start in ${{ provider }}`}
      </span>
      {ref ? (
        <InlineButton
          className="max-w-full text-left"
          data-mcp-failure-thread=""
          onClick={() => {
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(resolveThreadOpenRoute(ref, thread, false)),
            });
          }}
        >
          <span className="min-w-0 whitespace-normal text-left underline underline-offset-2 [overflow-wrap:anywhere]">
            {project ? <>{project} · </> : null}
            {thread?.title.trim() || gt`Open thread`}
          </span>
        </InlineButton>
      ) : null}
    </span>
  );
}
