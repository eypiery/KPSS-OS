/**
 * W11-I — webhook verifier (WAVE11_EXECUTION_BRIEF §4 "W11-I", test (4)): a valid signature is accepted; a 1-byte
 * change is rejected; a timestamp 301 s old is rejected (default 300 s tolerance); the same nonce twice is rejected
 * the second time. Plus the per-provider tolerance, malformed input and "invalid signatures do not burn nonces".
 */

import { describe, expect, it } from "vitest";
import { InMemoryReplayNonceStore, WebhookVerifier, computeWebhookSignature } from "../webhook-verifier.js";

const SECRET = "whsec_w11i_local_test_secret_0001";
const NOW_MS = Date.UTC(2026, 10, 20, 12, 0, 0);
const nowSec = Math.floor(NOW_MS / 1000);

function setup(toleranceSeconds?: number) {
  const now = () => NOW_MS;
  const store = new InMemoryReplayNonceStore(now);
  const verifier = new WebhookVerifier({ provider: "mock", secret: SECRET, nonceStore: store, toleranceSeconds, now });
  return { verifier, store };
}

function signed(body: string, timestamp: number, nonce: string) {
  const ts = String(timestamp);
  return { rawBody: body, timestamp: ts, nonce, signature: `sha256=${computeWebhookSignature(SECRET, ts, nonce, body)}` };
}

describe("W11-I (4) webhook verifier", () => {
  const body = JSON.stringify({ event: "connection.updated", id: "evt_1" });

  it("accepts a valid signature", async () => {
    const { verifier } = setup();
    expect(await verifier.verify(signed(body, nowSec, "nonce-valid-0001"))).toEqual({ ok: true });
  });

  it("rejects a 1-byte change of the body or of the signature", async () => {
    const { verifier } = setup();
    const req = signed(body, nowSec, "nonce-tamper-001");
    const tamperedBody = `${body.slice(0, -2)}X${body.slice(-1)}`;
    expect(Buffer.byteLength(tamperedBody)).toBe(Buffer.byteLength(body));
    expect(await verifier.verify({ ...req, rawBody: tamperedBody })).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
    const sig = req.signature;
    const flipped = `${sig.slice(0, -1)}${sig.endsWith("0") ? "1" : "0"}`;
    expect(await verifier.verify({ ...req, signature: flipped })).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
    const otherSecret = computeWebhookSignature(`${SECRET}x`, req.timestamp, req.nonce, body);
    expect(await verifier.verify({ ...req, signature: otherSecret })).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
  });

  it("rejects a timestamp 301 s old, accepts 300 s, and rejects the same skew in the future", async () => {
    const { verifier } = setup();
    expect(await verifier.verify(signed(body, nowSec - 301, "nonce-old-00301"))).toEqual({ ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" });
    expect(await verifier.verify(signed(body, nowSec - 300, "nonce-old-00300"))).toEqual({ ok: true });
    expect(await verifier.verify(signed(body, nowSec + 301, "nonce-fut-00301"))).toEqual({ ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" });
  });

  it("rejects the same nonce the second time", async () => {
    const { verifier } = setup();
    const req = signed(body, nowSec, "nonce-replay-001");
    expect(await verifier.verify(req)).toEqual({ ok: true });
    expect(await verifier.verify(req)).toEqual({ ok: false, reason: "REPLAYED_NONCE" });
    // A fresh, valid signature over the same nonce is still a replay.
    expect(await verifier.verify(signed("{}", nowSec, "nonce-replay-001"))).toEqual({ ok: false, reason: "REPLAYED_NONCE" });
  });

  it("an invalid signature does not consume the nonce", async () => {
    const { verifier, store } = setup();
    const req = signed(body, nowSec, "nonce-unburnt-01");
    expect(await verifier.verify({ ...req, rawBody: "forged" })).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
    expect(store.size).toBe(0);
    expect(await verifier.verify(req)).toEqual({ ok: true });
  });

  it("honours a per-provider tolerance", async () => {
    const { verifier } = setup(60);
    expect(await verifier.verify(signed(body, nowSec - 61, "nonce-tol60-0001"))).toEqual({ ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" });
    expect(await verifier.verify(signed(body, nowSec - 59, "nonce-tol60-0002"))).toEqual({ ok: true });
  });

  it("fails closed on malformed input and weak configuration", async () => {
    const { verifier } = setup();
    const req = signed(body, nowSec, "nonce-malformed1");
    expect(await verifier.verify({ ...req, signature: "zz" })).toEqual({ ok: false, reason: "MALFORMED" });
    expect(await verifier.verify({ ...req, timestamp: "12.5" })).toEqual({ ok: false, reason: "MALFORMED" });
    expect(await verifier.verify({ ...req, nonce: "short" })).toEqual({ ok: false, reason: "MALFORMED" });
    expect(() => new WebhookVerifier({ provider: "p", secret: "short", nonceStore: new InMemoryReplayNonceStore() })).toThrow();
    expect(
      () => new WebhookVerifier({ provider: "p", secret: SECRET, toleranceSeconds: 0, nonceStore: new InMemoryReplayNonceStore() }),
    ).toThrow();
  });
});
