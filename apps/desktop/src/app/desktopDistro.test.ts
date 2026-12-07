// @effect-diagnostics nodeBuiltinImport:off - builds a throwaway packaged-app folder on disk for a synchronous reader.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, assert, describe, it } from "@effect/vitest";

import { desktopAppDisplayName, desktopReleasesUrl } from "./desktopDistro.ts";

const electronProcess = process as { resourcesPath?: string };
const originalResourcesPath = electronProcess.resourcesPath;

function packagedResources(manifest: object): string {
  const resources = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-distro-"));
  NodeFS.mkdirSync(NodePath.join(resources, "app.asar"));
  NodeFS.writeFileSync(
    NodePath.join(resources, "app.asar", "package.json"),
    JSON.stringify(manifest),
  );
  return resources;
}

describe("desktop distro of the running build", () => {
  afterEach(() => {
    if (originalResourcesPath === undefined) delete electronProcess.resourcesPath;
    else electronProcess.resourcesPath = originalResourcesPath;
  });

  // 0.1.6804 signed in to its own server as "T3 Code Desktop": callers pass no app path.
  it("names a packaged munim build Promptician without being told the app path", () => {
    electronProcess.resourcesPath = packagedResources({ t3DesktopDistro: "munim" });
    assert.strictEqual(desktopAppDisplayName({}), "Promptician");
    assert.strictEqual(desktopReleasesUrl({}), "https://github.com/ryankhart/promptician/releases");
  });

  it("keeps the upstream name and releases for a default build", () => {
    electronProcess.resourcesPath = packagedResources({});
    assert.strictEqual(desktopAppDisplayName({}), "T3 Code");
    assert.strictEqual(desktopReleasesUrl({}), "https://github.com/pingdotgg/t3code/releases");
  });

  it("falls back to the default distro outside a packaged app", () => {
    delete electronProcess.resourcesPath;
    assert.strictEqual(desktopAppDisplayName({}), "T3 Code");
  });
});
