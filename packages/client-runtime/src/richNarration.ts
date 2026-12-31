import type { ReadAloudSettings } from "@t3tools/contracts/readAloud";
import {
  readAloudSpeech,
  readAloudPosition,
  type ReadAloudWords,
} from "@t3tools/shared/read-aloud";

export type NarrationMode = "automatic" | "findings" | "prose" | "literal";
type Section = { start: number; end: number; versions: Partial<Record<NarrationMode, string>> };
function parseNarration(raw: string, streaming = false) {
  const sections: Section[] = [];
  if (!raw.includes("visual")) return { visible: raw, sections };
  let visible = "",
    cursor = 0;
  const fences = /^ {0,3}(\x60{3,}|~{3,})([^\n]*)$/gm;
  for (let match = fences.exec(raw); match; match = fences.exec(raw)) {
    const marker = match[1]!;
    const kind = match[2]!.trim();
    const start = fences.lastIndex + 1;
    const close = new RegExp("^ {0,3}" + marker[0] + "{" + marker.length + ",}[ \\t]*\\r?$", "gm");
    close.lastIndex = start;
    const end = close.exec(raw);
    const section = sections.at(-1);
    const paired =
      section &&
      !raw.slice(cursor, match.index).trim() &&
      /^narration(?: (?:prose|findings))?$/.test(kind);
    if (!end) {
      if (
        streaming &&
        (paired ||
          kind === "visual" ||
          (section && !raw.slice(cursor, match.index).trim() && "narration".startsWith(kind)))
      ) {
        visible += raw.slice(cursor, match.index) + (kind === "visual" ? raw.slice(start) : "");
        cursor = raw.length;
      }
      break;
    }
    fences.lastIndex = close.lastIndex;
    const body = raw.slice(start, end.index).replace(/\r?\n$/, "");
    if (kind === "visual") {
      visible += raw.slice(cursor, match.index);
      sections.push({ start: visible.length, end: visible.length + body.length, versions: {} });
      visible += body;
      cursor = fences.lastIndex;
    } else if (paired && section) {
      const mode =
        kind === "narration prose"
          ? "prose"
          : kind === "narration findings"
            ? "findings"
            : "automatic";
      if (body.trim()) section.versions[mode] = body.trim();
      cursor = fences.lastIndex;
    }
  }
  return { visible: visible + raw.slice(cursor), sections };
}
export function visibleNarration(raw: string, streaming = false) {
  return parseNarration(raw, streaming).visible;
}

export function planNarration(
  raw: string,
  settings: ReadAloudSettings,
  words: ReadAloudWords,
  choices: Readonly<Record<number, NarrationMode>>,
) {
  const { visible, sections } = parseNarration(raw);
  const items = sections
    .filter((s) => s.versions.automatic)
    .map((s, index) => {
      const available: NarrationMode[] = ["automatic"];
      if (s.versions.findings) available.push("findings");
      if (s.versions.prose) available.push("prose");
      available.push("literal");
      const requested =
        choices[index] ?? (settings.narration === "literal" ? "literal" : "automatic");
      const mode = available.includes(requested) ? requested : "automatic";
      return { ...s, index, mode, available };
    });
  const shown = readAloudSpeech(visible, settings.skipCodeBlocks, words);
  if (!items.length) return { visible, speech: shown, items, segments: [] };
  const segments: { start: number; end: number; item: number; targets: string[] }[] = [];
  const chunks: { text: string; start: number; end: number; item?: number }[] = [];
  let prev = 0;
  for (const item of items) {
    chunks.push({ text: visible.slice(prev, item.start), start: prev, end: item.start });
    chunks.push({
      text: item.versions[item.mode] ?? visible.slice(item.start, item.end),
      start: item.start,
      end: item.end,
      ...(item.mode === "literal" ? {} : { item: item.index }),
    });
    prev = item.end;
  }
  chunks.push({ text: visible.slice(prev), start: prev, end: visible.length });
  let text = "";
  const sources: number[] = [];
  const blocks: (typeof shown.blocks)[number][] = [];
  for (const chunk of chunks) {
    if (!chunk.text.trim()) continue;
    const custom = chunk.item !== undefined;
    const lines = custom ? chunk.text.split(/\r?\n/) : [chunk.text];
    for (const line of lines) {
      const cue = custom ? /^\[at:([^\]]+)\]\s*/.exec(line) : null;
      const part = readAloudSpeech(
        line.slice(cue?.[0].length ?? 0),
        custom ? false : settings.skipCodeBlocks,
        words,
      );
      if (!part.text.trim()) continue;
      if (text) {
        text += "\n";
        sources.push(-1);
      }
      const start = text.length;
      text += part.text;
      for (const source of part.sources)
        sources.push(source < 0 ? -1 : chunk.start + (custom ? 0 : source));
      if (chunk.item !== undefined) {
        segments.push({
          start,
          end: text.length,
          item: chunk.item,
          targets:
            cue?.[1]
              ?.split("|")
              .map((t) => t.trim())
              .filter(Boolean) ?? [],
        });
      }
      for (const block of part.blocks)
        blocks.push({
          spokenStart: start + block.spokenStart,
          spokenEnd: start + block.spokenEnd,
          sourceStart: chunk.start + (custom ? 0 : block.sourceStart),
          sourceEnd: custom ? chunk.end : chunk.start + block.sourceEnd,
        });
    }
  }
  return { visible, speech: { ...shown, text, sources, blocks }, items, segments, shown };
}
export type NarrationPlan = ReturnType<typeof planNarration>;
export function narrationFrame(
  plan: NarrationPlan,
  at: number,
  end: number,
  settings: ReadAloudSettings,
) {
  const segment = plan.segments.find((s) => s.start <= at && s.end > at);
  const item = segment && plan.items[segment.item];
  if (!segment || !item || !plan.shown) return null;
  const { text } = plan.speech;
  const region = plan.visible.slice(item.start, item.end);
  const ranges = segment.targets.flatMap((t) => {
    const pos = region.indexOf(t);
    return pos < 0 ? [] : [{ start: item.start + pos, end: item.start + pos + t.length }];
  });
  const targets = ranges.length ? ranges : [{ start: item.start, end: item.end }];
  const positions = targets
    .flatMap((t) =>
      plan.shown.blocks
        .filter((b) => b.sourceEnd > t.start && b.sourceStart < t.end)
        .map((b) => {
          let lo = b.spokenStart,
            hi = b.spokenEnd;
          while (lo < hi && plan.shown.sources[lo]! < t.start) lo++;
          while (
            hi > lo &&
            (plan.shown.sources[hi - 1]! >= t.end || plan.shown.sources[hi - 1] === -1)
          )
            hi--;
          return readAloudPosition(plan.shown, lo, hi);
        }),
    )
    .filter((p) => p !== null);
  const ticker = settings.captionStyle === "ticker";
  const tokens = [...text.slice(segment.start, segment.end).matchAll(/\S+/g)];
  const current = Math.max(
    0,
    tokens.findLastIndex((t) => t.index + segment.start <= at),
  );
  const first = ticker ? Math.max(0, current - 6) : Math.floor(current / 6) * 6;
  const last = ticker ? current + 7 : first + 6;
  return {
    positions,
    item: item.index,
    before: text.slice(segment.start + (tokens[first]?.index ?? 0), at),
    word: text.slice(at, end),
    after: text
      .slice(end, segment.start + (tokens[last]?.index ?? segment.end - segment.start))
      .trimEnd(),
  };
}
