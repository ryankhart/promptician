import { Link } from "@tanstack/react-router";
import { msg, useGT, useMessages, type Msg } from "gt-react";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { getSettingsTabGroup, SETTINGS_SECTION_LABELS, type SettingsPath } from "./settingsSearch";

const SETTINGS_LABEL = msg("Settings");

const SETTINGS_BREADCRUMB_LABELS: Readonly<Record<string, string | Msg>> = {
  ...SETTINGS_SECTION_LABELS,
  "/settings/diagnostics": msg("Diagnostics"),
  "/settings/open-source-licenses": msg("Open source licenses"),
};

interface BreadcrumbParent {
  readonly to: SettingsPath;
  readonly label: string | Msg;
}

const SETTINGS_DETAIL_PARENTS: Readonly<Record<string, BreadcrumbParent>> = {
  "/settings/diagnostics": {
    to: "/settings/maintenance",
    label: SETTINGS_SECTION_LABELS["/settings/maintenance"],
  },
  "/settings/open-source-licenses": {
    to: "/settings/about",
    label: SETTINGS_SECTION_LABELS["/settings/about"],
  },
};

function resolveBreadcrumb(pathname: string): {
  readonly parent: BreadcrumbParent | null;
  readonly current: string | Msg | null;
} {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized.startsWith("/settings/plugins/")) {
    const tabGroup = getSettingsTabGroup("/settings/plugins");
    return {
      parent: {
        to: "/settings/plugins",
        label: tabGroup?.label ?? SETTINGS_SECTION_LABELS["/settings/plugins"],
      },
      current: SETTINGS_SECTION_LABELS["/settings/plugins"],
    };
  }
  const detailParent = SETTINGS_DETAIL_PARENTS[normalized];
  if (detailParent) {
    return {
      parent: detailParent,
      current: SETTINGS_BREADCRUMB_LABELS[normalized] ?? null,
    };
  }
  const tabGroup = getSettingsTabGroup(normalized);
  if (tabGroup) {
    return {
      parent: { to: tabGroup.parentPath, label: tabGroup.label },
      current: SETTINGS_BREADCRUMB_LABELS[normalized] ?? null,
    };
  }
  return {
    parent: null,
    current: SETTINGS_BREADCRUMB_LABELS[normalized] ?? null,
  };
}

export function SettingsBreadcrumb({ pathname }: { pathname: string }) {
  const gt = useGT();
  const m = useMessages();
  const { parent, current } = resolveBreadcrumb(pathname);

  return (
    <WorkspaceBreadcrumb ariaLabel={gt`Settings breadcrumb`}>
      {current ? (
        <>
          <WorkspaceBreadcrumbItem>{m(SETTINGS_LABEL)}</WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator />
        </>
      ) : null}
      {parent ? (
        <>
          <WorkspaceBreadcrumbItem className="max-sm:hidden">
            <Link
              to={parent.to}
              className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {m(parent.label)}
            </Link>
          </WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator className="max-sm:hidden" />
        </>
      ) : null}
      <WorkspaceBreadcrumbItem current className="truncate">
        {m(current ?? SETTINGS_LABEL)}
      </WorkspaceBreadcrumbItem>
    </WorkspaceBreadcrumb>
  );
}
