import * as NodeNet from "node:net";
import * as NodeOS from "node:os";

import type {
  MessageSentFrom,
  OrchestrationMessageContext,
  OrchestrationV2Command,
} from "@t3tools/contracts";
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

/** Stamps a person's message with where they sent it; a client cannot claim it. */
export function withSentFrom<
  M extends { readonly text: string; readonly context?: OrchestrationMessageContext | undefined },
>(message: M, sentFrom: MessageSentFrom | undefined): M {
  if (message.context === undefined && sentFrom === undefined) return message;
  const { sentFrom: _claimed, ...context } = message.context ?? { version: 1, records: [] };
  return { ...message, context: sentFrom === undefined ? context : { ...context, sentFrom } };
}

export function withCommandSentFrom(
  command: OrchestrationV2Command,
  sentFrom: MessageSentFrom | undefined,
): OrchestrationV2Command {
  if (command.type === "message.dispatch") return withSentFrom(command, sentFrom);
  // An edit without context keeps the message's own context, including where it was sent from.
  if (command.type === "queued-run.edit" && command.context !== undefined) {
    return withSentFrom(command, sentFrom);
  }
  return command;
}
