const { precomputeMessages, lowerTaggedTemplates } = require("@generaltranslation/compiler/babel");

const SOURCE_NAME = "T3 Code";

// Source text names the product "T3 Code", and that English text keys every translation, so a
// build with its own name (T3CODE_APP_NAME) swaps it in here instead of in the source. A swapped
// sentence no longer matches its catalog key and renders in English in every language. Metro
// keeps transformed files, so clear its cache after changing the name.
function productNamePlugin(productName) {
  const swap = (text) => text.replaceAll(SOURCE_NAME, productName);
  return {
    name: "t3code-product-name",
    visitor: {
      StringLiteral(path) {
        if (!path.node.value.includes(SOURCE_NAME)) return;
        path.node.value = swap(path.node.value);
        delete path.node.extra;
      },
      JSXText(path) {
        if (!path.node.value.includes(SOURCE_NAME)) return;
        path.node.value = swap(path.node.value);
        delete path.node.extra;
      },
      TemplateElement(path) {
        const { value } = path.node;
        if (!value.raw.includes(SOURCE_NAME)) return;
        path.node.value = { raw: swap(value.raw), cooked: swap(value.cooked ?? value.raw) };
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
