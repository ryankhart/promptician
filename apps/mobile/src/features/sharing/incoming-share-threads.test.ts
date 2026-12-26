import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "../../test-fixtures";
import { SHARE_TARGET_THREAD_LIMIT, shareTargetThreads } from "./incoming-share-threads";

const connected = EnvironmentId.make("connected");
const offline = EnvironmentId.make("offline");

function thread(
  id: string,
  at: string,
  overrides: Parameters<typeof makeThreadShellFixture>[0] = {},
) {
  return makeThreadShellFixture({
    environmentId: connected,
    id: ThreadId.make(id),
    title: id,
    createdAt: at,
    updatedAt: at,
    latestUserMessageAt: at,
    ...overrides,
  });
}

describe("shareTargetThreads", () => {
  it("offers recently used threads on connected machines, newest first", () => {
    const threads = [
      thread("older", "2026-12-01T00:00:00.000Z"),
      thread("newer", "2026-12-10T00:00:00.000Z"),
      thread("archived", "2026-12-11T00:00:00.000Z", { archivedAt: "2026-12-11T00:00:00.000Z" }),
      thread("offline", "2026-12-11T00:00:00.000Z", { environmentId: offline }),
    ];
    expect(
      shareTargetThreads(threads, {
        connectedEnvironmentIds: new Set([connected]),
        searchText: "",
      }).map((shell) => shell.id),
    ).toEqual(["newer", "older"]);
  });

  it("narrows to matching titles and caps the list", () => {
    const threads = Array.from({ length: SHARE_TARGET_THREAD_LIMIT + 2 }, (_, index) =>
      thread(`Fix ${index}`, `2026-12-0${index + 1}T00:00:00.000Z`),
    );
    const options = { connectedEnvironmentIds: new Set([connected]), searchText: "" };
    expect(shareTargetThreads(threads, options)).toHaveLength(SHARE_TARGET_THREAD_LIMIT);
    expect(
      shareTargetThreads(threads, { ...options, searchText: "fix 3" }).map((shell) => shell.id),
    ).toEqual(["Fix 3"]);
  });
});
