import type { RootContent } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { mSource, msg } from "gt-react-native";
import type { MessageResolver } from "../i18n/messages";

import {
  replyDetailsHeading,
  isReplySummaryHeading,
  mayHaveReplyDetails,
} from "@t3tools/shared/agentReplySections";
import {
  decodeHtmlEntities,
  markdownHtmlContent,
  markdownHtmlTags,
  splitLeadingBom,
} from "./markdownDocument";

export type MarkdownDetailsSegment =
  | { readonly kind: "markdown"; readonly markdown: string; readonly sourceOffset: number }
  | {
      readonly kind: "details";
      readonly summary: string;
      readonly body: string;
      readonly open: boolean;
      readonly sourceOffset: number;
    };

type OpenFold = { start: number; openTagEnd: number; open: boolean; summary?: string };

const parser = unified().use(remarkParse);
const DETAILS_TAG = /^<(\/?)details\b/i;
const ATTRIBUTE =
  /([^\t\n\f\r <>/][^\t\n\f\r <>/=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r >]+))?/g;
// A quoted attribute value may hold `>`, as in the tags `markdownHtmlTags` finds.
const SUMMARY = /^\s*<summary\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/summary\s*>/i;
const SUMMARY_INNER_TAG = /<(?:[^>"']|"[^"]*"|'[^']*')*>/g;

const mdastText = (node: RootContent): string =>
  "value" in node ? node.value : "children" in node ? node.children.map(mdastText).join("") : "";

/**
 * Splits top-level `<details>` blocks out of chat Markdown so they can render as folds.
 * Tags inside code, or a fold opened inline in a paragraph, stay Markdown. A fold whose
 * closing tag has not streamed yet runs to the end. Heading folds wait for the whole reply.
 */
export function splitMarkdownDetails(
  markdown: string,
  resolve: MessageResolver = mSource,
  streaming = false,
): ReadonlyArray<MarkdownDetailsSegment> {
  const foldHeadings = !streaming && mayHaveReplyDetails(markdown);
  if (!/<details\b/i.test(markdown) && !foldHeadings)
    return [{ kind: "markdown", markdown, sourceOffset: 0 }];

  const [bom] = splitLeadingBom(markdown);
  const folds: Array<OpenFold & { end: number; closeTagLength: number }> = [];
  let depth = 0;
  // Asserted so the scan closure's writes are not narrowed away after the loop.
  let current = null as OpenFold | null;
  // A fold opens only at block level; once open, a tag inside a paragraph can close it.
  const scan = (node: RootContent, inline: boolean) => {
    if (node.type !== "html") {
      if (depth > 0 && "children" in node) {
        for (const child of node.children) scan(child, true);
      }
      return;
    }
    if (node.position?.start.offset === undefined) return;
    const nodeStart = bom.length + node.position.start.offset;
    for (const tag of markdownHtmlTags(node.value)) {
      const details = DETAILS_TAG.exec(tag[0]);
      if (!details || (inline && depth === 0)) continue;
      const start = nodeStart + tag.index;
      if (details[1] !== "/") {
        if (depth === 0) {
          const attributes = tag[0].slice(details[0].length).matchAll(ATTRIBUTE);
          current = {
            start,
            openTagEnd: start + tag[0].length,
            open: Array.from(attributes).some(
              (attribute) => attribute[1]!.toLowerCase() === "open",
            ),
          };
        }
        depth += 1;
      } else if (depth > 0) {
        depth -= 1;
        if (depth === 0 && current) {
          folds.push({ ...current, end: start + tag[0].length, closeTagLength: tag[0].length });
          current = null;
        }
      }
    }
  };
  const nodes = parser.parse(markdown).children;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!;
    const start = node.position?.start.offset;
    const headingEnd = node.position?.end.offset;
    if (
      !foldHeadings ||
      depth > 0 ||
      node.type !== "heading" ||
      start === undefined ||
      headingEnd === undefined
    ) {
      scan(node, false);
      continue;
    }
    const summary = mdastText(node).trim();
    const details = replyDetailsHeading(summary);
    if (!details) continue;
    let end = index + 1;
    for (; end < nodes.length; end++) {
      const next = nodes[end]!;
      if (
        next.type === "heading" &&
        (next.depth <= node.depth || isReplySummaryHeading(mdastText(next), details))
      )
        break;
    }
    const nextStart = nodes[end]?.position?.start.offset;
    folds.push({
      start: bom.length + start,
      openTagEnd: bom.length + headingEnd,
      open: false,
      summary,
      end: nextStart === undefined ? markdown.length : bom.length + nextStart,
      closeTagLength: 0,
    });
    index = end - 1;
  }
  if (current) folds.push({ ...current, end: markdown.length, closeTagLength: 0 });
  if (folds.length === 0) return [{ kind: "markdown", markdown, sourceOffset: 0 }];

  const segments: MarkdownDetailsSegment[] = [];
  let cursor = 0;
  for (const fold of folds) {
    if (fold.start > cursor) {
      segments.push({
        kind: "markdown",
        markdown: markdown.slice(cursor, fold.start),
        sourceOffset: cursor,
      });
    }
    let body = markdown.slice(fold.openTagEnd, fold.end - fold.closeTagLength);
    const summary = fold.summary === undefined ? SUMMARY.exec(body) : null;
    if (summary) body = body.slice(summary[0].length);
    const label =
      fold.summary ??
      (summary
        ? decodeHtmlEntities(
            markdownHtmlContent(summary[1]!, { scriptsOnly: true }).replace(SUMMARY_INNER_TAG, ""),
          ).trim()
        : "");
    segments.push({
      kind: "details",
      summary:
        label || resolve(msg({ context: "fallback summary of a collapsed section" })`Details`),
      body,
      open: fold.open,
      sourceOffset: fold.start,
    });
    cursor = fold.end;
  }
  if (cursor < markdown.length) {
    segments.push({ kind: "markdown", markdown: markdown.slice(cursor), sourceOffset: cursor });
  }
  return segments;
}
