import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import {
  computeDiffWordHighlights,
  type DiffLineWordHighlights,
} from "@t3tools/shared/diffWordHighlights";

function textOf(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textOf).join("");
  return "";
}

function markRanges(
  nodes: ReadonlyArray<ElementContent>,
  highlight: DiffLineWordHighlights,
  offset: { value: number },
): ElementContent[] {
  const className = `chat-diff-word chat-diff-word-${highlight.kind}`;
  return nodes.flatMap((node): ElementContent[] => {
    if (node.type === "element") {
      return [{ ...node, children: markRanges(node.children, highlight, offset) }];
    }
    if (node.type !== "text") return [node];
    const start = offset.value;
    const end = start + node.value.length;
    offset.value = end;
    const pieces: ElementContent[] = [];
    let cursor = start;
    for (const range of highlight.ranges) {
      const from = Math.max(range.start, cursor);
      const to = Math.min(range.end, end);
      if (from >= to) continue;
      if (from > cursor)
        pieces.push({ type: "text", value: node.value.slice(cursor - start, from - start) });
      const marked: Text = { type: "text", value: node.value.slice(from - start, to - start) };
      pieces.push({
        type: "element",
        tagName: "span",
        properties: { className: [className] },
        children: [marked],
      });
      cursor = to;
    }
    if (cursor === start) return [node];
    if (cursor < end) pieces.push({ type: "text", value: node.value.slice(cursor - start) });
    return pieces;
  });
}

type HighlightedRoot = Root | { type: "root"; children: ReadonlyArray<RootContent> };

/**
 * Wraps the changed words of paired `-`/`+` lines in highlighted spans. Lines
 * are matched to the source by their text, so a renderer that splits lines
 * differently is left untouched. Unchanged lines keep their node identity.
 */
export function applyDiffWordHighlights<T extends HighlightedRoot>(root: T, code: string): T {
  const highlights = computeDiffWordHighlights(code);
  if (highlights.size === 0) return root;
  const pre = root.children[0];
  if (pre?.type !== "element" || pre.tagName !== "pre") return root;
  const codeElement = pre.children[0];
  if (codeElement?.type !== "element" || codeElement.tagName !== "code") return root;
  const sourceLines = code.split("\n");
  let lineIndex = 0;
  let changed = false;
  const children = codeElement.children.map((node) => {
    if (node.type !== "element") return node;
    const index = lineIndex;
    lineIndex += 1;
    const highlight = highlights.get(index);
    if (!highlight || textOf(node) !== sourceLines[index]) return node;
    changed = true;
    return {
      ...node,
      children: markRanges(node.children, highlight, { value: 0 }),
    } satisfies Element;
  });
  if (!changed) return root;
  const nextCode: Element = { ...codeElement, children };
  const nextPre: Element = { ...pre, children: [nextCode, ...pre.children.slice(1)] };
  return { ...root, children: [nextPre, ...root.children.slice(1)] } as T;
}
