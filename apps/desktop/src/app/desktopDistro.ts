// oxlint-disable effecttsgo/node-builtin-import -- pre-ready distro resolution reads the packaged package.json synchronously before app services exist.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export type DesktopDistroId = "default" | "munim";

export interface RuntimeDesktopDistro {
  readonly id: DesktopDistroId;
  readonly baseName: string;
  readonly userDataDirName: string;
  readonly legacyUserDataDirName: string;
  readonly defaultHomeDirName: string;
  readonly appUserModelId: string;
  readonly linuxDesktopEntryName: string;
  readonly linuxWmClass: string;
  /** Where this build's installers are published, for "download it again" links. */
  readonly releasesUrl: string;
}

// Packaged Electron keeps the app at resources/app.asar. Callers that only want a name pass
// no app path, and without this they would get the default distro's "T3 Code".
function packagedAppPath(): string | undefined {
  const resourcesPath = (process as { resourcesPath?: string }).resourcesPath;
  return resourcesPath ? NodePath.join(resourcesPath, "app.asar") : undefined;
}

function readPackagedDistro(appPath: string | undefined): DesktopDistroId | null {
  if (!appPath) return null;
  try {
    const raw = NodeFS.readFileSync(NodePath.join(appPath, "package.json"), "utf8");
    const pkg = JSON.parse(raw) as { t3DesktopDistro?: string };
    if (pkg.t3DesktopDistro === "munim") return "munim";
  } catch {
    // unpackaged / missing
  }
  return null;
}

export function resolveRuntimeDesktopDistroId(input: {
  readonly env: NodeJS.ProcessEnv;
  readonly appPath?: string | undefined;
  readonly isDevelopment: boolean;
}): DesktopDistroId {
  if (input.env.T3CODE_DESKTOP_DISTRO?.trim() === "munim") return "munim";
  if (!input.isDevelopment) {
    const packaged = readPackagedDistro(input.appPath);
    if (packaged) return packaged;
  }
  return "default";
}

export function resolveRuntimeDesktopDistro(input: {
  readonly env: NodeJS.ProcessEnv;
  readonly appPath?: string | undefined;
  readonly isDevelopment: boolean;
}): RuntimeDesktopDistro {
  const id = resolveRuntimeDesktopDistroId(input);
  if (id === "munim") {
    return {
      id,
      // Shown as Promptician; the data dirs and ids below stay MT.
      baseName: "Promptician",
      userDataDirName: input.isDevelopment ? "mt-dev" : "mt",
      legacyUserDataDirName: input.isDevelopment ? "MT Code (Dev)" : "MT Code (Alpha)",
      defaultHomeDirName: ".mt",
      appUserModelId: input.isDevelopment ? "com.munim.mtcode.dev" : "com.munim.mtcode",
      linuxDesktopEntryName: input.isDevelopment ? "mtcode-dev.desktop" : "mtcode.desktop",
      linuxWmClass: input.isDevelopment ? "mtcode-dev" : "mtcode",
      releasesUrl: "https://github.com/ryankhart/promptician/releases",
    };
  }
  return {
    id,
    baseName: "T3 Code",
    userDataDirName: input.isDevelopment ? "t3code-dev" : "t3code",
    legacyUserDataDirName: input.isDevelopment ? "T3 Code (Dev)" : "T3 Code (Alpha)",
    defaultHomeDirName: ".t3",
    appUserModelId: input.isDevelopment ? "com.t3tools.t3code.dev" : "com.t3tools.t3code",
    linuxDesktopEntryName: input.isDevelopment ? "t3code-dev.desktop" : "t3code.desktop",
    linuxWmClass: input.isDevelopment ? "t3code-dev" : "t3code",
    releasesUrl: "https://github.com/pingdotgg/t3code/releases",
  };
}

function packagedDistro(env: NodeJS.ProcessEnv, appPath: string | undefined): RuntimeDesktopDistro {
  return resolveRuntimeDesktopDistro({
    env,
    appPath: appPath ?? packagedAppPath(),
    isDevelopment: false,
  });
}

export function desktopClientLabel(appName: string, hostname: string): string {
  const host = hostname.trim();
  return host ? `${appName} Desktop (${host})` : `${appName} Desktop`;
}

/** The releases page of the running build. */
export function desktopReleasesUrl(env: NodeJS.ProcessEnv = process.env, appPath?: string): string {
  return packagedDistro(env, appPath).releasesUrl;
}

/**
 * The product name for messages the user reads, resolved from the running
 * build. Main-process code that only needs a name (an error dialog, a keyring
 * hint) can call this instead of threading DesktopEnvironment through.
 */
export function desktopAppDisplayName(
  env: NodeJS.ProcessEnv = process.env,
  appPath?: string,
): string {
  return packagedDistro(env, appPath).baseName;
}
