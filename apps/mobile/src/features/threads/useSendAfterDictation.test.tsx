import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { useSendAfterDictation } from "./useSendAfterDictation";

function setup() {
  const root = createRoot(document.createElement("div"));
  let send: ReturnType<typeof useSendAfterDictation>;
  let blocked = false;
  let release: (() => void) | null = null;
  const onSubmit = vi.fn();
  const onDetachedSubmit = vi.fn();
  function Probe() {
    const current = useSendAfterDictation({
      draftKey: "draft",
      blocked,
      finishAndSubmit: (submit) => {
        release = submit;
        return true;
      },
      onSubmit,
      onDetachedSubmit,
    });
    useLayoutEffect(() => {
      send = current;
    });
    return null;
  }
  const render = () => act(() => root.render(<Probe />));
  render();
  return {
    onSubmit,
    onDetachedSubmit,
    tap: (followUp?: "queue") => send!(followUp),
    commit: () => act(() => release!()),
    unmount: () => act(() => root.unmount()),
    release: () => release!(),
    unmountNow: () => root.unmount(),
    setBlocked(value: boolean) {
      blocked = value;
      render();
    },
    [Symbol.dispose]() {
      act(() => root.unmount());
    },
  };
}

it("sends once the transcript commits, with the chosen follow-up", () => {
  using state = setup();
  state.tap("queue");
  expect(state.onSubmit).not.toHaveBeenCalled();
  state.commit();
  expect(state.onSubmit.mock.calls).toEqual([["queue"]]);
  state.setBlocked(true);
  state.setBlocked(false);
  expect(state.onSubmit).toHaveBeenCalledOnce();
});

it("still sends once the thread's screen has closed", () => {
  const state = setup();
  state.tap("queue");
  state.unmount();
  state.commit();
  expect(state.onSubmit).not.toHaveBeenCalled();
  expect(state.onDetachedSubmit.mock.calls).toEqual([["queue"]]);
});

it("still sends when the screen closes between the transcript landing and the next render", () => {
  const state = setup();
  state.tap();
  act(() => {
    state.release();
    state.unmountNow();
  });
  expect(state.onSubmit).not.toHaveBeenCalled();
  expect(state.onDetachedSubmit).toHaveBeenCalledOnce();
});

it("leaves the draft for a fresh tap when something else blocks sending", () => {
  using state = setup();
  state.setBlocked(true);
  state.tap();
  state.commit();
  state.setBlocked(false);
  expect(state.onSubmit).not.toHaveBeenCalled();
});
