/**
 * @fileoverview OAuth authorization state + PKCE (S256) for provider connections (W11-I, WAVE11 §4; §SEC37).
 *
 * `begin` mints a random `state` and a PKCE code verifier, stores them bound to `(userId, provider)` with a TTL,
 * and returns the S256 code challenge for the authorization URL. `complete` consumes the state exactly once: the
 * record is removed on ANY presentation (unknown, expired, wrong user or provider, or valid), so a state can never
 * be replayed. Records are keyed by sha256(state); the raw state is never stored.
 */

import { createHash, randomBytes } from "node:crypto";

export const DEFAULT_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export interface OAuthStateRecord {
  readonly stateHash: string;
  readonly userId: string;
  readonly provider: string;
  readonly codeVerifier: string;
  readonly redirectUri?: string;
  readonly expiresAtMs: number;
}

/** Store port. `take` must atomically return AND delete the record (single use). */
export interface OAuthStateStore {
  put(record: OAuthStateRecord): Promise<void>;
  take(stateHash: string): Promise<OAuthStateRecord | null>;
}

export class InMemoryOAuthStateStore implements OAuthStateStore {
  private readonly records = new Map<string, OAuthStateRecord>();

  async put(record: OAuthStateRecord): Promise<void> {
    if (this.records.has(record.stateHash)) throw new Error("duplicate OAuth state");
    this.records.set(record.stateHash, record);
  }

  async take(stateHash: string): Promise<OAuthStateRecord | null> {
    const record = this.records.get(stateHash) ?? null;
    this.records.delete(stateHash);
    return record;
  }

  get size(): number {
    return this.records.size;
  }
}

export interface OAuthBeginInput {
  userId: string;
  provider: string;
  redirectUri?: string;
}

export interface OAuthBeginResult {
  readonly state: string;
  readonly codeVerifier: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: "S256";
  readonly expiresAtMs: number;
}

export interface OAuthCompleteInput {
  state: string;
  userId: string;
  provider: string;
}

export type OAuthCompleteRejection = "UNKNOWN_OR_USED" | "EXPIRED" | "BINDING_MISMATCH";

export type OAuthCompleteResult =
  | { ok: true; codeVerifier: string; redirectUri?: string }
  | { ok: false; reason: OAuthCompleteRejection };

function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

function hashState(state: string): string {
  return createHash("sha256").update(state, "utf8").digest("hex");
}

/** RFC 7636 S256: BASE64URL(SHA256(ASCII(code_verifier))). */
export function pkceS256Challenge(codeVerifier: string): string {
  return base64url(createHash("sha256").update(codeVerifier, "ascii").digest());
}

export interface OAuthStateServiceOptions {
  store: OAuthStateStore;
  ttlMs?: number;
  now?: () => number;
}

export class OAuthStateService {
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(private readonly options: OAuthStateServiceOptions) {
    this.ttlMs = options.ttlMs ?? DEFAULT_OAUTH_STATE_TTL_MS;
    if (!Number.isFinite(this.ttlMs) || this.ttlMs <= 0) throw new Error("ttlMs must be positive");
    this.now = options.now ?? Date.now;
  }

  async begin(input: OAuthBeginInput): Promise<OAuthBeginResult> {
    if (!input.userId || !input.provider) throw new Error("userId and provider are required");
    const state = base64url(randomBytes(32));
    const codeVerifier = base64url(randomBytes(32)); // 43 chars, RFC 7636 unreserved alphabet
    const expiresAtMs = this.now() + this.ttlMs;
    await this.options.store.put({
      stateHash: hashState(state),
      userId: input.userId,
      provider: input.provider,
      codeVerifier,
      redirectUri: input.redirectUri,
      expiresAtMs,
    });
    return { state, codeVerifier, codeChallenge: pkceS256Challenge(codeVerifier), codeChallengeMethod: "S256", expiresAtMs };
  }

  async complete(input: OAuthCompleteInput): Promise<OAuthCompleteResult> {
    if (typeof input.state !== "string" || input.state.length === 0) return { ok: false, reason: "UNKNOWN_OR_USED" };
    const record = await this.options.store.take(hashState(input.state));
    if (!record) return { ok: false, reason: "UNKNOWN_OR_USED" };
    if (this.now() >= record.expiresAtMs) return { ok: false, reason: "EXPIRED" };
    if (record.userId !== input.userId || record.provider !== input.provider) return { ok: false, reason: "BINDING_MISMATCH" };
    return { ok: true, codeVerifier: record.codeVerifier, redirectUri: record.redirectUri };
  }
}
