import * as NodeNet from "node:net";
import * as NodeOS from "node:os";

import * as Schema from "effect/Schema";
import { ClientOs, ClientSurface } from "@t3tools/contracts/baseSchemas";
import type {
  MessageClient,
  MessageSentFrom,
  OrchestrationMessageContext,
} from "@t3tools/contracts/composerContext";
import type { OrchestrationV2Command } from "@t3tools/contracts/orchestrationV2";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

import { resolveClientIpAddress } from "../auth/utils.ts";

const isLoopback = (address: string) =>
  (NodeNet.isIPv4(address) && address.startsWith("127.")) || address === "::1";

function isOwnAddress(address: string, interfaces: ReturnType<typeof NodeOS.networkInterfaces>) {
  return Object.values(interfaces).some((entries) =>
    (entries ?? []).some((entry) => entry.address.split("%")[0] === address),
  );
}

/**
 * Whether a client connection comes from the computer this server runs on. The desktop app's own
 * session counts even through WSL; others are judged by address, where a local proxy (Tailscale
 * Serve, the relay client) stands for the client it names in X-Forwarded-For.
 */
export function connectionSentFrom(
  request: HttpServerRequest.HttpServerRequest,
  subject: string,
  interfaces = NodeOS.networkInterfaces(),
): MessageSentFrom | undefined {
  if (subject === "desktop-bootstrap") return "this_computer";
  const address = resolveClientIpAddress(request);
  if (address === undefined) return undefined;
  return isLoopback(address) || isOwnAddress(address, interfaces)
    ? "this_computer"
    : "another_device";
}

const isSurface = Schema.is(ClientSurface);
const isOs = Schema.is(ClientOs);

export function connectionClient(
  props: Readonly<Record<string, unknown>>,
  platform: NodeJS.Platform,
): MessageClient {
  return {
    ...(isSurface(props.surface) ? { surface: props.surface } : {}),
    ...(isOs(props.clientOs) ? { os: props.clientOs } : {}),
    serverOs:
      platform === "win32"
        ? "Windows"
        : platform === "darwin"
          ? "macOS"
          : platform === "linux"
            ? "Linux"
            : "other",
    mode: "text",
  };
}

/** Stamps a person's message with where they sent it; a client cannot claim it. */
export function withSentFrom<
  M extends { readonly text: string; readonly context?: OrchestrationMessageContext | undefined },
>(message: M, sentFrom: MessageSentFrom | undefined, client?: MessageClient): M {
  if (message.context === undefined && sentFrom === undefined && client === undefined)
    return message;
  const {
    sentFrom: _claimed,
    client: _claimedClient,
    ...context
  } = message.context ?? { version: 1, records: [] };
  return {
    ...message,
    context: { ...context, ...(sentFrom ? { sentFrom } : {}), ...(client ? { client } : {}) },
  };
}

export function withCommandSentFrom(
  command: OrchestrationV2Command,
  sentFrom: MessageSentFrom | undefined,
  client?: MessageClient,
): OrchestrationV2Command {
  if (command.type === "message.dispatch") return withSentFrom(command, sentFrom, client);
  // An edit without context keeps the message's own context, including where it was sent from.
  if (command.type === "queued-run.edit" && command.context !== undefined) {
    return withSentFrom(command, sentFrom, client);
  }
  return command;
}
