import type {
  AnnotationSide,
  CodeViewDiffItem,
  CodeViewItem,
  DiffLineAnnotation,
  FileDiffMetadata,
  SelectedLineRange,
} from "@pierre/diffs";
import type { CodeViewHandle, CodeViewProps } from "@pierre/diffs/react";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import type { InlineDiffLine } from "@t3tools/shared/proseInlineDiff";
import { useGT } from "gt-react";
import { PilcrowIcon, Rows2Icon } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { fnv1a32, resolveFileDiffPath, resolveFileDiffPreviousPath } from "~/lib/diffRendering";
import {
  buildDiffReviewComment,
  restoreDiffReviewCommentRange,
  type ReviewCommentContext,
} from "~/reviewCommentContext";

import { proseInlineDiffForFile } from "~/lib/proseDiffPanel";

import { ProseInlineDiffLines } from "../chat/MarkdownCodeBlock";
import { nextFileCommentId } from "../files/fileCommentAnnotations";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { DiffCommentAnnotation } from "./DiffCommentAnnotation";
import { StyledDiffCodeView, type StyledDiffCodeViewOptions } from "./StyledDiffCodeView";

interface DiffCommentAnnotationEntry {
  id: string;
  kind: "draft" | "comment";
  range: SelectedLineRange;
  rangeLabel: string;
  text: string;
}

interface DiffCommentAnnotationGroup {
  entries: DiffCommentAnnotationEntry[];
  imagePath?: string;
  /** A Markdown or text file shown with each edit on one line, in place of its rows. */
  proseLines?: ReadonlyArray<InlineDiffLine>;
}

type DiffCommentLineAnnotation = DiffLineAnnotation<DiffCommentAnnotationGroup>;
export type AnnotatableCodeViewHandle = CodeViewHandle<DiffCommentAnnotationGroup, undefined>;
const EMPTY_REVIEW_COMMENTS: ReadonlyArray<ReviewCommentContext> = [];

/** A file drawn as nothing but a file-level annotation has no rows for Pierre to count, so its "-0 +0" is hidden. */
const PROSE_INLINE_HEADER_CSS = `[data-diffs-header]:has(~ pre [data-line-annotation="-1,-1"]):not(:has(~ pre [data-line-type])) :is([data-additions-count], [data-deletions-count]) { display: none; }`;

/** The header counts Pierre would show for the file's real rows, in its order and look. */
function ProseInlineDiffCounts({ fileDiff }: { fileDiff: FileDiffMetadata }) {
  const gt = useGT();
  let additions = 0;
  let deletions = 0;
  for (const hunk of fileDiff.hunks) {
    additions += hunk.additionLines;
    deletions += hunk.deletionLines;
  }
  return (
    <span
      role="group"
      aria-label={gt`${{ additions }} additions, ${{ deletions }} deletions`}
      className="inline-flex items-center gap-1 font-mono text-2xs leading-none tabular-nums"
    >
      {deletions > 0 || additions === 0 ? (
        <span className="text-diff-deletion-foreground">-{deletions}</span>
      ) : null}
      {additions > 0 || deletions === 0 ? (
        <span className="text-diff-addition-foreground">+{additions}</span>
      ) : null}
    </span>
  );
}

function annotationSide(range: SelectedLineRange): AnnotationSide {
  return (range.endSide ?? range.side) === "deletions" ? "deletions" : "additions";
}

function appendAnnotationEntry(
  annotations: ReadonlyArray<DiffCommentLineAnnotation>,
  range: SelectedLineRange,
  entry: DiffCommentAnnotationEntry,
): DiffCommentLineAnnotation[] {
  const side = annotationSide(range);
  const annotationIndex = annotations.findIndex(
    (annotation) => annotation.side === side && annotation.lineNumber === range.end,
  );
  if (annotationIndex < 0) {
    return [
      ...annotations,
      {
        side,
        lineNumber: range.end,
        metadata: { entries: [entry] },
      },
    ];
  }
  return annotations.map((annotation, index) =>
    index === annotationIndex
      ? {
          ...annotation,
          metadata: { entries: [...annotation.metadata.entries, entry] },
        }
      : annotation,
  );
}

