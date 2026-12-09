/**
 * @fileoverview Inbound webhook verifier (W11-I, WAVE11 §4; §SEC37).
 *
 * HMAC-SHA256 over `${timestamp}.${nonce}.${rawBody}` with the provider's shared secret, compared with
 * `crypto.timingSafeEqual`. A per-provider timestamp tolerance (default 300 s, applied in both directions) bounds
 * the replay window, and a nonce store rejects a second delivery of the same nonce inside it. The order of checks is
 * fixed and fail-closed: input shape → timestamp window → signature → nonce. The nonce is remembered only after the
 * signature is valid, so an unauthenticated caller cannot burn nonces.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

/** Replay-protection port: remembers a nonce until `expiresAtMs`; returns false when it was already present. */
export interface ReplayNonceStore {
  rememberIfNew(provider: string, nonce: string, expiresAtMs: number): Promise<boolean>;
}

/** In-memory nonce store (single process; tests and local use). Expired entries are purged on access. */
export class InMemoryReplayNonceStore implements ReplayNonceStore {
  private readonly seen = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  async rememberIfNew(provider: string, nonce: string, expiresAtMs: number): Promise<boolean> {
    const current = this.now();
    for (const [key, expiry] of this.seen) {
      if (expiry <= current) this.seen.delete(key);
    }
    const key = `${provider}\u0000${nonce}`;
    if (this.seen.has(key)) return false;
    this.seen.set(key, expiresAtMs);
    return true;
  }

  get size(): number {
    return this.seen.size;
  }
}

export interface WebhookVerifierConfig {
  provider: string;
  secret: string | Buffer;
  /** Accepted clock skew / age in seconds. Default 300. */
  toleranceSeconds?: number;
  nonceStore: ReplayNonceStore;
  /** Clock in milliseconds (injectable for tests). */
  now?: () => number;
}

export interface WebhookRequest {
  rawBody: string | Buffer;
  /** Hex HMAC, optionally prefixed with `sha256=`. */
  signature: string;
  /** Unix seconds (decimal string or number). */
  timestamp: string | number;
  nonce: string;
}

export type WebhookRejection =
  | "MALFORMED"
  | "TIMESTAMP_OUT_OF_WINDOW"
  | "BAD_SIGNATURE"
  | "REPLAYED_NONCE";

export type WebhookVerificationResult = { ok: true } | { ok: false; reason: WebhookRejection };

const NONCE_RE = /^[A-Za-z0-9._~-]{8,128}$/;
const HEX_SHA256_RE = /^[0-9a-f]{64}$/;

export function computeWebhookSignature(secret: string | Buffer, timestamp: string, nonce: string, rawBody: string | Buffer): string {
  const mac = createHmac("sha256", secret);
  mac.update(`${timestamp}.${nonce}.`);
  mac.update(rawBody);
  return mac.digest("hex");
}

export class WebhookVerifier {
  private readonly toleranceSeconds: number;
  private readonly now: () => number;

  constructor(private readonly config: WebhookVerifierConfig) {
    const tolerance = config.toleranceSeconds ?? DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
    if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error("toleranceSeconds must be a positive number");
    if ((typeof config.secret === "string" ? Buffer.byteLength(config.secret) : config.secret.length) < 16) {
      throw new Error("webhook secret must be at least 16 bytes");
    }
    this.toleranceSeconds = tolerance;
    this.now = config.now ?? Date.now;
  }

  async verify(request: WebhookRequest): Promise<WebhookVerificationResult> {
    const timestamp = String(request.timestamp);
    if (!/^\d{1,12}$/.test(timestamp) || !NONCE_RE.test(request.nonce)) return { ok: false, reason: "MALFORMED" };
    const provided = request.signature.startsWith("sha256=") ? request.signature.slice(7) : request.signature;
    if (!HEX_SHA256_RE.test(provided)) return { ok: false, reason: "MALFORMED" };

    const nowMs = this.now();
    const ageSeconds = nowMs / 1000 - Number(timestamp);
    if (Math.abs(ageSeconds) > this.toleranceSeconds) return { ok: false, reason: "TIMESTAMP_OUT_OF_WINDOW" };

    const expected = Buffer.from(computeWebhookSignature(this.config.secret, timestamp, request.nonce, request.rawBody), "hex");
    const actual = Buffer.from(provided, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return { ok: false, reason: "BAD_SIGNATURE" };

    // Remember the nonce for the rest of the window in which this timestamp could still be accepted.
    const expiresAtMs = (Number(timestamp) + this.toleranceSeconds) * 1000 + 1;
    const fresh = await this.config.nonceStore.rememberIfNew(this.config.provider, request.nonce, expiresAtMs);
    if (!fresh) return { ok: false, reason: "REPLAYED_NONCE" };
    return { ok: true };
  }
}
