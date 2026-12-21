import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import type { KeyboardEvent } from "react";

import { cn } from "../../lib/utils";
import { getSettingsTabGroup, visibleSettingsTabs, type SettingsPath } from "./settingsSearch";
import { useHasMcpGatewayEnvironment } from "./useAvailableSettingsSearchItems";
import { useSettingsSectionPrefetch } from "./useSettingsSectionPrefetch";

export function SettingsPageTabs({ pathname }: { readonly pathname: string }) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const preloadSection = useSettingsSectionPrefetch();
  const hasMcpGateway = useHasMcpGatewayEnvironment();
  const group = getSettingsTabGroup(pathname);
  if (group === null) return null;

  const tabs = visibleSettingsTabs(group, hasMcpGateway, pathname);
  if (tabs.length < 2) return null;

  const activeIndex = tabs.findIndex(
    (tab) => pathname === tab.to || pathname.startsWith(`${tab.to}/`),
  );

  const openTab = (to: SettingsPath) => {
    if (pathname === to) return;
    void navigate({
      to,
      hash: "",
      replace: true,
      hashScrollIntoView: false,
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0 && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const currentIndex = activeIndex >= 0 ? activeIndex : 0;
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (currentIndex + step + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    openTab(nextTab.to);
    const nextButton = event.currentTarget.querySelector<HTMLButtonElement>(
      `[data-settings-tab="${nextTab.to}"]`,
    );
    nextButton?.focus();
  };

  return (
    <div className="shrink-0 border-b border-border/60 bg-background/60 px-5">
      <div
        role="tablist"
        aria-label={gt`${{ section: m(group.label) }} sections`}
        onKeyDown={handleKeyDown}
        className="-mb-px flex items-center gap-1 overflow-x-auto"
      >
        {tabs.map((tab, index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={tab.to}
              type="button"
              role="tab"
              data-settings-tab={tab.to}
              aria-selected={isActive}
              tabIndex={isActive || (activeIndex < 0 && index === 0) ? 0 : -1}
              onPointerEnter={() => preloadSection(tab.to)}
              onFocus={() => preloadSection(tab.to)}
              onClick={() => openTab(tab.to)}
              className={cn(
                "relative shrink-0 border-b-2 px-3 py-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                isActive
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {m(tab.label)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
