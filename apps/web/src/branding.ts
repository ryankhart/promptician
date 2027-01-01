import type { DesktopAppBranding } from "@t3tools/contracts/ipc";
import { releaseChannelOf } from "@t3tools/shared/releaseResource";
import {
  formatAppDisplayName,
  formatDisplayedAppVersion,
  resolveHostedAppChannelLabel,
  resolveWebAppStageLabel,
} from "./branding.logic";

function readInjectedDesktopAppBranding(): DesktopAppBranding | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window.desktopBridge?.getAppBranding() ?? null;
}

const injectedDesktopAppBranding = readInjectedDesktopAppBranding();
const hostedAppChannel = import.meta.env.VITE_HOSTED_APP_CHANNEL?.trim().toLowerCase();

export const HOSTED_APP_CHANNEL =
  hostedAppChannel === "latest" || hostedAppChannel === "nightly" ? hostedAppChannel : null;
export const HOSTED_APP_CHANNEL_LABEL = resolveHostedAppChannelLabel(HOSTED_APP_CHANNEL);
const configuredBaseName =
  injectedDesktopAppBranding?.baseName ?? import.meta.env.VITE_APP_BASE_NAME?.trim();
export const APP_BASE_NAME = configuredBaseName ?? "T3 Code";
// The fork ships one release channel. A desktop build says so directly; for
// anything else, only an explicitly named non-MT build has update tracks.
export const APP_HAS_UPDATE_TRACKS =
  injectedDesktopAppBranding?.singleReleaseChannel === undefined
    ? (configuredBaseName ?? "MT Code") !== "MT Code"
    : !injectedDesktopAppBranding.singleReleaseChannel;

const resolvedStageLabel =
  injectedDesktopAppBranding?.stageLabel ??
  import.meta.env.VITE_APP_STAGE_LABEL?.trim() ??
  resolveWebAppStageLabel({
    hostedAppChannel: APP_HAS_UPDATE_TRACKS ? HOSTED_APP_CHANNEL : null,
    development: import.meta.env.DEV,
  });

export const APP_STAGE_LABEL =
  !APP_HAS_UPDATE_TRACKS && resolvedStageLabel === "Nightly"
    ? import.meta.env.DEV
      ? "Dev"
      : "Beta"
    : resolvedStageLabel;
export const APP_DISPLAY_NAME =
  injectedDesktopAppBranding?.displayName ??
  import.meta.env.VITE_APP_DISPLAY_NAME?.trim() ??
  (APP_HAS_UPDATE_TRACKS
    ? formatAppDisplayName({ baseName: APP_BASE_NAME, stageLabel: APP_STAGE_LABEL })
    : APP_BASE_NAME);
export const DESKTOP_CLIENT_LABEL =
  injectedDesktopAppBranding?.desktopClientLabel ?? `${APP_DISPLAY_NAME} Desktop`;
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
export const APP_DISPLAY_VERSION = formatDisplayedAppVersion({
  version: APP_VERSION,
  stripNightlyPrerelease: !APP_HAS_UPDATE_TRACKS,
});
// This fork: the download link and the star prompt go to where this build is published.
export const APP_GITHUB_REPOSITORY = "ryankhart/promptician";
export const DESKTOP_DOWNLOAD_URL = `https://github.com/${APP_GITHUB_REPOSITORY}/releases/latest`;
// PR previews can't mark themselves in APP_VERSION without breaking the version-skew check against the server.
export const RELEASE_CHANNEL =
  import.meta.env.DEV || import.meta.env.VITE_RELEASE_CHANNEL === "dev"
    ? "dev"
    : import.meta.env.VITE_RELEASE_CHANNEL === "preview"
      ? "preview"
      : releaseChannelOf(APP_VERSION);
// This fork's phone app is an Android APK attached to its releases, not a store listing. The
// list, not the latest release: a new release gets its APK about half an hour after it appears.
export const MOBILE_APP_URL = `https://github.com/${APP_GITHUB_REPOSITORY}/releases`;