interface AnnotatableCodeViewProps {
  environmentId?: EnvironmentId | undefined;
  projectId?: ProjectId | null | undefined;
  codeViewKey: string;
  files: ReadonlyArray<{
    fileDiff: FileDiffMetadata;
    filePath: string;
    fileKey: string;
    fileVersion: number;
    collapsed: boolean;
  }>;
  pendingFiles: ReadonlyArray<FileDiffMetadata>;
  sectionId: string;
  sectionTitle: string;
  composerDraftTarget: ScopedThreadRef | DraftId;
  options: StyledDiffCodeViewOptions<DiffCommentAnnotationGroup>;
  viewerRef?: Ref<AnnotatableCodeViewHandle>;
  onScroll?: CodeViewProps<DiffCommentAnnotationGroup, undefined>["onScroll"];
  className?: string;
  renderCodeViewFooter?: () => ReactNode;
  unsafeCSSExtra?: string;
  renderHeaderMetadata?: (fileDiff: FileDiffMetadata) => ReactNode;
  renderHeaderFilenameSuffix: (fileDiff: FileDiffMetadata) => ReactNode;
  renderHeaderPrefix: (
    fileDiff: FileDiffMetadata,
    fileKey: string,
    collapsed: boolean,
  ) => ReactNode;
  onFileCollapsedChange: (fileKey: string, collapsed: boolean) => void;
  /** Git sends no patch for an image, so its row can show the file at this path instead. */
  imagePreviewPath?: (fileDiff: FileDiffMetadata) => string | null;
  renderImagePreview?: (path: string) => ReactNode;
}

interface DiffSelectionContext {
  item: CodeViewItem<DiffCommentAnnotationGroup>;
}

