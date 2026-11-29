const { precomputeMessages, lowerTaggedTemplates } = require("@generaltranslation/compiler/babel");
const kept = require("../../scripts/lib/product-name-kept.json");

const SOURCE_NAME = "T3 Code";
// The usage widget's texts call the app just "T3" ("Open T3 to refresh"). Elsewhere "T3" also
// means T3's team, account or home folder, so only the widget files get this swap.
const WIDGET_FILE = /[\\/]src[\\/]widgets[\\/]/;
const SHORT_NAME = /\bT3\b(?! Code| Connect)/g;

// The rules scripts/lib/product-name-swap.ts applies for a client: every "T3 Code" except the
// names another side matches on (product-name-kept.json).
function swapText(text, productName, filename) {
  const swapped = text.replaceAll(SOURCE_NAME, (match, at) => {
    const before = text.slice(Math.max(0, at - 12), at);
    const after = text.slice(at + SOURCE_NAME.length, at + SOURCE_NAME.length + 20);
    const isKept =
      kept.followedBy.some((suffix) => after.startsWith(suffix)) ||
      kept.precededBy.some((prefix) => before.endsWith(prefix));
    return isKept ? match : productName;
  });
  return WIDGET_FILE.test(filename ?? "") ? swapped.replace(SHORT_NAME, productName) : swapped;
}

// Source text names the product "T3 Code", and that English text keys every translation, so a
// build with its own name (T3CODE_APP_NAME) swaps it in here instead of in the source. A swapped
// sentence no longer matches its catalog key and renders in English in every language. Metro
// keeps transformed files, so clear its cache after changing the name.
function productNamePlugin(productName) {
  const swap = (text, state) => swapText(text, productName, state.filename);
  return {
    name: "t3code-product-name",
    visitor: {
      StringLiteral(path, state) {
        const value = swap(path.node.value, state);
        if (value === path.node.value) return;
        path.node.value = value;
        delete path.node.extra;
      },
      JSXText(path, state) {
        const value = swap(path.node.value, state);
        if (value === path.node.value) return;
        path.node.value = value;
        delete path.node.extra;
      },
      TemplateElement(path, state) {
        const { value } = path.node;
        const raw = swap(value.raw, state);
        if (raw === value.raw) return;
        path.node.value = { raw, cooked: swap(value.cooked ?? value.raw, state) };
      },
    },
  };
}

module.exports = function (api) {
  const productName = process.env.T3CODE_APP_NAME?.trim() || SOURCE_NAME;
  api.cache(() => productName);
  return {
    // GT's plugins run before the preset's compiler. The first hashes each message at build time,
    // which Hermes is slow to do on a phone. The second turns tagged templates into calls: React
    // Compiler skips a component that holds a tagged template with a value in it.
    plugins: [
      precomputeMessages,
      lowerTaggedTemplates,
      ...(productName === SOURCE_NAME ? [] : [productNamePlugin(productName)]),
    ],
    presets: [["babel-preset-expo", { unstable_transformImportMeta: true }]],
  };
};
module.exports.swapText = swapText;
module.exports.productNamePlugin = productNamePlugin;
