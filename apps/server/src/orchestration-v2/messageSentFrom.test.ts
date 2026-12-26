import { CommandId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { withSentFromNote } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";

import {
  connectionClient,
  connectionSentFrom,
  withCommandSentFrom,
  withSentFrom,
} from "./messageSentFrom.ts";

const request = (remoteAddress: string, headers: Record<string, string> = {}) =>
  ({ headers, source: { remoteAddress } }) as never;

const interfaces = {
  Tailscale: [
    {
      address: "100.64.0.10",
      netmask: "255.192.0.0",
      family: "IPv4",
      mac: "00:00:00:00:00:00",
      internal: false,
      cidr: "100.64.0.10/10",
    },
  ],
} as const;

describe("connectionSentFrom", () => {
  it.each([
    ["the desktop app's own session", request("172.20.0.5"), "desktop-bootstrap", "this_computer"],
    ["a loopback browser", request("::ffff:127.0.0.1"), "owner", "this_computer"],
    ["this PC's own Tailscale address", request("100.64.0.10"), "owner", "this_computer"],
    ["a phone over Tailscale", request("100.64.0.20"), "owner", "another_device"],
    [
      "a phone through a local proxy",
      request("127.0.0.1", { "x-forwarded-for": "100.64.0.20" }),
      "owner",
      "another_device",
    ],
    ["an unknown address", request(""), "owner", undefined],
  ] as const)("judges %s", (_name, req, subject, expected) => {
    expect(connectionSentFrom(req, subject, interfaces as never)).toBe(expected);
  });
});

describe("withCommandSentFrom", () => {
  const dispatch = {
    type: "message.dispatch",
    commandId: CommandId.make("c"),
    threadId: ThreadId.make("t"),
    messageId: MessageId.make("m"),
    text: "Hi",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "user",
    creationSource: "mobile",
  } as const;

  it("uses only the initiating connection on each turn, including a switch to desktop", () => {
    const message = {
      ...dispatch,
      context: { version: 1, records: [], client: connectionClient({ surface: "web" }, "linux") },
    } as const;
    const render = (props: Record<string, unknown>) =>
      withSentFromNote(
        withSentFrom(message, undefined, connectionClient(props, "win32")),
        "Which app?",
      );
    expect(render({ surface: "mobile", clientOs: "Android" })).toContain(
      "Promptician session: current frontend mobile, client OS Android, mode text, server OS Windows",
    );
    expect(render({ surface: "desktop", clientOs: "Windows" })).toContain(
      "current frontend desktop, client OS Windows",
    );
    expect(render({ surface: "web", clientOs: "Android" })).toContain(
      "current frontend web, client OS Android",
    );
    expect(render({ surface: "spoof", clientOs: "custom", deviceModel: "personal" })).toContain(
      "current frontend unknown, client OS unknown",
    );
    expect(withSentFrom(message, undefined).context.client).toBeUndefined();
  });

  it("stamps a message and replaces what the client claimed", () => {
    const claimed = {
      ...dispatch,
      context: { version: 1, records: [], sentFrom: "this_computer" },
    } as const;
    expect(withCommandSentFrom(claimed, "another_device")).toMatchObject({
      context: { version: 1, records: [], sentFrom: "another_device" },
    });
    expect(withCommandSentFrom(dispatch, "this_computer")).toMatchObject({
      context: { version: 1, records: [], sentFrom: "this_computer" },
    });
    expect(withCommandSentFrom(claimed, undefined)).toMatchObject({
      context: { version: 1, records: [] },
    });
    expect(
      (withCommandSentFrom(claimed, undefined) as typeof claimed).context.sentFrom,
    ).toBeUndefined();
    expect(withCommandSentFrom(dispatch, undefined)).toBe(dispatch);
  });

  it("leaves an edit that keeps its context alone", () => {
    const edit = {
      type: "queued-run.edit",
      commandId: CommandId.make("e"),
      threadId: ThreadId.make("t"),
      runId: RunId.make("r"),
      text: "Hi again",
    } as const;
    expect(withCommandSentFrom(edit, "another_device")).toBe(edit);
    expect(
      withCommandSentFrom({ ...edit, context: { version: 1, records: [] } }, "another_device"),
    ).toMatchObject({ context: { sentFrom: "another_device" } });
  });
});

describe("withSentFrom", () => {
  it("stamps a new thread's first message", () => {
    const first = { text: "Hi", attachments: [] };
    expect(withSentFrom(first, "this_computer")).toEqual({
      ...first,
      context: { version: 1, records: [], sentFrom: "this_computer" },
    });
    expect(withSentFrom(first, undefined)).toBe(first);
  });
});