export function AnnotatableCodeView({
  environmentId,
  projectId,
  codeViewKey,
  files,
  pendingFiles,
  sectionId,
  sectionTitle,
  composerDraftTarget,
  options,
  viewerRef,
  onScroll,
  className,
  renderCodeViewFooter,
  unsafeCSSExtra,
  renderHeaderMetadata,
  renderHeaderFilenameSuffix,
  renderHeaderPrefix,
  onFileCollapsedChange,
  imagePreviewPath,
  renderImagePreview,
}: AnnotatableCodeViewProps) {
  const gt = useGT();
  // Markdown and text files show each edit on one line unless switched back to the usual rows.
  const [standardViewPaths, setStandardViewPaths] = useState<ReadonlySet<string>>(new Set());
  const toggleStandardView = (filePath: string) =>
    setStandardViewPaths((paths) => {
      const next = new Set(paths);
      if (!next.delete(filePath)) next.add(filePath);
      return next;
    });
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const removeReviewComment = useComposerDraftStore((store) => store.removeReviewComment);
  const reviewComments = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.reviewComments ?? EMPTY_REVIEW_COMMENTS,
  );
  const [selectedLines, setSelectedLines] = useState<{
    id: string;
    range: SelectedLineRange;
  } | null>(null);
  const [draft, setDraft] = useState<{
    fileKey: string;
    filePath: string;
    previousFilePath: string;
    annotation: DiffCommentLineAnnotation;
  } | null>(null);
  const [draftText, setDraftText] = useState("");

  const filesByKey = new Map(files.map((file) => [file.fileKey, file]));
  if (
    draft !== null &&
    !filesByKey.has(draft.fileKey) &&
    // Lazy placeholders have provisional change types, so match both paths instead.
    !pendingFiles.some(
      (file) =>
        resolveFileDiffPath(file) === draft.filePath &&
        resolveFileDiffPreviousPath(file) === draft.previousFilePath,
    )
  ) {
    setDraft(null);
    setDraftText("");
    setSelectedLines(null);
  }
  const items: CodeViewDiffItem<DiffCommentAnnotationGroup>[] = files.map(
    ({ fileDiff, filePath, fileKey, fileVersion, collapsed }) => {
      const proseLines = standardViewPaths.has(filePath) ? null : proseInlineDiffForFile(fileDiff);
      if (proseLines) {
        // The file's own rows are hidden and its merged lines sit where an image preview would.
        return {
          id: fileKey,
          type: "diff",
          fileDiff: {
            ...fileDiff,
            hunks: [],
            splitLineCount: 0,
            unifiedLineCount: 0,
            // Pierre caches renders by this key; the real rows must not reuse this empty one.
            ...(fileDiff.cacheKey ? { cacheKey: `${fileDiff.cacheKey}:prose-inline` } : {}),
          },
          annotations: [
            { side: "additions" as const, lineNumber: 0, metadata: { entries: [], proseLines } },
          ],
          collapsed,
          version: fnv1a32(`${fileVersion}:${collapsed ? "1" : "0"}:prose-inline`),
        };
      }
      const persisted = reviewComments
        .filter(
          (comment) =>
            comment.sectionId === sectionId &&
            comment.filePath === filePath &&
            (comment.fenceLanguage ?? "diff") === "diff",
        )
        .reduce<DiffCommentLineAnnotation[]>((annotations, comment) => {
          const range = restoreDiffReviewCommentRange(fileDiff, comment);
          if (!range) return annotations;
          return appendAnnotationEntry(annotations, range, {
            id: comment.id,
            kind: "comment",
            range,
            rangeLabel: comment.rangeLabel,
            text: comment.text,
          });
        }, []);
      const imagePath = imagePreviewPath?.(fileDiff) ?? null;
      const annotations = [
        ...persisted,
        ...(draft?.fileKey === fileKey ? [draft.annotation] : []),
        ...(imagePath === null
          ? []
          : [{ side: "additions" as const, lineNumber: 0, metadata: { entries: [], imagePath } }]),
      ];
      return {
        id: fileKey,
        type: "diff",
        fileDiff,
        annotations,
        collapsed,
        version: fnv1a32(
          `${fileVersion}:${collapsed ? "1" : "0"}:${imagePath ?? ""}:${annotations
            .flatMap((annotation) =>
              annotation.metadata.entries.map(
                (entry) => `${entry.id}:${entry.rangeLabel}:${entry.text}`,
              ),
            )
            .join(":")}`,
        ),
      };
    },
  );

  const removeEntry = (entryId: string) => {
    setSelectedLines(null);
    if (draft?.annotation.metadata.entries.some((entry) => entry.id === entryId)) {
      setDraft(null);
      setDraftText("");
    } else {
      removeReviewComment(composerDraftTarget, entryId);
    }
  };

  const submitEntry = (entryId: string, text: string) => {
    const entry = draft?.annotation.metadata.entries.find((candidate) => candidate.id === entryId);
    const file = draft ? filesByKey.get(draft.fileKey) : undefined;
    if (!entry || !file) return;
    const comment = buildDiffReviewComment({
      id: entry.id,
      sectionId,
      sectionTitle,
      filePath: file.filePath,
      fileDiff: file.fileDiff,
      range: entry.range,
      text,
    });
    if (comment) addReviewComment(composerDraftTarget, comment);
    setSelectedLines(null);
    setDraft(null);
    setDraftText("");
  };

  const beginComment = (range: SelectedLineRange | null, context: DiffSelectionContext) => {
    if (!range) return;
    const item = context.item;
    if (item.type !== "diff") return;
    const id = nextFileCommentId();
    const filePath = resolveFileDiffPath(item.fileDiff);
    const comment = buildDiffReviewComment({
      id,
      sectionId,
      sectionTitle,
      filePath,
      fileDiff: item.fileDiff,
      range,
      text: "",
    });
    if (!comment) return;
    const selection = comment.selection ?? range;
    setDraftText("");
    setDraft({
      fileKey: item.id,
      filePath,
      previousFilePath: resolveFileDiffPreviousPath(item.fileDiff),
      annotation: {
        side: annotationSide(selection),
        lineNumber: selection.end,
        metadata: {
          entries: [
            { id, kind: "draft", range: selection, rangeLabel: comment.rangeLabel, text: "" },
          ],
        },
      },
    });
  };

  return (
    <StyledDiffCodeView<DiffCommentAnnotationGroup>
      key={codeViewKey}
      {...(viewerRef ? { viewerRef } : {})}
      {...(onScroll ? { onScroll } : {})}
      {...(className ? { className } : {})}
      unsafeCSSExtra={
        unsafeCSSExtra ? `${unsafeCSSExtra}\n${PROSE_INLINE_HEADER_CSS}` : PROSE_INLINE_HEADER_CSS
      }
      renderHeaderMetadata={(item: CodeViewItem<DiffCommentAnnotationGroup>) => {
        if (item.type !== "diff") return null;
        if (renderHeaderMetadata) return renderHeaderMetadata(item.fileDiff);
        // Pierre counts the rows it draws, and the one-line view draws none.
        const file = filesByKey.get(item.id);
        if (item.fileDiff.hunks.length > 0 || !file || !proseInlineDiffForFile(file.fileDiff)) {
          return null;
        }
        return <ProseInlineDiffCounts fileDiff={file.fileDiff} />;
      }}
      {...(renderCodeViewFooter ? { renderCodeViewFooter } : {})}
      items={items}
      selectedLines={selectedLines}
      onSelectedLinesChange={setSelectedLines}
      options={{
        ...options,
        enableGutterUtility: draft === null,
        enableLineSelection: draft === null,
        onGutterUtilityClick: beginComment,
        onItemCollapsedChange: (_item, nextItem) =>
          onFileCollapsedChange(nextItem.id, nextItem.collapsed === true),
      }}
      renderHeaderFilenameSuffix={(item) => {
        if (item.type !== "diff") return null;
        const file = filesByKey.get(item.id);
        const canShowInline = file !== undefined && proseInlineDiffForFile(file.fileDiff) !== null;
        const inline = canShowInline && !standardViewPaths.has(file.filePath);
        return (
          <>
            {renderHeaderFilenameSuffix(item.fileDiff)}
            {canShowInline ? (
              <SharedTooltipTrigger
                render={
                  <Button
                    size="icon-micro"
                    variant="ghost-muted"
                    data-prose-diff-toggle
                    aria-pressed={inline}
                    aria-label={inline ? gt`Show the usual diff` : gt`Show edits on one line`}
                    onClick={() => toggleStandardView(file.filePath)}
                  />
                }
                label={<p>{inline ? gt`Show the usual diff` : gt`Show edits on one line`}</p>}
              >
                {inline ? <Rows2Icon className="size-3" /> : <PilcrowIcon className="size-3" />}
              </SharedTooltipTrigger>
            ) : null}
          </>
        );
      }}
      renderHeaderPrefix={(item) =>
        item.type === "diff"
          ? renderHeaderPrefix(item.fileDiff, item.id, item.collapsed === true)
          : null
      }
      renderAnnotation={(...[annotation]) => {
        if (annotation.metadata.proseLines !== undefined) {
          return (
            <div className="chat-prose-diff-panel">
              <ProseInlineDiffLines lines={annotation.metadata.proseLines} />
            </div>
          );
        }
        if (annotation.metadata.imagePath !== undefined) {
          return renderImagePreview?.(annotation.metadata.imagePath) ?? null;
        }
        const hasDraft = annotation.metadata.entries.some((entry) => entry.kind === "draft");
        return (
          <div
            className={hasDraft ? "py-1" : "divide-y divide-border/30 border-y border-border/30"}
          >
            {annotation.metadata.entries.map((entry) => (
              <DiffCommentAnnotation
                key={entry.id}
                environmentId={environmentId}
                projectId={projectId}
                ownerKey={JSON.stringify([
                  environmentId,
                  composerDraftTarget,
                  codeViewKey,
                  entry.id,
                ])}
                kind={entry.kind}
                rangeLabel={entry.rangeLabel}
                text={entry.kind === "draft" ? draftText : entry.text}
                onTextChange={setDraftText}
                onCancel={() => removeEntry(entry.id)}
                onComment={(text) => submitEntry(entry.id, text)}
                onDelete={() => removeEntry(entry.id)}
              />
            ))}
          </div>
        );
      }}
    />
  );
}
