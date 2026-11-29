import { resolveDesktopDistroIdentity } from "./desktop-distro.ts";
import kept from "./product-name-kept.json" with { type: "json" };

const SOURCE_NAME = "T3 Code";
const QUOTE = /["'`]/;

// product-name-kept.json lists what makes the name something code or another program reads, not
// a sentence. followedBy: the official channel builds, the prefix a linked server labels its
// session with (and the dialog that quotes it), a shortcut file, T3's own site. precededBy: markers this app wrote into files it must still recognise, and
// `key=value` fields. files: `t3 update` installs upstream's own CLI release, so its messages
// keep upstream's name. apps/mobile/babel.config.js reads the same file.
function isKept(text: string, at: number, keepBareName: boolean): boolean {
  const before = text.slice(Math.max(0, at - 12), at);
  const after = text.slice(at + SOURCE_NAME.length, at + SOURCE_NAME.length + 20);
  const quote = before.slice(-1);
  if (keepBareName && QUOTE.test(quote) && after.startsWith(quote)) return true;
  return (
    kept.followedBy.some((suffix) => after.startsWith(suffix)) ||
    kept.precededBy.some((prefix) => before.endsWith(prefix))
  );
}

/**
 * Swaps "T3 Code" for the build's name, leaving the names code depends on. With `keepBareName`
 * a literal that is only the name stays too: the server and the desktop shell hand those to
 * other programs (a client name, a git author), where the web client only displays them.
 */
export function swapProductName(
  text: string,
  productName: string,
  options: { readonly keepBareName: boolean },
): string {
  return text.replaceAll(SOURCE_NAME, (match, at: number) =>
    isKept(text, at, options.keepBareName) ? match : productName,
  );
}

// The server and the desktop shell write messages the user reads (notifications, start-up pages,
// notes to agents). Their source says "T3 Code", like the web client's, so a distro's name is
// swapped in while bundling; renaming in source would conflict with every upstream update.
export function productNameSwapPlugin(
  productName: string = resolveDesktopDistroIdentity().productName,
) {
  if (productName === SOURCE_NAME) return [];
  return [
    {
      name: "t3code:product-name",
      transform(code: string, id: string) {
        if (/[\\/]node_modules[\\/]/.test(id) || !code.includes(SOURCE_NAME)) return null;
        const path = id.replaceAll("\\", "/");
        if (kept.files.some((file) => path.endsWith(`/${file}`))) return null;
        const swapped = swapProductName(code, productName, { keepBareName: true });
        return swapped === code ? null : { code: swapped, map: null };
      },
    },
  ];
}
