import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { htmlRenderFileName, HTML_RENDER_FULLSCREEN_PARAM } from "@t3tools/shared/htmlRender";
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
  );
  if (!first) return null;
  const title = first.title;
  const url = active && asset._tag === "Success" ? new URL(asset.url, window.location.href) : null;
  if (url && url.protocol !== "blob:") url.searchParams.set(HTML_RENDER_FULLSCREEN_PARAM, "");
  return (
    <div className="mb-1 flex min-w-0 items-center gap-2">
      {items.length === 1 ? (
        <div className="grid min-w-0">
          <Button size="sm" variant="secondary" onClick={() => select(first.attachmentId)}>
            <ClipboardListIcon />
            <span className="truncate">{gt`Resume ${{ title }}`}</span>
          </Button>
        </div>
      ) : (
        <Menu modal={false}>
          <MenuTrigger render={<Button size="sm" variant="secondary" />}>
            <ClipboardListIcon />
            {gt`Resume`} ({items.length})<ChevronDownIcon />
          </MenuTrigger>
          <MenuPopup side="top" align="start">
            {items.map((item) => (
              <MenuItem key={item.attachmentId} onClick={() => select(item.attachmentId)}>
                <span className="max-w-72 truncate">{item.title}</span>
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
      {active && asset._tag === "Failure" ? <span role="alert">{gt`Page unavailable`}</span> : null}
    </div>
  );
}
