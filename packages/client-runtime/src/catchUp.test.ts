import { expect, it } from "vite-plus/test";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { wholeThreadBrief } from "./catchUp.ts";

it("requests the whole conversation even on a return visit", () => {
  const threadId = ThreadId.make("thread");
  const until = "2026-12-11T12:00:00.000Z";
  expect(wholeThreadBrief(threadId, until)).toEqual({
    threadId,
    since: "1970-01-01T00:00:00.000Z",
    until,
  });
});
