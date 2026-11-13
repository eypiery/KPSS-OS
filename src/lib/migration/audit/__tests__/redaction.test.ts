/**
 * @fileoverview W0-C5 — sensitive-key + secret-value detection / redaction.
 */

import { describe, expect, it } from "vitest";
import {
  REDACTED,
  detectSecretInValue,
  isSensitiveMetadataKey,
  redactMetadata,
  scanForSecrets,
} from "../index";

describe("isSensitiveMetadataKey", () => {
  it("flags credential-ish key names in any casing / separator style", () => {
    for (const key of [
      "password",
      "Password",
      "access_token",
      "accessToken",
      "refresh_token",
      "Authorization",
      "cookie",
      "service_role",
      "serviceRoleKey",
      "api_key",
      "client_secret",
      "DATABASE_URL",
      "connectionString",
      "private_key",
      "answer_key",
      "rubric",
      "correctIndex",
      "correct_index",
      "correctOptionId",
    ]) {
      expect(isSensitiveMetadataKey(key), key).toBe(true);
    }
  });

  it("does not flag ordinary keys", () => {
    for (const key of ["reason", "batchSize", "rowCount", "note", "attempt", "shard", "region", "correctCount"]) {
      expect(isSensitiveMetadataKey(key), key).toBe(false);
    }
  });
});

describe("detectSecretInValue", () => {
  it("catches JWTs, bearer headers, DB URLs, key prefixes, PEM blocks", () => {
    expect(detectSecretInValue("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef123456")).toBe("jwt");
    expect(detectSecretInValue("Bearer sk-abcdef0123456789ABCDEF")).toBe("bearer-header");
    expect(detectSecretInValue("postgresql://user:pw@db.example.com:5432/app")).toBe("db-connection-string");
    expect(detectSecretInValue("sbp_0123456789abcdef0123")).toBe("secret-key-prefix");
    expect(detectSecretInValue("-----BEGIN PRIVATE KEY-----\nMII...")).toBe("pem-private-key");
    expect(detectSecretInValue("AKIAIOSFODNN7EXAMPLE")).toBe("aws-access-key");
  });

  it("passes ordinary text", () => {
    expect(detectSecretInValue("re-backfilled shard 3 after a checksum mismatch")).toBeNull();
    expect(detectSecretInValue("MIG-42")).toBeNull();
  });
});

describe("scanForSecrets", () => {
  it("reports sensitive keys and secret-shaped values with paths", () => {
    const result = scanForSecrets({
      note: "ok",
      authorization: "whatever",
      nested: { connectionString: "x", token: "y" },
      list: ["fine", "postgres://u:p@h/db"],
      leakedInValue: "our key is eyJ0eXAiOiJKV1QifQ.eyJhIjoxfQ.zzzzzzzzzzzz",
    });
    expect(result.clean).toBe(false);
    expect(result.sensitiveKeys).toEqual(
      expect.arrayContaining(["authorization", "nested.connectionString", "nested.token"]),
    );
    expect(result.secretValues.map((v) => v.path)).toEqual(
      expect.arrayContaining(["list[1]", "leakedInValue"]),
    );
  });

  it("clean on safe metadata", () => {
    expect(scanForSecrets({ batchSize: 500, region: "eu-central-1", note: "resumed" }).clean).toBe(true);
  });
});

describe("redactMetadata", () => {
  it("drops sensitive keys, redacts secret values, keeps safe data", () => {
    const redacted = redactMetadata({
      batchSize: 500,
      token: "secret-value",
      dsn: "postgres://x",
      note: "Bearer sk-abcdefabcdefabcdef",
      safeNote: "ok",
    }) as Record<string, unknown>;
    expect(redacted.batchSize).toBe(500);
    expect("token" in redacted).toBe(false); // sensitive key dropped
    expect("dsn" in redacted).toBe(false); // sensitive key dropped
    expect(redacted.note).toBe(REDACTED); // safe key, secret-shaped value redacted
    expect(redacted.safeNote).toBe("ok");
  });
});
