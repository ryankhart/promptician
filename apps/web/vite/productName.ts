// @effect-diagnostics nodeBuiltinImport:off - a Vite build plugin, outside any Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { Plugin } from "vite-plus";

import { resolveDesktopDistroIdentity } from "../../../scripts/lib/desktop-distro";
import { swapProductName } from "../../../scripts/lib/product-name-swap";

const SOURCE_NAME = "T3 Code";
// Copied from public/ as-is, so it never passes through `transform`.
const MANIFEST_FILE = "manifest.webmanifest";

// Source text names the product "T3 Code", and that English text keys every translation, so a
// distro's own name is swapped in while bundling instead of in the source. A swapped sentence
// no longer matches its catalog key and renders in English in every language.
export function productNamePlugin(
  productName: string = resolveDesktopDistroIdentity().productName,
): Plugin | undefined {
  if (productName === SOURCE_NAME) return undefined;
  const swap = (text: string) => swapProductName(text, productName, { keepBareName: false });
  return {
    name: "t3code:product-name",
    enforce: "pre",
    transform(code, id) {
      if (id.includes("/node_modules/") || !code.includes(SOURCE_NAME)) return null;
      return { code: swap(code), map: null };
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) => html.replace(/<title>[^<]*<\/title>/, `<title>${productName}</title>`),
    },
    writeBundle(options) {
      if (!options.dir) return;
      const manifest = NodePath.join(options.dir, MANIFEST_FILE);
      if (!NodeFS.existsSync(manifest)) return;
      NodeFS.writeFileSync(manifest, swap(NodeFS.readFileSync(manifest, "utf8")));
    },
  };
}
