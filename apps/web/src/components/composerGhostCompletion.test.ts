import { Editor } from "@tiptap/core";
import { EditorState, TextSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet, EditorView } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import {
  ComposerGhostCompletionExtension,
  composerGhostCompletionShown,
  setComposerGhostCompletion,
} from "./composerGhostCompletion";

function ghostView(text: string) {
  const editor = new Editor({
    extensions: [StarterKit, ComposerGhostCompletionExtension],
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  });
  const plugins = editor.extensionManager.plugins.filter((candidate) =>
    (candidate as unknown as { key: string }).key.startsWith("composer-ghost-completion"),
  ) as Array<Plugin<unknown>>;
  const plugin = plugins[0]!;
  // A headless editor holds no plugins in its state, so give these their own.
  let state = EditorState.create({ doc: editor.state.doc, plugins });
  state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)));
  const view = {
    get state() {
      return state;
    },
    dispatch: (tr: Transaction) => {
      state = state.apply(tr);
    },
  };
  const ghost = () => {
    const decorations = plugin.props.decorations?.call(plugin, state) as DecorationSet | null;
    const found = decorations ? decorations.find() : [];
    return found.length === 0 ? null : (found[0]?.spec.key as string);
  };
  const domEvent = (name: "compositionstart" | "compositionend") =>
    plugins[1]!.props.handleDOMEvents?.[name]?.call(
      plugins[1]!,
      view as unknown as EditorView,
      new Event(name) as CompositionEvent,
    );
  return { view: view as unknown as EditorView & typeof view, ghost, domEvent };
}

const accept = () => {};

describe("composer ghost completion", () => {
  it("shows the completion at the end of the draft and hides it when cleared", () => {
    const { view, ghost } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    expect(composerGhostCompletionShown(view.state)).toBe(true);
    expect(ghost()).toBe("composer-ghost: login bug");
    setComposerGhostCompletion(view, null, accept, "hint");
    expect(composerGhostCompletionShown(view.state)).toBe(false);
    expect(ghost()).toBeNull();
  });

  it("eats into the completion as matching text is typed", () => {
    const { view, ghost } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    view.dispatch(view.state.tr.insertText(" lo"));
    expect(ghost()).toBe("composer-ghost:gin bug");
  });

  it("drops the completion when the typing goes another way", () => {
    const { view, ghost } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    view.dispatch(view.state.tr.insertText(" ca"));
    expect(ghost()).toBeNull();
  });

  it("comes back when an edit that hid it is undone", () => {
    const { view, ghost } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    view.dispatch(view.state.tr.insertText("x"));
    expect(ghost()).toBeNull();
    const end = view.state.doc.content.size - 1;
    view.dispatch(view.state.tr.delete(end - 1, end));
    expect(ghost()).toBe("composer-ghost: login bug");
  });

  it("hides the completion while an input method composes a word", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { view, ghost, domEvent } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    domEvent("compositionstart");
    expect(ghost()).toBeNull();
    expect(composerGhostCompletionShown(view.state)).toBe(false);
    domEvent("compositionend");
    // It comes back once ProseMirror has read the composed text.
    expect(ghost()).toBeNull();
    vi.runAllTimers();
    expect(ghost()).toBe("composer-ghost: login bug");
  });

  it("hides the completion while the caret is away from the end", () => {
    const { view, ghost } = ghostView("Please fix the");
    setComposerGhostCompletion(view, " login bug", accept, "hint");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    expect(composerGhostCompletionShown(view.state)).toBe(false);
    expect(ghost()).toBeNull();
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    expect(ghost()).toBe("composer-ghost: login bug");
  });
});
