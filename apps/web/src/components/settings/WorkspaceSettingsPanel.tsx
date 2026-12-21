import {
  DEFAULT_UNIFIED_SETTINGS,
  SidebarProjectSortOrder,
  TabLimit,
  type ChatAlignment,
  type ChatWidth,
  type HtmlPreviewWidth,
  type SidebarProjectGroupingMode,
} from "@t3tools/contracts/settings";
import * as Schema from "effect/Schema";
import { msg, part, plural, T, useGT, useMessages, type Msg } from "gt-react";
import { useRef } from "react";

import { ChatWidthSlider } from "../chat/ChatLayoutControl";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { RightPanelNarrowLayoutRow } from "./RightPanelNarrowLayoutRow";
import {
  isProjectGroupingEnabled,
  projectGroupingModeFromToggle,
  readLastEnabledProjectGroupingMode,
  rememberEnabledProjectGroupingMode,
} from "./SettingsPanels.logic";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { SidebarNavigationSettings } from "./SidebarNavigationSettings";
import { SidebarRowLayoutRow } from "./SidebarRowLayoutRow";
import { SidebarThreadListLayoutRow } from "./SidebarThreadListLayoutRow";
import { ThreadDetailsItemsRow } from "./ThreadDetailsItemsRow";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const SIDEBAR_PROJECT_SORT_ORDER_LABELS: Record<SidebarProjectSortOrder, string> = {
  updated_at: msg("Last user message"),
  created_at: msg("Created at"),
  manual: msg("Manual"),
};
const isSidebarProjectSortOrder = Schema.is(SidebarProjectSortOrder);
const TAB_LIMIT_CHOICES = TabLimit.literals;

const CHAT_WIDTH_LABELS: Record<ChatWidth, string | Msg> = {
  comfortable: msg("Comfortable"),
  wide: msg("Wide"),
  full: msg({ context: "chat width" })`Full`,
  custom: msg({ context: "chat width" })`Custom`,
};

const CHAT_ALIGNMENT_LABELS: Record<ChatAlignment, string | Msg> = {
  center: msg({ context: "chat alignment" })`Center`,
  start: msg({ context: "chat alignment" })`Left`,
};

const HTML_PREVIEW_WIDTH_LABELS: Record<HtmlPreviewWidth, string | Msg> = {
  chat: msg({ context: "HTML preview width" })`Match chat`,
  wide: CHAT_WIDTH_LABELS.wide,
  full: CHAT_WIDTH_LABELS.full,
};

