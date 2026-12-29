import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

// Windows installs also include Linux tools for WSL. Both Cursor packages
// advertise "rg", and pnpm can pick Linux for all three launchers. PowerShell
// then asks Windows to open the ELF file. Keep the shell launcher for WSL.
// oxlint-disable-next-line t3code/no-global-process-runtime -- pnpm runs prepare outside the app runtime.
if (process.platform === "win32") {
  const modules = NodePath.resolve("node_modules");
  const windows = "sdk-win32-x64";
  if (NodeFS.existsSync(NodePath.join(modules, "@cursor", windows, "bin", "rg.exe"))) {
    for (const name of ["rg.ps1", "rg.cmd"]) {
      const file = NodePath.join(modules, ".bin", name);
      if (!NodeFS.lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      const original = NodeFS.readFileSync(file, "utf8");
      const fixed = original.replaceAll(
        /@cursor([/\\])sdk-linux-x64\1bin\1rg(?=")/g,
        `@cursor$1${windows}$1bin$1rg.exe`,
      );
      if (original !== fixed) NodeFS.writeFileSync(file, fixed);
    }
  }
}
