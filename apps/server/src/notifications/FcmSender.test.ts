// @effect-diagnostics-next-line nodeBuiltinImport:off -- Effect's Crypto has no generateKeyPairSync or verify.
import * as NodeCrypto from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as FcmSender from "./FcmSender.ts";

const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const account = {
  project_id: "test-project",
  client_email: "push@test-project.iam.gserviceaccount.com",
  private_key: privateKey,
};
const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const input = { token: "device-token", data: { t3_kind: "agent_activity" } };

function layerTest(options: {
  readonly account: typeof account | null;
  readonly requests: HttpClientRequest.HttpClientRequest[];
  readonly responses: Response[];
}) {
  const http = HttpClient.make((request) => {
    options.requests.push(request);
    const response = options.responses.shift();
    return response
      ? Effect.succeed(HttpClientResponse.fromWeb(request, response))
      : Effect.die("unexpected request");
  });
  const unused = () => Effect.die("unused");
  const secrets = ServerSecretStore.ServerSecretStore.of({
    get: (name) =>
      Effect.succeed(
        name === FcmSender.FCM_SERVICE_ACCOUNT_SECRET && options.account !== null
          ? Option.some(new TextEncoder().encode(JSON.stringify(options.account)))
          : Option.none(),
      ),
    set: unused,
    create: unused,
    getOrCreateRandom: unused,
    remove: unused,
  });
  return FcmSender.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(ServerSecretStore.ServerSecretStore, secrets),
        Layer.succeed(HttpClient.HttpClient, http),
      ),
    ),
  );
}

const tokenResponse = () => Response.json({ access_token: "access-token" });

describe("FcmSender", () => {
  it.effect("sends nothing until a Firebase key is stored", () => {
    const requests: HttpClientRequest.HttpClientRequest[] = [];
    return Effect.gen(function* () {
      const sender = yield* FcmSender.FcmSender;
      expect(yield* sender.send(input)).toBe("not_configured");
      expect(requests).toEqual([]);
    }).pipe(Effect.provide(layerTest({ account: null, requests, responses: [] })));
  });

  it.effect("signs in to Google once and sends a high-priority data message", () => {
    const requests: HttpClientRequest.HttpClientRequest[] = [];
    return Effect.gen(function* () {
      const sender = yield* FcmSender.FcmSender;
      expect(yield* sender.send(input)).toBe("sent");
      expect(yield* sender.send(input)).toBe("sent");
      expect(requests.map((request) => request.url)).toEqual([
        "https://oauth2.googleapis.com/token",
        "https://fcm.googleapis.com/v1/projects/test-project/messages:send",
        "https://fcm.googleapis.com/v1/projects/test-project/messages:send",
      ]);

      const tokenBody = requests[0]!.body;
      if (tokenBody._tag !== "Uint8Array") throw new Error("Expected an encoded token request");
      const assertion = new URLSearchParams(new TextDecoder().decode(tokenBody.body)).get(
        "assertion",
      );
      const [header, claims, signature] = assertion!.split(".");
      expect(
        NodeCrypto.verify(
          "RSA-SHA256",
          Buffer.from(`${header}.${claims}`),
          publicKey,
          Buffer.from(signature!, "base64url"),
        ),
      ).toBe(true);
      expect(decodeJson(Buffer.from(claims!, "base64url").toString())).toMatchObject({
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
      });

      expect(requests[1]!.headers.authorization).toBe("Bearer access-token");
      const body = requests[1]!.body;
      if (body._tag !== "Uint8Array") throw new Error("Expected an encoded FCM body");
      expect(decodeJson(new TextDecoder().decode(body.body))).toEqual({
        message: {
          token: input.token,
          data: input.data,
          android: { priority: "HIGH", ttl: "14400s" },
        },
      });
    }).pipe(
      Effect.provide(
        layerTest({
          account,
          requests,
          responses: [tokenResponse(), Response.json({}), Response.json({})],
        }),
      ),
    );
  });

  it.effect("reports a token Firebase no longer knows", () =>
    Effect.gen(function* () {
      const sender = yield* FcmSender.FcmSender;
      expect(yield* sender.send(input)).toBe("unregistered");
    }).pipe(
      Effect.provide(
        layerTest({
          account,
          requests: [],
          responses: [
            tokenResponse(),
            Response.json(
              {
                error: {
                  details: [
                    {
                      "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                      errorCode: "UNREGISTERED",
                    },
                  ],
                },
              },
              { status: 404 },
            ),
          ],
        }),
      ),
    ),
  );
});
