import { DEFAULT_APP_DISPLAY_NAME, resolveAppDisplayName } from "../appDisplayName.ts";
import { rawAsset } from "../rawAsset.ts";

export type LoopbackAuthorizationStage = "dev" | "nightly" | "latest";

declare const __T3CODE_BUILD_CHANNEL__: "nightly" | "latest" | undefined;

function resolveLoopbackAuthorizationStage(): LoopbackAuthorizationStage {
  return typeof __T3CODE_BUILD_CHANNEL__ === "undefined" ? "dev" : __T3CODE_BUILD_CHANNEL__;
}

const template = rawAsset("cloud/cliAuth.raw.html");

const stageBrands = {
  dev: "T3 Code (Dev)",
  nightly: "T3 Code (Nightly)",
  latest: "T3 Code",
} as const satisfies Record<LoopbackAuthorizationStage, string>;

export function renderLoopbackAuthorizationCompleteHtml(
  stage: LoopbackAuthorizationStage = resolveLoopbackAuthorizationStage(),
): string {
  // A build under another name has no channels of its own; it shows its name.
  const appName = resolveAppDisplayName();
  const stageBrand = appName === DEFAULT_APP_DISPLAY_NAME ? stageBrands[stage] : appName;

  return template.replaceAll("__stage__", stage).replace("__brand__", stageBrand);
}
