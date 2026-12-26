import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { resolveCodexVoiceCommand } from "./codexVoiceCommand.ts";

const decodeSettings = Schema.decodeSync(ServerSettings);

it.layer(NodeServices.layer)("resolveCodexVoiceCommand", (it) => {
  it.effect("starts the configured Codex install as an app-server", () =>
    Effect.gen(function* () {
      const settings = decodeSettings({
        providerInstances: {
          [ProviderInstanceId.make("codex")]: {
            driver: "codex",
            config: {
              binaryPath: "/opt/codex/bin/codex",
              homePath: "/tmp/codex-home",
              launchArgs: "--enable voice_preview",
            },
          },
        },
      });
      const command = yield* resolveCodexVoiceCommand(settings, {
        OPENAI_API_KEY: "unused",
        CODEX_API_KEY: "unused",
      });
      expect(Option.isSome(command)).toBe(true);
      const value = Option.getOrThrow(command);
      expect(value.command).toBe("/opt/codex/bin/codex");
      expect(value.args[0]).toBe("app-server");
      expect(value.args.slice(-2)).toEqual(["--enable", "voice_preview"]);
      expect(value.env.OPENAI_API_KEY).toBeUndefined();
      expect(value.env.CODEX_API_KEY).toBeUndefined();
      expect(value.env.CODEX_HOME).toBe((yield* Path.Path).resolve("/tmp/codex-home"));
    }),
  );

  it.effect("prefers the default instance over other enabled Codex instances", () =>
    Effect.gen(function* () {
      const settings = decodeSettings({
        providerInstances: {
          [ProviderInstanceId.make("codex")]: {
            driver: "codex",
            config: { binaryPath: "default-codex" },
          },
          [ProviderInstanceId.make("codex-work")]: {
            driver: "codex",
            config: { binaryPath: "work-codex" },
          },
        },
      });
      const value = Option.getOrThrow(yield* resolveCodexVoiceCommand(settings, {}));
      expect(value.command).toBe("default-codex");
    }),
  );

  it.effect("reports no command when every Codex instance is disabled", () =>
    Effect.gen(function* () {
      const settings = decodeSettings({
        providerInstances: {
          [ProviderInstanceId.make("codex")]: {
            driver: "codex",
            enabled: false,
            config: { binaryPath: "codex" },
          },
        },
      });
      expect(Option.isNone(yield* resolveCodexVoiceCommand(settings, {}))).toBe(true);
    }),
  );

  it.effect("falls back to a PATH lookup when no binary path is configured", () =>
    Effect.gen(function* () {
      const value = Option.getOrThrow(yield* resolveCodexVoiceCommand(DEFAULT_SERVER_SETTINGS, {}));
      expect(value.command).toBe("codex");
      expect(value.args[0]).toBe("app-server");
    }),
  );
});
