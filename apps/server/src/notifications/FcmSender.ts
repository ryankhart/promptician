// @effect-diagnostics-next-line nodeBuiltinImport:off -- Effect's Crypto has no RSA signing.
import * as NodeCrypto from "node:crypto";

import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";

/** Holds the Firebase service-account JSON. Without it nothing is sent. */
export const FCM_SERVICE_ACCOUNT_SECRET = "fcm-service-account";

const FCM_HTTP_STAGE_TIMEOUT = "10 seconds";
// A phone that was offline still gets the alert when it reconnects within this window.
const FCM_MESSAGE_TTL_SECONDS = 4 * 60 * 60;
export const FCM_MESSAGE_TTL_MS = FCM_MESSAGE_TTL_SECONDS * 1000;

const ServiceAccount = Schema.Struct({
  project_id: Schema.NonEmptyString,
  client_email: Schema.NonEmptyString,
  private_key: Schema.NonEmptyString,
});
const decodeServiceAccount = Schema.decodeUnknownEffect(Schema.fromJsonString(ServiceAccount));
const decodeAccessToken = Schema.decodeUnknownEffect(
  Schema.Struct({ access_token: Schema.NonEmptyString }),
);
const decodeFcmError = Schema.decodeUnknownOption(
  Schema.Struct({
    error: Schema.Struct({
      details: Schema.optional(
        Schema.Array(
          Schema.Struct({
            "@type": Schema.optional(Schema.String),
            errorCode: Schema.optional(Schema.String),
          }),
        ),
      ),
    }),
  }),
);

export class FcmSendError extends Schema.TaggedError<FcmSendError>()("FcmSendError", {
  stage: Schema.Literals(["configuration", "authorize", "send"]),
  status: Schema.NullOr(Schema.Number),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return `Firebase ${this.stage} failed${this.status === null ? "" : ` (${this.status})`}.`;
  }
}

export type FcmSendResult = "sent" | "unregistered" | "not_configured";

export class FcmSender extends Context.Service<
  FcmSender,
  {
    readonly send: (input: {
      readonly token: string;
      readonly data: Readonly<Record<string, string>>;
    }) => Effect.Effect<FcmSendResult, FcmSendError>;
  }
>()("t3/notifications/FcmSender") {}

function base64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

/** The signed request Google exchanges for a one-hour access token. */
function signAssertion(account: typeof ServiceAccount.Type, issuedAt: number): string {
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  )}`;
  const signature = NodeCrypto.createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.private_key)
    .toString("base64url");
  return `${unsigned}.${signature}`;
}

const make = Effect.gen(function* () {
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const client = yield* HttpClient.HttpClient;

  const authorize = Effect.gen(function* () {
    const stored = yield* secrets
      .get(FCM_SERVICE_ACCOUNT_SECRET)
      .pipe(
        Effect.mapError(
          (cause) => new FcmSendError({ stage: "configuration", status: null, cause }),
        ),
      );
    if (Option.isNone(stored)) return Option.none();
    const account = yield* decodeServiceAccount(new TextDecoder().decode(stored.value)).pipe(
      Effect.mapError((cause) => new FcmSendError({ stage: "configuration", status: null, cause })),
    );
    const now = yield* DateTime.now;
    const assertion = yield* Effect.try({
      try: () => signAssertion(account, Math.floor(now.epochMilliseconds / 1000)),
      catch: (cause) => new FcmSendError({ stage: "authorize", status: null, cause }),
    });
    const response = yield* client
      .execute(
        HttpClientRequest.post("https://oauth2.googleapis.com/token").pipe(
          HttpClientRequest.bodyUrlParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion,
          }),
        ),
      )
      .pipe(
        Effect.timeout(FCM_HTTP_STAGE_TIMEOUT),
        Effect.mapError((cause) => new FcmSendError({ stage: "authorize", status: null, cause })),
      );
    if (response.status !== 200) {
      return yield* new FcmSendError({ stage: "authorize", status: response.status });
    }
    const accessToken = yield* response.json.pipe(
      Effect.timeout(FCM_HTTP_STAGE_TIMEOUT),
      Effect.flatMap(decodeAccessToken),
      Effect.map((body) => body.access_token),
      Effect.mapError(
        (cause) => new FcmSendError({ stage: "authorize", status: response.status, cause }),
      ),
    );
    return Option.some({ projectId: account.project_id, accessToken });
  });
  const [authorization, invalidateAuthorization] = yield* Effect.cachedInvalidateWithTTL(
    authorize,
    "50 minutes",
  );

  return FcmSender.of({
    send: Effect.fn("FcmSender.send")(function* (input) {
      const authorized = yield* authorization.pipe(Effect.tapError(() => invalidateAuthorization));
      if (Option.isNone(authorized)) {
        // Not cached, so adding the key takes effect on the next send.
        yield* invalidateAuthorization;
        return "not_configured";
      }
      const response = yield* HttpClientRequest.post(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(authorized.value.projectId)}/messages:send`,
      ).pipe(
        HttpClientRequest.bearerToken(authorized.value.accessToken),
        HttpClientRequest.bodyJson({
          message: {
            token: input.token,
            data: input.data,
            // High priority wakes a dozing phone; the app posts the notification itself.
            android: { priority: "HIGH", ttl: `${FCM_MESSAGE_TTL_SECONDS}s` },
          },
        }),
        Effect.flatMap(client.execute),
        Effect.timeout(FCM_HTTP_STAGE_TIMEOUT),
        Effect.mapError((cause) => new FcmSendError({ stage: "send", status: null, cause })),
      );
      if (response.status >= 200 && response.status < 300) return "sent";
      if (response.status === 401) yield* invalidateAuthorization;
      const body = yield* response.json.pipe(
        Effect.timeout(FCM_HTTP_STAGE_TIMEOUT),
        Effect.mapError(
          (cause) => new FcmSendError({ stage: "send", status: response.status, cause }),
        ),
      );
      const unregistered = Option.match(decodeFcmError(body), {
        onNone: () => false,
        onSome: (decoded) =>
          decoded.error.details?.some(
            (detail) =>
              detail["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError" &&
              detail.errorCode === "UNREGISTERED",
          ) === true,
      });
      if (unregistered) return "unregistered";
      return yield* new FcmSendError({ stage: "send", status: response.status });
    }),
  });
});

export const layer = Layer.effect(FcmSender, make);
