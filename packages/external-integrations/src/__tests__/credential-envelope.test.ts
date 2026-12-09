/**
 * W11-I — credential envelope (WAVE11_EXECUTION_BRIEF §4 "W11-I", test (6)): round trip OK; tampered tag → throws;
 * revoked key → throws. Plus key-id / context binding, random IVs and key validation. Test keys are generated per
 * run; no key material is stored.
 */

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CredentialEnvelope, CredentialEnvelopeError, type CredentialEnvelopeV1 } from "../credential-envelope.js";

function flipFirstChar(b64url: string): string {
  const first = b64url[0] === "A" ? "B" : "A";
  return `${first}${b64url.slice(1)}`;
}

function setup(): CredentialEnvelope {
  return new CredentialEnvelope({ keys: { "k-2026-01": randomBytes(32), "k-2026-02": randomBytes(32) }, activeKeyId: "k-2026-02" });
}

function expectCode(fn: () => unknown, code: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(CredentialEnvelopeError);
  expect((caught as CredentialEnvelopeError).code).toBe(code);
}

describe("W11-I (6) credential envelope", () => {
  const ctx = "mock:11111111-aaaa-4000-8000-000000000001:refresh_token";

  it("round-trips and names the sealing key", () => {
    const env = setup();
    const sealed = env.encrypt("refresh-token-value-ğüşıöç", ctx);
    expect(sealed).toMatchObject({ v: 1, alg: "A256GCM", kid: "k-2026-02" });
    expect(JSON.stringify(sealed)).not.toContain("refresh-token-value");
    expect(env.decrypt(sealed, ctx)).toBe("refresh-token-value-ğüşıöç");
  });

  it("tampered tag → throws", () => {
    const env = setup();
    const sealed = env.encrypt("secret", ctx);
    expectCode(() => env.decrypt({ ...sealed, tag: flipFirstChar(sealed.tag) }, ctx), "DECRYPT_FAILED");
  });

  it("tampered ciphertext, IV, context or key id → throws", () => {
    const env = setup();
    const sealed = env.encrypt("secret-value", ctx);
    expectCode(() => env.decrypt({ ...sealed, ct: flipFirstChar(sealed.ct) }, ctx), "DECRYPT_FAILED");
    expectCode(() => env.decrypt({ ...sealed, iv: flipFirstChar(sealed.iv) }, ctx), "DECRYPT_FAILED");
    expectCode(() => env.decrypt(sealed, "mock:other-user:refresh_token"), "DECRYPT_FAILED");
    expectCode(() => env.decrypt({ ...sealed, kid: "k-2026-01" }, ctx), "DECRYPT_FAILED");
    expectCode(() => env.decrypt({ ...sealed, kid: "k-unknown" }, ctx), "KEY_UNKNOWN");
    expectCode(() => env.decrypt({ ...sealed, v: 2 } as unknown as CredentialEnvelopeV1, ctx), "ENVELOPE_MALFORMED");
    expectCode(() => env.decrypt({ ...sealed, tag: "short" }, ctx), "ENVELOPE_MALFORMED");
  });

  it("revoked key → throws (decrypt) and refuses new encryptions under it", () => {
    const env = setup();
    const sealed = env.encrypt("secret", ctx);
    env.revoke("k-2026-02");
    expect(env.isRevoked("k-2026-02")).toBe(true);
    expectCode(() => env.decrypt(sealed, ctx), "KEY_REVOKED");
    expectCode(() => env.encrypt("again", ctx), "KEY_REVOKED");
  });

  it("uses a fresh IV per encryption", () => {
    const env = setup();
    const a = env.encrypt("same", ctx);
    const b = env.encrypt("same", ctx);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("validates keys", () => {
    expectCode(() => new CredentialEnvelope({ keys: { k: randomBytes(16) }, activeKeyId: "k" }), "KEY_INVALID");
    expectCode(() => new CredentialEnvelope({ keys: { k: randomBytes(32) }, activeKeyId: "missing" }), "KEY_UNKNOWN");
    expectCode(() => new CredentialEnvelope({ keys: { "bad id!": randomBytes(32) }, activeKeyId: "bad id!" }), "KEY_INVALID");
  });
});
