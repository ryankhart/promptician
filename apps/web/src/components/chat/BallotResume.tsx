import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  ballotDisplayTitle,
  htmlRenderFileName,
  HTML_RENDER_FULLSCREEN_PARAM,
} from "@t3tools/shared/htmlRender";
import { useGT } from "gt-react";
import { ClipboardListIcon, ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { useAssetUrlState } from "~/assets/assetUrls";
import { useUnfinishedBallots } from "~/unfinishedBallots";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuTrigger, MenuPopup } from "../ui/menu";
import { HtmlRenderDialog } from "./HtmlRenderDialog";

export function BallotResume({ thread }: { thread: ScopedThreadRef }) {
  const gt = useGT();
  const items = useUnfinishedBallots(scopedThreadKey(thread));
  const [selected, select] = useState<string | null>(null);
  const first = items[0];
  const active = items.find((item) => item.attachmentId === selected);
  const [revision, retry] = useState(0);
  const asset = useAssetUrlState(
    active ? thread.environmentId : null,
    active
      ? {
          _tag: "attachment",
          attachmentId: active.attachmentId,
          fileName: htmlRenderFileName(active.title),
          mimeType: "text/html",
          disposition: "inline",
        }
      : null,
    String(revision),
  );
  function open(id: string) {
    if (id === selected && asset._tag === "Failure") retry((n) => n + 1);
    else select(id);
  }
  if (!first) return null;
  const title = ballotDisplayTitle(first.title);
  const url = active && asset._tag === "Success" ? new URL(asset.url, window.location.href) : null;
  if (url && url.protocol !== "blob:") url.searchParams.set(HTML_RENDER_FULLSCREEN_PARAM, "");
  return (
    <div className="mb-2 px-1 flex flex-wrap min-w-0 items-center gap-2">
      {items.length === 1 ? (
        <div className="grid min-w-0 max-w-full">
          <Button size="sm" variant="outline" onClick={() => open(first.attachmentId)}>
            <ClipboardListIcon />
            <span className="truncate">{title ? gt`Resume · ${{ title }}` : gt`Resume`}</span>
          </Button>
        </div>
      ) : (
        <Menu modal={false}>
          <MenuTrigger render={<Button size="sm" variant="outline" />}>
            <ClipboardListIcon />
            {gt`Resume (${{ count: items.length }})`}
            <ChevronDownIcon className="size-3" />
          </MenuTrigger>
          <MenuPopup side="top" align="start">
            {items.map((item) => (
              <MenuItem key={item.attachmentId} onClick={() => open(item.attachmentId)}>
                <span className="max-w-72 truncate">
                  {ballotDisplayTitle(item.title) || gt`Ballot`}
                </span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      )}
      {active && url ? (
        <HtmlRenderDialog
          key={active.attachmentId}
          resume
          src={url.href}
          threadRef={thread}
          htmlRender={{ attachmentId: active.attachmentId, title: active.title, height: 600 }}
          onClose={() => select(null)}
        />
      ) : null}
      {active && asset._tag === "Failure" ? (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span role="alert">{gt`Page unavailable`}</span>
          <Button size="xs" variant="ghost" onClick={() => retry((n) => n + 1)}>{gt`Retry`}</Button>
          <Button size="xs" variant="ghost" onClick={() => select(null)}>{gt`Dismiss`}</Button>
        </div>
      ) : null}
    </div>
  );
}