export function WorkspaceSettingsPanel() {
  const gt = useGT();
  const m = useMessages();
  const setting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const lastEnabledProjectGroupingMode = useRef<SidebarProjectGroupingMode>(
    readLastEnabledProjectGroupingMode(),
  );
  const tabCountLabel = (count: number) =>
    gt`${plural({ count }, { one: part`${{ count }} tab`, other: part`${{ count }} tabs` })}`;

  return (
    <SettingsPageContainer>
      <SettingsSection id="navigation" title={gt`Navigation`}>
        <SidebarNavigationSettings />
        <SettingsRow
          {...setting("workspace-tabs")}
          description={gt`Show open threads as tabs along the top of the window. When off, the top bar shows the project and thread title and the sidebar lists every thread.`}
          resetAction={
            settings.tabsEnabled !== DEFAULT_UNIFIED_SETTINGS.tabsEnabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset tab bar to default`}
                onClick={() =>
                  updateSettings({ tabsEnabled: DEFAULT_UNIFIED_SETTINGS.tabsEnabled })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.tabsEnabled}
              onCheckedChange={(checked) => updateSettings({ tabsEnabled: Boolean(checked) })}
              aria-label={gt`Tab bar`}
            />
          }
        />
        {settings.tabsEnabled ? (
          <>
            <SettingsRow
              {...setting("workspace-tabs-new-thread")}
              description={gt`Show the New thread tab at the start of the tab bar. A new thread you haven't sent yet still gets a tab.`}
              resetAction={
                settings.tabsShowNewThreadTab !== DEFAULT_UNIFIED_SETTINGS.tabsShowNewThreadTab ? (
                  <SettingResetButton
                    ariaLabel={gt`Reset New thread tab to default`}
                    onClick={() =>
                      updateSettings({
                        tabsShowNewThreadTab: DEFAULT_UNIFIED_SETTINGS.tabsShowNewThreadTab,
                      })
                    }
                  />
                ) : null
              }
              control={
                <Switch
                  checked={settings.tabsShowNewThreadTab}
                  onCheckedChange={(checked) =>
                    updateSettings({ tabsShowNewThreadTab: Boolean(checked) })
                  }
                  aria-label={gt`New thread tab`}
                />
              }
            />
            <SettingsRow
              {...setting("workspace-tabs-limit")}
              description={gt`When a new tab opens past the limit, close the least recently used tabs to get back to the limit. Pinned tabs and the current thread stay open.`}
              resetAction={
                settings.tabLimit !== DEFAULT_UNIFIED_SETTINGS.tabLimit ? (
                  <SettingResetButton
                    ariaLabel={gt`Reset tab limit to default`}
                    onClick={() => updateSettings({ tabLimit: DEFAULT_UNIFIED_SETTINGS.tabLimit })}
                  />
                ) : null
              }
              control={
                <Select
                  value={settings.tabLimit === null ? "unlimited" : String(settings.tabLimit)}
                  onValueChange={(value) => {
                    if (value === "unlimited") {
                      updateSettings({ tabLimit: null });
                      return;
                    }
                    const limit = TAB_LIMIT_CHOICES.find((choice) => String(choice) === value);
                    if (limit !== undefined) updateSettings({ tabLimit: limit });
                  }}
                >
                  <SelectTrigger size="sm" className="w-full sm:w-44" aria-label={gt`Tab limit`}>
                    <SelectValue>
                      {settings.tabLimit === null
                        ? gt`Unlimited`
                        : tabCountLabel(settings.tabLimit)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="end" alignItemWithTrigger={false}>
                    <SelectItem hideIndicator value="unlimited">
                      {gt`Unlimited`}
                    </SelectItem>
                    {TAB_LIMIT_CHOICES.map((choice) => (
                      <SelectItem hideIndicator key={choice} value={String(choice)}>
                        {tabCountLabel(choice)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              }
            />
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection id="sidebar" title={gt`Sidebar`}>
        <SettingsRow
          {...setting("project-grouping")}
          description={<T>Combine matching repositories across environments.</T>}
          resetAction={
            settings.sidebarProjectGroupingMode !==
            DEFAULT_UNIFIED_SETTINGS.sidebarProjectGroupingMode ? (
              <SettingResetButton
                ariaLabel={gt`Reset project grouping to default`}
                onClick={() =>
                  updateSettings({
                    sidebarProjectGroupingMode: DEFAULT_UNIFIED_SETTINGS.sidebarProjectGroupingMode,
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={isProjectGroupingEnabled(settings.sidebarProjectGroupingMode)}
              onCheckedChange={(checked) => {
                if (!checked && settings.sidebarProjectGroupingMode !== "separate") {
                  lastEnabledProjectGroupingMode.current = settings.sidebarProjectGroupingMode;
                  rememberEnabledProjectGroupingMode(settings.sidebarProjectGroupingMode);
                }
                updateSettings({
                  sidebarProjectGroupingMode: projectGroupingModeFromToggle(
                    checked,
                    lastEnabledProjectGroupingMode.current,
                  ),
                });
              }}
              aria-label={gt`Project grouping`}
            />
          }
        />
        <SettingsRow
          {...setting("project-order")}
          description={<T>Order of projects in the sidebar project picker and command palette.</T>}
          resetAction={
            settings.sidebarProjectSortOrder !==
            DEFAULT_UNIFIED_SETTINGS.sidebarProjectSortOrder ? (
              <SettingResetButton
                ariaLabel={gt`Reset project order to default`}
                onClick={() =>
                  updateSettings({
                    sidebarProjectSortOrder: DEFAULT_UNIFIED_SETTINGS.sidebarProjectSortOrder,
                  })
                }
              />
            ) : null
          }
          control={
            <Select
              value={settings.sidebarProjectSortOrder}
              onValueChange={(value) => {
                if (isSidebarProjectSortOrder(value)) {
                  updateSettings({ sidebarProjectSortOrder: value });
                }
              }}
            >
              <SelectTrigger size="sm" className="w-full sm:w-44" aria-label={gt`Project order`}>
                <SelectValue>
                  {m(SIDEBAR_PROJECT_SORT_ORDER_LABELS[settings.sidebarProjectSortOrder])}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {SidebarProjectSortOrder.literals.map((sortOrder) => (
                  <SelectItem hideIndicator key={sortOrder} value={sortOrder}>
                    {m(SIDEBAR_PROJECT_SORT_ORDER_LABELS[sortOrder])}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
        <SettingsRow
          {...setting("working-shelf")}
          description={
            <T>
              Fold working and monitoring threads into a Working section. They return to the top of
              the inbox when they need you. The boring sidebar in Labs has no Working section.
            </T>
          }
          resetAction={
            settings.sidebarWorkingShelfEnabled !==
            DEFAULT_UNIFIED_SETTINGS.sidebarWorkingShelfEnabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset working section to default`}
                onClick={() =>
                  updateSettings({
                    sidebarWorkingShelfEnabled: DEFAULT_UNIFIED_SETTINGS.sidebarWorkingShelfEnabled,
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.sidebarWorkingShelfEnabled}
              onCheckedChange={(checked) =>
                updateSettings({ sidebarWorkingShelfEnabled: Boolean(checked) })
              }
              aria-label={gt`Working section`}
            />
          }
        />
        <SettingsRow
          {...setting("needs-you-button")}
          description={gt`A button with a count atop the sidebar listing every thread waiting on you, across all projects: questions and approvals first, then failed runs, then finished runs you haven't opened.`}
          resetAction={
            settings.sidebarNeedsYouEnabled !== DEFAULT_UNIFIED_SETTINGS.sidebarNeedsYouEnabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset needs you button to default`}
                onClick={() =>
                  updateSettings({
                    sidebarNeedsYouEnabled: DEFAULT_UNIFIED_SETTINGS.sidebarNeedsYouEnabled,
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.sidebarNeedsYouEnabled}
              onCheckedChange={(checked) =>
                updateSettings({ sidebarNeedsYouEnabled: Boolean(checked) })
              }
              aria-label={gt`Needs you button`}
            />
          }
        />
      </SettingsSection>

      <SettingsSection id="thread-list" title={gt`Thread list & rows`}>
        <SidebarThreadListLayoutRow />
        <SidebarRowLayoutRow />
        <ThreadDetailsItemsRow />
      </SettingsSection>

      <SettingsSection id="layout" title={gt`Chat & panels`}>
        <SettingsRow
          {...setting("chat-width")}
          description={gt`Set how wide messages and the composer can grow on large screens. Drag the slider for a custom width.`}
          resetAction={
            settings.chatWidth !== DEFAULT_UNIFIED_SETTINGS.chatWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset chat width to default`}
                onClick={() => updateSettings({ chatWidth: DEFAULT_UNIFIED_SETTINGS.chatWidth })}
              />
            ) : null
          }
          control={
            <div className="flex w-full flex-col gap-2 sm:w-88 sm:flex-row sm:items-center sm:gap-3">
              <ChatWidthSlider id="chat-custom-width" />
              <div className="w-full sm:w-44 sm:shrink-0">
                <Select
                  value={settings.chatWidth}
                  onValueChange={(value) => {
                    if (
                      value === "comfortable" ||
                      value === "wide" ||
                      value === "full" ||
                      value === "custom"
                    )
                      updateSettings({ chatWidth: value });
                  }}
                >
                  <SelectTrigger size="sm" className="w-full min-w-0" aria-label={gt`Chat width`}>
                    <SelectValue>{m(CHAT_WIDTH_LABELS[settings.chatWidth])}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="end" alignItemWithTrigger={false}>
                    <SelectItem value="comfortable">{gt`Comfortable (default)`}</SelectItem>
                    <SelectItem value="wide">{m(CHAT_WIDTH_LABELS.wide)}</SelectItem>
                    <SelectItem value="full">{m(CHAT_WIDTH_LABELS.full)}</SelectItem>
                    <SelectItem value="custom">{m(CHAT_WIDTH_LABELS.custom)}</SelectItem>
                  </SelectPopup>
                </Select>
              </div>
            </div>
          }
        />
        <SettingsRow
          {...setting("chat-alignment")}
          description={gt`Keep the chat at the left edge of its pane, so it stays put when a side panel opens or closes.`}
          resetAction={
            settings.chatAlignment !== DEFAULT_UNIFIED_SETTINGS.chatAlignment ? (
              <SettingResetButton
                ariaLabel={gt`Reset chat alignment to default`}
                onClick={() =>
                  updateSettings({ chatAlignment: DEFAULT_UNIFIED_SETTINGS.chatAlignment })
                }
              />
            ) : null
          }
          control={
            <div className="w-full sm:w-44">
              <Select
                value={settings.chatAlignment}
                onValueChange={(value) => {
                  if (value === "center" || value === "start")
                    updateSettings({ chatAlignment: value });
                }}
              >
                <SelectTrigger size="sm" className="w-full min-w-0" aria-label={gt`Chat alignment`}>
                  <SelectValue>{m(CHAT_ALIGNMENT_LABELS[settings.chatAlignment])}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="center">{gt`Center (default)`}</SelectItem>
                  <SelectItem value="start">{m(CHAT_ALIGNMENT_LABELS.start)}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
        <RightPanelNarrowLayoutRow />
        <SettingsRow
          {...setting("html-preview-width")}
          description={gt`Let HTML previews in a chat grow wider than its messages, which stay centered.`}
          resetAction={
            settings.htmlPreviewWidth !== DEFAULT_UNIFIED_SETTINGS.htmlPreviewWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset HTML preview width to default`}
                onClick={() =>
                  updateSettings({ htmlPreviewWidth: DEFAULT_UNIFIED_SETTINGS.htmlPreviewWidth })
                }
              />
            ) : null
          }
          control={
            <div className="w-full sm:w-44">
              <Select
                value={settings.htmlPreviewWidth}
                onValueChange={(value) => {
                  if (value === "chat" || value === "wide" || value === "full")
                    updateSettings({ htmlPreviewWidth: value });
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="w-full min-w-0"
                  aria-label={gt`HTML preview width`}
                >
                  <SelectValue>
                    {m(HTML_PREVIEW_WIDTH_LABELS[settings.htmlPreviewWidth])}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="chat">{gt`Match chat (default)`}</SelectItem>
                  <SelectItem value="wide">{m(HTML_PREVIEW_WIDTH_LABELS.wide)}</SelectItem>
                  <SelectItem value="full">{m(HTML_PREVIEW_WIDTH_LABELS.full)}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
