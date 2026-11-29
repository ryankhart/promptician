import { usePreviewPanelInlineSize } from "../../hooks/usePreviewPanelInlineSize";
import { useStackedPanelSize } from "../../hooks/useStackedPanelSize";
import type { StackedRightPanelPosition } from "../../rightPanelLayout";
import { RightPanelSheet } from "../RightPanelSheet";
import { RightPanelTabs, type RightPanelTabsProps } from "../RightPanelTabs";

type ChatRightPanelProps = Omit<
  RightPanelTabsProps,
  "mode" | "inlineSize" | "maximized" | "stacked"
> & {
  readonly sheet: boolean;
  /** Spans the window above or below the sidebar and chat; wins over `sheet`. */
  readonly stacked: StackedRightPanelPosition | null;
  readonly maximized: boolean;
  readonly workspaceLayoutElement: HTMLElement | null;
  readonly widthStorageKey: string;
  readonly sheetAnimationDurationMs: number;
  readonly onCloseSheet: () => void;
};

/**
 * The right panel, inline beside the chat column, stacked above or below the app in narrow
 * windows, or as a sheet on narrow layouts. Its size follows a resize drag every frame, so the
 * size state lives here rather than in ChatView.
 */
export function ChatRightPanel(props: ChatRightPanelProps) {
  const {
    sheet,
    stacked,
    workspaceLayoutElement,
    widthStorageKey,
    sheetAnimationDurationMs,
    onCloseSheet,
    maximized,
    layoutControls,
    ...tabs
  } = props;
  const inlineSize = usePreviewPanelInlineSize({
    container: workspaceLayoutElement,
    widthStorageKey,
  });
  const stackedSize = useStackedPanelSize({
    position: stacked,
    open: tabs.open === true,
    maximized,
  });
  if (stacked !== null) {
    return (
      <RightPanelTabs
        {...tabs}
        mode="inline"
        maximized={maximized}
        inlineSize={inlineSize}
        stacked={{ position: stacked, handlers: stackedSize.handlers }}
        {...(stacked === "bottom" && !maximized ? { layoutControls } : {})}
      />
    );
  }
  if (!sheet) {
    return <RightPanelTabs {...tabs} mode="inline" maximized={maximized} inlineSize={inlineSize} />;
  }
  return (
    <RightPanelSheet
      animationDurationMs={sheetAnimationDurationMs}
      open={tabs.open === true}
      onClose={onCloseSheet}
    >
      <RightPanelTabs
        {...tabs}
        mode="sheet"
        inlineSize={inlineSize}
        layoutControls={layoutControls}
      />
    </RightPanelSheet>
  );
}
