import type { Element, ElementContent, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vite-plus/test";

import { applyDiffWordHighlights } from "./diffWordHighlights";

/** Builds the pre > code > line > token shape the chat highlighter produces. */
function highlightedRoot(code: string): Root {
  const lines: ElementContent[] = code.split("\n").map((line): Element => ({
    type: "element",
    tagName: "span",
    properties: { className: ["line"] },
    children: [
      {
        type: "element",
        tagName: "span",
        properties: {},
        children: [{ type: "text", value: line.slice(0, 1) }],
      },
      {
        type: "element",
        tagName: "span",
        properties: {},
        children: [{ type: "text", value: line.slice(1) }],
      },
    ],
  }));
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "pre",
        properties: {},
        children: [
          {
            type: "element",
            tagName: "code",
            properties: {},
            children: lines.flatMap((line, index) =>
              index === 0 ? [line] : [{ type: "text" as const, value: "\n" }, line],
            ),
          },
        ],
      },
    ],
  };
}

describe("applyDiffWordHighlights", () => {
  it("wraps changed words inside the existing token spans", () => {
    const code = ["-use high effort.", "+use xhigh effort."].join("\n");

    const html = toHtml(applyDiffWordHighlights(highlightedRoot(code), code));

    expect(html).toContain('<span class="chat-diff-word chat-diff-word-deletion">high</span>');
    expect(html).toContain('<span class="chat-diff-word chat-diff-word-addition">xhigh</span>');
  });

  it("keeps unchanged lines and leaves the input tree untouched", () => {
    const code = [" same", "-use high effort.", "+use xhigh effort."].join("\n");
    const root = highlightedRoot(code);
    const before = toHtml(root);
    const codeElement = (root.children[0] as Element).children[0] as Element;

    const result = applyDiffWordHighlights(root, code);
    const resultCode = (result.children[0] as Element).children[0] as Element;

    expect(toHtml(root)).toBe(before);
    expect(resultCode.children[0]).toBe(codeElement.children[0]);
  });

  it("returns the same tree when nothing changed word by word", () => {
    const code = ["+ only additions"].join("\n");
    const root = highlightedRoot(code);

    expect(applyDiffWordHighlights(root, code)).toBe(root);
  });
});
