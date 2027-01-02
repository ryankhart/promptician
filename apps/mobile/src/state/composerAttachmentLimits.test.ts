import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  MAX_VIDEO_BYTES,
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
} from "@t3tools/contracts/chatAttachment";
import type { ServerConfig } from "@t3tools/contracts/server";
import { mSource } from "gt-react-native";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { DraftComposerAttachment } from "../lib/composerImages";

const state = vi.hoisted(() => ({
  configs: new Map<EnvironmentId, ServerConfig>(),
}));

const environmentServerConfigsAtom = Symbol("environmentServerConfigsAtom");

vi.mock("./atom-registry", () => ({
  appAtomRegistry: {
    get: (atom: unknown) => {
      if (atom === environmentServerConfigsAtom) return state.configs;
      throw new Error(`Unexpected atom: ${String(atom)}`);
    },
  },
}));

vi.mock("./server", () => ({
  environmentServerConfigsAtom,
}));

vi.mock("./use-composer-drafts", () => ({
  getComposerDraftSnapshot: () => ({}),
}));

const { selectDraftServerAttachments } = await import("./composerAttachmentLimits");

const ENV_ID = EnvironmentId.make("env-video-test");
const DRAFT_KEY = `${ENV_ID}:thread-1`;

function makeServerConfig(
  fileAttachments: ServerConfig["environment"]["capabilities"]["fileAttachments"],
): ServerConfig {
  return {
    environment: {
      capabilities: {
        fileAttachments,
      },
    },
  } as unknown as ServerConfig;
}

function makeFileAttachment(
  overrides: Partial<DraftComposerAttachment> = {},
): DraftComposerAttachment {
  return {
    id: "att-1",
    type: "file",
    name: "1000010232.mp4",
    mimeType: "video/mp4",
    sizeBytes: 120 * 1024 * 1024,
    fileUri: "file:///documents/1000010232.mp4",
    ...overrides,
  } as DraftComposerAttachment;
}

describe("selectDraftServerAttachments", () => {
  beforeEach(() => {
    state.configs = new Map();
  });

  it("keeps videos above 50 MB when the server advertises maxVideoBytes", () => {
    state.configs = new Map([
      [
        ENV_ID,
        makeServerConfig({
          maxUploadBytes: PROVIDER_SEND_TURN_MAX_FILE_BYTES,
          maxVideoBytes: MAX_VIDEO_BYTES,
        }),
      ],
    ]);

    const video = makeFileAttachment();
    const result = selectDraftServerAttachments(DRAFT_KEY, [video], mSource);

    expect(result.attachments).toEqual([video]);
    expect(result.warnings).toEqual([]);
  });

  it("keeps videos above 50 MB while the target server config is not loaded yet", () => {
    const video = makeFileAttachment();
    const result = selectDraftServerAttachments("new-task:unassigned", [video], mSource);

    expect(result.attachments).toEqual([video]);
    expect(result.warnings).toEqual([]);
  });

  it("rejects videos above 50 MB on older servers without maxVideoBytes", () => {
    state.configs = new Map([
      [
        ENV_ID,
        makeServerConfig({
          maxUploadBytes: PROVIDER_SEND_TURN_MAX_FILE_BYTES,
        }),
      ],
    ]);

    const video = makeFileAttachment();
    const result = selectDraftServerAttachments(DRAFT_KEY, [video], mSource);

    expect(result.attachments).toEqual([]);
    expect(result.warnings).toEqual(["'1000010232.mp4' exceeds the 50 MB attachment limit."]);
  });

  it("still rejects non-video files above 50 MB even when maxVideoBytes is larger", () => {
    state.configs = new Map([
      [
        ENV_ID,
        makeServerConfig({
          maxUploadBytes: PROVIDER_SEND_TURN_MAX_FILE_BYTES,
          maxVideoBytes: MAX_VIDEO_BYTES,
        }),
      ],
    ]);

    const archive = makeFileAttachment({
      name: "archive.zip",
      mimeType: "application/zip",
      sizeBytes: 120 * 1024 * 1024,
    });
    const result = selectDraftServerAttachments(DRAFT_KEY, [archive], mSource);

    expect(result.attachments).toEqual([]);
    expect(result.warnings).toEqual(["'archive.zip' exceeds the 50 MB attachment limit."]);
  });

  it("rejects videos that exceed the server's maxVideoBytes", () => {
    state.configs = new Map([
      [
        ENV_ID,
        makeServerConfig({
          maxUploadBytes: PROVIDER_SEND_TURN_MAX_FILE_BYTES,
          maxVideoBytes: MAX_VIDEO_BYTES,
        }),
      ],
    ]);

    const hugeVideo = makeFileAttachment({
      sizeBytes: MAX_VIDEO_BYTES + 1,
    });
    const result = selectDraftServerAttachments(DRAFT_KEY, [hugeVideo], mSource);

    expect(result.attachments).toEqual([]);
    expect(result.warnings).toEqual(["'1000010232.mp4' exceeds the 4096 MB attachment limit."]);
  });

  it("rejects files when the server does not support file attachments", () => {
    state.configs = new Map([[ENV_ID, makeServerConfig(undefined)]]);

    const video = makeFileAttachment();
    const result = selectDraftServerAttachments(DRAFT_KEY, [video], mSource);

    expect(result.attachments).toEqual([]);
    expect(result.warnings).toEqual([
      "'1000010232.mp4' was skipped because this server does not support files.",
    ]);
  });
});
