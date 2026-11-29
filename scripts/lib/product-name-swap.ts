import { resolveDesktopDistroIdentity } from "./desktop-distro.ts";

const SOURCE_NAME = "T3 Code";

// Text right after the name that makes it something code or another program reads, not a
// sentence: the official channel builds, a peer's client label, a shortcut file, T3's own site.
const KEPT_BEFORE = [
  " (Alpha)",
  " (Beta)",
  " (Nightly)",
  " (Dev)",
  " · ",
  " Server.lnk",
  "](https://t3.codes",
];
// Text right before it: markers this app wrote into files it must still recognise, and
// `key=value` fields (a desktop entry's Name=, a regex matching one).
const KEPT_AFTER = ["Written by ", "Added by ", "=", "=\\s*"];
const QUOTE = /["'`]/;

function isKept(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 12), at);
  const after = text.slice(at + SOURCE_NAME.length, at + SOURCE_NAME.length + 20);
  // A literal that is only the name is handed to something else: a client name, a git author.
  const quote = before.slice(-1);
  if (QUOTE.test(quote) && after.startsWith(quote)) return true;
  return (
    KEPT_BEFORE.some((suffix) => after.startsWith(suffix)) ||
    KEPT_AFTER.some((prefix) => before.endsWith(prefix))
  );
}

/** Swaps "T3 Code" for the build's name in sentences, leaving the names code depends on. */
export function swapProductName(text: string, productName: string): string {
  return text.replaceAll(SOURCE_NAME, (match, at: number) =>
    isKept(text, at) ? match : productName,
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
        const swapped = swapProductName(code, productName);
        return swapped === code ? null : { code: swapped, map: null };
      },
    },
  ];
}
