import * as Schema from "effect/Schema";
import { ThreadId } from "./baseSchemas.ts";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export class VoiceApiError extends Schema.TaggedError<VoiceApiError>()("VoiceApiError", {
  reason: Schema.Literal("upstream_unavailable"),
  message: Schema.String,
}) {}

export const CodexVoiceSessionInput = Schema.Union([
  // The WebRTC offer is carried verbatim: trimming it strips the trailing CRLF
  // that closes the last SDP line, and the answering server rejects the body.
  Schema.Struct({
    action: Schema.Literal("start"),
    threadId: ThreadId,
    sdp: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(64_000)),
    voice: Schema.optionalKey(TrimmedNonEmptyString),
  }),
  Schema.Struct({
    action: Schema.Literals(["stop", "heartbeat"]),
    sessionId: TrimmedNonEmptyString,
    titleSeed: Schema.optionalKey(TrimmedNonEmptyString),
  }),
]);
export type CodexVoiceSessionInput = typeof CodexVoiceSessionInput.Type;
export const CodexVoiceSessionResult = Schema.Struct({
  sessionId: Schema.String,
  needsTitle: Schema.optionalKey(Schema.Boolean),
  sdp: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  /** Progress lines for the voice panel, drained as the call runs. */
  notices: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type CodexVoiceSessionResult = typeof CodexVoiceSessionResult.Type;
