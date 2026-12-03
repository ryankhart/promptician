// Custom build: ghost-text completion of the draft in the composer.
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, Selection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

interface GhostCompletion {
  /** The editor's text when the completion was set; `text` continues it. */
  readonly base: string;
  readonly text: string;
  readonly accept: () => void;
  /** Hover text telling a first-time user how to take it. */
  readonly hint: string;
}

const GhostCompletionKey = new PluginKey<GhostCompletion | null>("composer-ghost-completion");
const ComposingKey = new PluginKey<boolean>("composer-ghost-completion-composing");

const docText = (state: EditorState) => state.doc.textBetween(0, state.doc.content.size, "\n", "￼");

/**
 * Shows a completion as grey text after the caret while the caret sits at the end of the
 * draft. It is worked out from the editor's own text on every change, so typing that matches it
 * eats into it at once and any other edit hides it, never a keystroke behind the composer's own
 * state; the composer then sets the next one (or none).
 */
export const ComposerGhostCompletionExtension = Extension.create({
  name: "composer-ghost-completion",
  addProseMirrorPlugins() {
    return [
      new Plugin<GhostCompletion | null>({
        key: GhostCompletionKey,
        state: {
          init: () => null,
          apply: (tr, current) => {
            const next = tr.getMeta(GhostCompletionKey) as GhostCompletion | null | undefined;
            return next === undefined ? current : next;
          },
        },
        props: {
          decorations: (state) => {
            const ghost = GhostCompletionKey.getState(state);
            const rest = shownRemainder(state);
            if (ghost == null || rest === null) return null;
            const end = Selection.atEnd(state.doc);
            return DecorationSet.create(state.doc, [
              Decoration.widget(end.head, () => renderGhost(rest, ghost), {
                key: `composer-ghost:${rest}`,
                side: 1,
                marks: [],
                ignoreSelection: true,
              }),
            ]);
          },
        },
      }),
      // A widget redrawn beside a word an input method is still composing can end the
      // composition early or double letters (Chrome on Android), so none shows meanwhile.
      new Plugin<boolean>({
        key: ComposingKey,
        state: {
          init: () => false,
          apply: (tr, composing) => (tr.getMeta(ComposingKey) as boolean | undefined) ?? composing,
        },
        props: {
          handleDOMEvents: {
            compositionstart: (view) => {
              view.dispatch(
                view.state.tr.setMeta(ComposingKey, true).setMeta("addToHistory", false),
              );
              return false;
            },
            compositionend: (view) => {
              // After ProseMirror reads the composed text, so the ghost is worked out against it.
              setTimeout(() => {
                if (view.isDestroyed) return;
                view.dispatch(
                  view.state.tr.setMeta(ComposingKey, false).setMeta("addToHistory", false),
                );
              }, 0);
              return false;
            },
          },
        },
      }),
    ];
  },
});

/** What is left of the completion after the editor's text, with the caret collapsed at its end. */
function shownRemainder(state: EditorState): string | null {
  const ghost = GhostCompletionKey.getState(state);
  const { selection } = state;
  if (
    ghost == null ||
    ComposingKey.getState(state) === true ||
    !selection.empty ||
    selection.head !== Selection.atEnd(state.doc).head
  ) {
    return null;
  }
  const text = docText(state);
  const full = ghost.base + ghost.text;
  if (!text.startsWith(ghost.base) || !full.startsWith(text)) return null;
  const rest = full.slice(text.length);
  return rest.trim().length > 0 ? rest : null;
}

/** Grey text is on screen: some of it is left and the caret sits at the end of the draft. */
export function composerGhostCompletionShown(state: EditorState): boolean {
  return shownRemainder(state) !== null;
}

function renderGhost(text: string, ghost: GhostCompletion): HTMLElement {
  const span = document.createElement("span");
  span.className = "composer-ghost-completion";
  span.textContent = text;
  span.contentEditable = "false";
  span.setAttribute("aria-hidden", "true");
  span.title = ghost.hint;
  span.dataset.composerGhostCompletion = "true";
  // Keep focus and the caret in the editor; the click itself accepts the completion.
  span.addEventListener("mousedown", (event) => event.preventDefault());
  span.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    ghost.accept();
  });
  return span;
}

/** Replace the shown completion; null hides it. `accept` must be a stable callback. */
export function setComposerGhostCompletion(
  view: EditorView,
  text: string | null,
  accept: () => void,
  hint: string,
): void {
  const current = GhostCompletionKey.getState(view.state) ?? null;
  const base = docText(view.state);
  const same =
    text === null
      ? current === null
      : current !== null && current.base + current.text === base + text;
  if (same) return;
  view.dispatch(
    view.state.tr
      .setMeta(GhostCompletionKey, text === null ? null : { base, text, accept, hint })
      .setMeta("addToHistory", false),
  );
}
