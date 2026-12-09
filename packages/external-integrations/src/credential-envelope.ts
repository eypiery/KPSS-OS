/**
 * @fileoverview Field-level credential envelope (W11-I, WAVE11 §4; §SEC37, §M39).
 *
 * AES-256-GCM with a 96-bit random IV per encryption and a 128-bit tag. Each envelope names the `keyId` that
 * sealed it. The envelope version, algorithm and `keyId` are bound into the GCM additional authenticated data
 * together with an optional caller context (for example `provider:user:field`), so swapping the key id, the context
 * or any byte of IV / ciphertext / tag makes decryption fail. `revoke(keyId)` makes every envelope sealed with that
 * key undecryptable and stops new encryptions under it.
 *
 * Key custody is local only: production key management and rotation are the deferred gate
 * `W11-EXT-CREDENTIAL-KMS`; no key material is generated or persisted here.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const CREDENTIAL_ENVELOPE_VERSION = 1;
export const CREDENTIAL_ENVELOPE_ALG = "A256GCM";

export interface CredentialEnvelopeV1 {
  readonly v: 1;
  readonly alg: "A256GCM";
  readonly kid: string;
  /** base64url, 12 bytes */
  readonly iv: string;
  /** base64url ciphertext */
  readonly ct: string;
  /** base64url, 16 bytes */
  readonly tag: string;
}

export type CredentialEnvelopeErrorCode =
  | "KEY_INVALID"
  | "KEY_UNKNOWN"
  | "KEY_REVOKED"
  | "ENVELOPE_MALFORMED"
  | "DECRYPT_FAILED";

export class CredentialEnvelopeError extends Error {
  constructor(
    readonly code: CredentialEnvelopeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CredentialEnvelopeError";
  }
}

export interface CredentialEnvelopeOptions {
  /** keyId → 32-byte key. */
  keys: Readonly<Record<string, Buffer>>;
  /** Key used for new encryptions. */
  activeKeyId: string;
}

const KID_RE = /^[A-Za-z0-9._-]{1,64}$/;

function aad(kid: string, context: string): Buffer {
  return Buffer.from(JSON.stringify(["kpss-credential-envelope", CREDENTIAL_ENVELOPE_VERSION, CREDENTIAL_ENVELOPE_ALG, kid, context]), "utf8");
}

function decodeB64url(value: unknown, expectedLength?: number): Buffer {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new CredentialEnvelopeError("ENVELOPE_MALFORMED", "envelope field is not base64url");
  }
  const bytes = Buffer.from(value, "base64url");
  if (expectedLength !== undefined && bytes.length !== expectedLength) {
    throw new CredentialEnvelopeError("ENVELOPE_MALFORMED", "envelope field has the wrong length");
  }
  return bytes;
}

export class CredentialEnvelope {
  private readonly keys = new Map<string, Buffer>();
  private readonly revoked = new Set<string>();
  private readonly activeKeyId: string;

  constructor(options: CredentialEnvelopeOptions) {
    for (const [kid, key] of Object.entries(options.keys)) {
      if (!KID_RE.test(kid)) throw new CredentialEnvelopeError("KEY_INVALID", `invalid key id ${JSON.stringify(kid)}`);
      if (!Buffer.isBuffer(key) || key.length !== 32) throw new CredentialEnvelopeError("KEY_INVALID", `key ${kid} must be 32 bytes`);
      this.keys.set(kid, Buffer.from(key));
    }
    if (!this.keys.has(options.activeKeyId)) throw new CredentialEnvelopeError("KEY_UNKNOWN", "active key id is not in the key set");
    this.activeKeyId = options.activeKeyId;
  }

  private keyFor(kid: string): Buffer {
    if (this.revoked.has(kid)) throw new CredentialEnvelopeError("KEY_REVOKED", `key ${kid} is revoked`);
    const key = this.keys.get(kid);
    if (!key) throw new CredentialEnvelopeError("KEY_UNKNOWN", `key ${kid} is unknown`);
    return key;
  }

  /** Marks `keyId` revoked: decrypting its envelopes and encrypting under it both fail from now on. */
  revoke(keyId: string): void {
    this.revoked.add(keyId);
  }

  isRevoked(keyId: string): boolean {
    return this.revoked.has(keyId);
  }

  encrypt(plaintext: string, context = ""): CredentialEnvelopeV1 {
    const kid = this.activeKeyId;
    const key = this.keyFor(kid);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    cipher.setAAD(aad(kid, context));
    const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { v: 1, alg: "A256GCM", kid, iv: iv.toString("base64url"), ct: ct.toString("base64url"), tag: tag.toString("base64url") };
  }

  decrypt(envelope: CredentialEnvelopeV1, context = ""): string {
    if (!envelope || envelope.v !== 1 || envelope.alg !== "A256GCM" || typeof envelope.kid !== "string") {
      throw new CredentialEnvelopeError("ENVELOPE_MALFORMED", "unsupported envelope");
    }
    const key = this.keyFor(envelope.kid);
    const iv = decodeB64url(envelope.iv, 12);
    const tag = decodeB64url(envelope.tag, 16);
    const ct = decodeB64url(envelope.ct);
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
      decipher.setAAD(aad(envelope.kid, context));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
    } catch {
      throw new CredentialEnvelopeError("DECRYPT_FAILED", "envelope authentication failed");
    }
  }
}
