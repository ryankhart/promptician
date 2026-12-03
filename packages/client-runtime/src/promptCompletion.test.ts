import { describe, expect, it } from "vite-plus/test";

import {
  acceptedPromptCompletion,
  livePromptCompletionRequest,
  promptCompletionRequestAfterPause,
  promptCompletionWanted,
  remainingPromptCompletion,
} from "./promptCompletion.ts";

const request = { draft: "Please fix the", threadKey: "a" };

describe("promptCompletionWanted", () => {
  it("skips short drafts and tokens that open a menu", () => {
    expect(promptCompletionWanted("ok")).toBe(false);
    expect(promptCompletionWanted("   ")).toBe(false);
    expect(promptCompletionWanted("/review")).toBe(false);
    expect(promptCompletionWanted("look at @src/ap")).toBe(false);
    expect(promptCompletionWanted("use $council")).toBe(false);
    expect(promptCompletionWanted("Please fix the")).toBe(true);
    expect(promptCompletionWanted("look at @src/app.ts and")).toBe(true);
  });
});

describe("remainingPromptCompletion", () => {
  it("shows the whole completion right after it arrives", () => {
    expect(remainingPromptCompletion(request, " login bug", "Please fix the", "a")).toBe(
      " login bug",
    );
  });

  it("shrinks as the person types along it", () => {
    expect(remainingPromptCompletion(request, " login bug", "Please fix the lo", "a")).toBe(
      "gin bug",
    );
  });

  it("hides once typing leaves it, deletes into the draft or finishes it", () => {
    expect(remainingPromptCompletion(request, " login bug", "Please fix the x", "a")).toBeNull();
    expect(remainingPromptCompletion(request, " login bug", "Please fix th", "a")).toBeNull();
    expect(
      remainingPromptCompletion(request, " login bug", "Please fix the login bug", "a"),
    ).toBeNull();
  });

  it("never answers another thread's composer or an empty completion", () => {
    expect(remainingPromptCompletion(request, " login bug", "Please fix the", "b")).toBeNull();
    expect(remainingPromptCompletion(request, "", "Please fix the", "a")).toBeNull();
    expect(remainingPromptCompletion(null, " login bug", "Please fix the", "a")).toBeNull();
  });
});

describe("livePromptCompletionRequest", () => {
  it("keeps a request while typing extends its draft and drops it otherwise", () => {
    expect(livePromptCompletionRequest(request, "Please fix the lo", "a")).toBe(request);
    expect(livePromptCompletionRequest(request, "Please fix", "a")).toBeNull();
    expect(livePromptCompletionRequest(request, "Please fix the", "b")).toBeNull();
  });
});

describe("promptCompletionRequestAfterPause", () => {
  const base = {
    draft: "Please fix the",
    threadKey: "a",
    showing: false,
    quietDrafts: [null],
    current: null,
    answer: undefined,
  };

  it("asks for the paused draft", () => {
    expect(promptCompletionRequestAfterPause(base)).toEqual({
      draft: "Please fix the",
      threadKey: "a",
    });
    expect(
      promptCompletionRequestAfterPause({
        ...base,
        current: request,
        answer: " login bug",
        draft: "Please fix the x",
      }),
    ).toEqual({ draft: "Please fix the x", threadKey: "a" });
  });

  it("asks nothing while a completion shows, for a quiet draft, or twice for one draft", () => {
    expect(promptCompletionRequestAfterPause({ ...base, showing: true })).toBeNull();
    expect(
      promptCompletionRequestAfterPause({ ...base, quietDrafts: [null, "Please fix the"] }),
    ).toBeNull();
    expect(promptCompletionRequestAfterPause({ ...base, current: request })).toBeNull();
  });

  it("keeps a request still waiting on the model while typing finishes its last word", () => {
    const waiting = { ...base, current: request, answer: undefined };
    expect(promptCompletionRequestAfterPause({ ...waiting, draft: "Please fix the " })).toBeNull();
    expect(
      promptCompletionRequestAfterPause({
        ...waiting,
        current: { draft: "Please fix the lo", threadKey: "a" },
        draft: "Please fix the login",
      }),
    ).toBeNull();
    // A new word means its answer would no longer fit, so ask for what is there now.
    expect(
      promptCompletionRequestAfterPause({
        ...waiting,
        current: { draft: "Please fix the ", threadKey: "a" },
        draft: "Please fix the login",
      }),
    ).toEqual({ draft: "Please fix the login", threadKey: "a" });
    expect(promptCompletionRequestAfterPause({ ...waiting, draft: "Please fix the lo" })).toEqual({
      draft: "Please fix the lo",
      threadKey: "a",
    });
    expect(promptCompletionRequestAfterPause({ ...waiting, draft: "Please fix" })).toEqual({
      draft: "Please fix",
      threadKey: "a",
    });
    expect(
      promptCompletionRequestAfterPause({ ...waiting, answer: "", draft: "Please fix the lo" }),
    ).toEqual({ draft: "Please fix the lo", threadKey: "a" });
    // No guess for a word means none for the rest of it either.
    expect(
      promptCompletionRequestAfterPause({
        ...waiting,
        current: { draft: "Investigate why the fla", threadKey: "a" },
        answer: "",
        draft: "Investigate why the flaky",
      }),
    ).toBeNull();
  });

  it("asks nothing right after the completion was accepted, but does once typing goes on", () => {
    const accepted = { ...base, current: request, answer: " login bug" };
    expect(
      promptCompletionRequestAfterPause({ ...accepted, draft: "Please fix the login bug" }),
    ).toBeNull();
    expect(
      promptCompletionRequestAfterPause({ ...accepted, draft: "Please fix the login bug and" }),
    ).toEqual({ draft: "Please fix the login bug and", threadKey: "a" });
  });

  it("asks again for the same draft in another thread", () => {
    expect(
      promptCompletionRequestAfterPause({ ...base, threadKey: "b", current: request }),
    ).toEqual({ draft: "Please fix the", threadKey: "b" });
  });
});

describe("acceptedPromptCompletion", () => {
  it("names the draft once the whole completion is in it", () => {
    expect(acceptedPromptCompletion(request, " login bug", "Please fix the login bug", "a")).toBe(
      "Please fix the login bug",
    );
    expect(
      acceptedPromptCompletion(request, " login bug", "Please fix the login bug now", "a"),
    ).toBe("Please fix the login bug");
  });

  it("is null while part of it is left, or for another thread or no answer", () => {
    expect(acceptedPromptCompletion(request, " login bug", "Please fix the log", "a")).toBeNull();
    expect(
      acceptedPromptCompletion(request, " login bug", "Please fix the login bug", "b"),
    ).toBeNull();
    expect(acceptedPromptCompletion(request, "", "Please fix the", "a")).toBeNull();
    expect(acceptedPromptCompletion(request, undefined, "Please fix the", "a")).toBeNull();
  });
});
