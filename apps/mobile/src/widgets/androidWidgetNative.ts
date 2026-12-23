import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { parseDashboardKinds, type AndroidDashboardKind } from "./androidWidgetDashboard";

export interface AndroidWidgetExpiryDashboardModule {
  readonly dashboardKinds?: () => readonly string[];
  readonly publishDashboard?: (json: string) => Promise<void>;
}

const EMPTY_DASHBOARD_KINDS: ReadonlySet<AndroidDashboardKind> = new Set();

function getDashboardNativeModule(): AndroidWidgetExpiryDashboardModule | null {
  if (Platform.OS !== "android") return null;
  return requireOptionalNativeModule<AndroidWidgetExpiryDashboardModule>("T3WidgetExpiry");
}

export function readInstalledDashboardKinds(): ReadonlySet<AndroidDashboardKind> {
  const native = getDashboardNativeModule();
  if (
    typeof native?.dashboardKinds !== "function" ||
    typeof native.publishDashboard !== "function"
  ) {
    return EMPTY_DASHBOARD_KINDS;
  }
  try {
    return parseDashboardKinds(native.dashboardKinds());
  } catch {
    return EMPTY_DASHBOARD_KINDS;
  }
}

export function publishAndroidWidgetDashboard(json: string): boolean {
  const native = getDashboardNativeModule();
  if (typeof native?.publishDashboard !== "function") return false;
  try {
    void native.publishDashboard(json).catch((error: unknown) => {
      console.warn("Could not update Android widgets", error);
    });
    return true;
  } catch (error: unknown) {
    console.warn("Could not publish Android dashboard widgets", error);
    return false;
  }
}
