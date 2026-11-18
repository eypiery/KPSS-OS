/**
 * @fileoverview Canonical runtime surface of the W7-C shared Learning value types
 * (`contracts/schema/shared/learning-legacy-values.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T19, T22, C29, C31, C32,
 * D-W7-20, D-W7-26, D-W7-27).
 *
 * Two jobs, one module:
 *  1. The DIGESTS of T19 — `TextDigest = {sha256, length}` (lowercase hex SHA-256 of the UTF-8 bytes, UTF-8 byte count)
 *     and `TagsDigest = {sha256, count}` (SHA-256 of the canonical JSON array, PostgreSQL `cardinality`). Free text and
 *     `mastery_components` cross the Progress outbox ONLY in this form, so no fact can exceed the 8 192-byte
 *     `domain_outbox` CHECK and roll back a legacy write. The SHA-256 here is a dependency-free implementation (this
 *     package is browser-safe: no `node:crypto` in non-test source); `learning-text-digest.test.ts` proves it equal to
 *     Node `crypto` on the brief's vectors.
 *  2. The LOSSLESS legacy value domains of T22 — open 0-24 code-point codes (`LegacyCode24`), 0-128 code-point keys
 *     (`LegacyKey128`), the full SMALLINT range (`LegacySmallint`), fixed-width DATE / microsecond TIMESTAMPTZ text or the
 *     token `UNREPRESENTABLE` (`LegacyDate` / `LegacyTimestamp`). Every value a legacy column can hold is valid; nothing
 *     is clamped, closed or placeholdered.
 *
 * The neutral JSON Schema is the source of truth; the predicates below are parity-locked to the RESOLVED schema in
 * `src/__tests__/learning-text-digest.test.ts` and at compile time in `neutral-parity.ts`.
 *
 * Also shared by the five fact modules: the stream identity (`learner_learning_facts`), the producer and the strict
 * envelope check common to all five facts.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";

// ---------------------------------------------------------------------------------------------------------------------
// Stream identity (T4) and envelope constants shared by the five facts
// ---------------------------------------------------------------------------------------------------------------------

/** The ONE Wave 7 per-learner stream (`aggregateType`); `aggregateId` = the learner's user id. */
export const LEARNER_LEARNING_FACTS_AGGREGATE_TYPE = "learner_learning_facts" as const;
/** The producer identity progress-api stamps on every Learning fact. */
export const LEARNING_FACT_PRODUCER = "kpss-progress-api" as const;
/** The v1 contract MAJOR of every Learning fact (`x-contract.version` / `envelopeMajor`). */
export const LEARNING_FACT_V1_CONTRACT_MAJOR = 1 as const;
/** The envelope version a v1 producer stamps on every Learning fact. */
export const LEARNING_FACT_V1_EVENT_VERSION = "1.0.0" as const;
/** Headroom bound of a Learning fact under the 8 192-byte `domain_outbox` CHECK (max-size goldens, Risk 18). */
export const LEARNING_FACT_MAX_SERIALIZED_BYTES = 6144 as const;

// ---------------------------------------------------------------------------------------------------------------------
// T22 legacy value domains
// ---------------------------------------------------------------------------------------------------------------------

/** The token of a legacy DATE / TIMESTAMPTZ value with no ISO-8601 form (BC, a year above 9999, +/-infinity). */
export const LEARNING_UNREPRESENTABLE = "UNREPRESENTABLE" as const;
/** `LegacyCode24`: an enum-like VARCHAR(24) column, raw, 0-24 code points. */
export const LEARNING_LEGACY_CODE_MAX_LENGTH = 24 as const;
/** `LegacyKey128`: a VARCHAR(128) key column, raw, 0-128 code points (also the `mistake_reason` bound). */
export const LEARNING_LEGACY_KEY_MAX_LENGTH = 128 as const;
/** `LegacySmallint`: the full SMALLINT range. */
export const LEARNING_LEGACY_SMALLINT_MIN = -32768 as const;
export const LEARNING_LEGACY_SMALLINT_MAX = 32767 as const;
/** `LegacyDate`: fixed-width `YYYY-MM-DD` or the token. */
export const LEARNING_LEGACY_DATE_PATTERN = /^(?:\d{4}-\d{2}-\d{2}|UNREPRESENTABLE)$/;
/** `LegacyTimestamp`: fixed-width UTC ISO-8601 with MICROSECONDS, or the token. */
export const LEARNING_LEGACY_TIMESTAMP_PATTERN = /^(?:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z|UNREPRESENTABLE)$/;
/** A digest's `sha256`: 64 lowercase hex characters. */
export const LEARNING_SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

/** `^\d{4}-\d{2}-\d{2}$` or `UNREPRESENTABLE`. */
export type LearningLegacyDate = string;
/** `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$` or `UNREPRESENTABLE`. */
export type LearningLegacyTimestamp = string;

/** The digest of one legacy free-text value (T19). */
export interface TextDigest {
  /** Lowercase hex SHA-256 of the UTF-8 bytes. */
  sha256: string;
  /** UTF-8 byte count. */
  length: number;
}

/** The digest of `wrong_answers.tags` (T19). */
export interface TagsDigest {
  /** Lowercase hex SHA-256 of the UTF-8 bytes of the canonical (JCS) JSON array. */
  sha256: string;
  /** PostgreSQL `cardinality(tags)`: leaf elements, NULL elements included. */
  count: number;
}

/** One element of a raw `wrong_answers.tags` value as `to_jsonb(tags)` renders it (schema `LegacyTagsElement`). */
export type LearningLegacyTagsElement = string | null | LearningLegacyTagsElement[];

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCER_RE = /^[a-z][a-z0-9-]{0,63}$/;
const V1_VERSION_RE = /^1\.\d+\.\d+$/;
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

/** Unicode code points (the JSON Schema `maxLength` unit). */
export function learningCodePointLength(value: string): number {
  return Array.from(value).length;
}

export function isLearningRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** True iff `v` has EXACTLY the given keys (a closed object). */
export function hasLearningExactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(v);
  return own.length === keys.length && own.every((k) => keys.includes(k));
}

export function isLearningUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export function isLearningUuidOrNull(v: unknown): v is string | null {
  return v === null || isLearningUuid(v);
}

function isBoundedString(v: unknown, max: number): v is string {
  return typeof v === "string" && learningCodePointLength(v) <= max;
}

/** `LegacyCode24`: any string of 0-24 code points (empty and unknown values included). */
export function isLearningLegacyCode24(v: unknown): v is string {
  return isBoundedString(v, LEARNING_LEGACY_CODE_MAX_LENGTH);
}

/** `LegacyKey128`: any string of 0-128 code points. */
export function isLearningLegacyKey128(v: unknown): v is string {
  return isBoundedString(v, LEARNING_LEGACY_KEY_MAX_LENGTH);
}

export function isLearningLegacyKey128OrNull(v: unknown): v is string | null {
  return v === null || isLearningLegacyKey128(v);
}

/** `LegacySmallint`: an integer in -32768..32767. */
export function isLearningLegacySmallint(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= LEARNING_LEGACY_SMALLINT_MIN && v <= LEARNING_LEGACY_SMALLINT_MAX;
}

export function isLearningLegacySmallintOrNull(v: unknown): v is number | null {
  return v === null || isLearningLegacySmallint(v);
}

/** `LegacyDate`. */
export function isLearningLegacyDate(v: unknown): v is LearningLegacyDate {
  return typeof v === "string" && LEARNING_LEGACY_DATE_PATTERN.test(v);
}

/** `LegacyTimestamp` (microseconds required). */
export function isLearningLegacyTimestamp(v: unknown): v is LearningLegacyTimestamp {
  return typeof v === "string" && LEARNING_LEGACY_TIMESTAMP_PATTERN.test(v);
}

export function isLearningLegacyTimestampOrNull(v: unknown): v is LearningLegacyTimestamp | null {
  return v === null || isLearningLegacyTimestamp(v);
}

function isNonNegativeInteger(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/** A CLOSED `TextDigest`. */
export function isTextDigest(v: unknown): v is TextDigest {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, ["sha256", "length"]) &&
    typeof v.sha256 === "string" &&
    LEARNING_SHA256_HEX_PATTERN.test(v.sha256) &&
    isNonNegativeInteger(v.length)
  );
}

/** `TextDigestOrNull`. */
export function isTextDigestOrNull(v: unknown): v is TextDigest | null {
  return v === null || isTextDigest(v);
}

/** A CLOSED `TagsDigest`. */
export function isTagsDigest(v: unknown): v is TagsDigest {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, ["sha256", "count"]) &&
    typeof v.sha256 === "string" &&
    LEARNING_SHA256_HEX_PATTERN.test(v.sha256) &&
    isNonNegativeInteger(v.count)
  );
}

/** `LegacyTagsElement`: a string, `null`, or an array of elements (any nesting, as the schema states). */
export function isLearningLegacyTagsElement(v: unknown): v is LearningLegacyTagsElement {
  if (v === null || typeof v === "string") return true;
  return Array.isArray(v) && v.every(isLearningLegacyTagsElement);
}

/** A raw `wrong_answers.tags` value (baseline response): an array of `LegacyTagsElement`. */
export function isLearningLegacyTags(v: unknown): v is LearningLegacyTagsElement[] {
  return Array.isArray(v) && v.every(isLearningLegacyTagsElement);
}

// ---------------------------------------------------------------------------------------------------------------------
// UTF-8 + SHA-256 (FIPS 180-4), dependency-free
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The UTF-8 bytes of `text`, exactly as Node `Buffer.from(text, "utf8")` / `TextEncoder` produce them (a lone surrogate
 * becomes U+FFFD, which PostgreSQL text can never hold anyway).
 */
export function learningUtf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      } else {
        cp = 0xfffd;
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      cp = 0xfffd;
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return Uint8Array.from(out);
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Lowercase hex SHA-256 of `bytes`. */
export function learningSha256Hex(bytes: Uint8Array): string {
  const bitLength = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  // 64-bit big-endian bit length (a string is far below 2^53 bits)
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(padded.length - 4, bitLength >>> 0);

  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(offset + t * 4);
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15]!;
      const y = w[t - 2]!;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) >>> 0;
    }
    let a = h[0]!;
    let b = h[1]!;
    let c = h[2]!;
    let d = h[3]!;
    let e = h[4]!;
    let f = h[5]!;
    let g = h[6]!;
    let hh = h[7]!;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[t]! + w[t]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }
  let hex = "";
  for (const word of h) hex += word.toString(16).padStart(8, "0");
  return hex;
}

/** The `TextDigest` of `text` (T19): SHA-256 + byte count of its UTF-8 bytes. */
export function computeTextDigest(text: string): TextDigest {
  const bytes = learningUtf8Bytes(text);
  return { sha256: learningSha256Hex(bytes), length: bytes.length };
}

/** The `TextDigestOrNull` of a nullable column: `null` iff SQL NULL (the empty string has a real digest). */
export function computeTextDigestOrNull(text: string | null): TextDigest | null {
  return text === null ? null : computeTextDigest(text);
}

/** PostgreSQL `cardinality` of a tags value: leaf elements, NULL elements included. */
export function learningTagsCardinality(tags: readonly LearningLegacyTagsElement[]): number {
  let n = 0;
  for (const e of tags) n += Array.isArray(e) ? learningTagsCardinality(e) : 1;
  return n;
}

/**
 * The `TagsDigest` of a tags value (T19): SHA-256 of the UTF-8 bytes of its RFC 8785 (JCS) serialization — for an
 * array of strings, nulls and arrays that is exactly ECMAScript `JSON.stringify` (no whitespace, order and nesting
 * kept) — and its PostgreSQL `cardinality`.
 */
export function computeTagsDigest(tags: readonly LearningLegacyTagsElement[]): TagsDigest {
  if (!isLearningLegacyTags(tags)) throw new TypeError("computeTagsDigest: not a tags value (an array of strings, nulls and arrays)");
  return { sha256: learningSha256Hex(learningUtf8Bytes(JSON.stringify(tags))), count: learningTagsCardinality(tags) };
}

// ---------------------------------------------------------------------------------------------------------------------
// The strict envelope shared by the five facts (schema `<Type>Event`, minus the payload)
// ---------------------------------------------------------------------------------------------------------------------

function isIsoDateTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE_TIME_RE.exec(v);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= dim && hour <= 23 && minute <= 59 && second <= 60;
}

/** A concrete Learning fact envelope (strict enriched, v1-narrowed) carrying payload `P`. */
export type LearningFactEvent<TType extends string, P> = EnrichedEventEnvelope<P> & {
  type: TType;
  payload: P;
  aggregateType: typeof LEARNER_LEARNING_FACTS_AGGREGATE_TYPE;
  aggregateId: string;
  aggregateVersion: number;
};

/**
 * STRICT check of the envelope part of a Learning fact: a valid M9.2 enriched envelope with a UUID `eventId`, the
 * exact `type`, version MAJOR 1 (<= 16 chars), an ISO `occurredAt`, LineageId `traceId`, bounded `producer`, aggregate
 * type `learner_learning_facts`, a UUID `aggregateId` and an integer `aggregateVersion` >= 1. The payload is checked by
 * the caller's payload predicate.
 */
export function isLearningFactEnvelope(event: unknown, type: string): event is LearningFactEvent<string, unknown> {
  if (!isEnrichedEventEnvelope(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (!isLearningUuid(e.eventId)) return false;
  if (e.type !== type) return false;
  if (typeof e.version !== "string" || e.version.length > 16 || !V1_VERSION_RE.test(e.version)) return false;
  if (!isIsoDateTime(e.occurredAt)) return false;
  if (typeof e.traceId !== "string" || !LINEAGE_RE.test(e.traceId)) return false;
  if (typeof e.producer !== "string" || !PRODUCER_RE.test(e.producer)) return false;
  if (e.aggregateType !== LEARNER_LEARNING_FACTS_AGGREGATE_TYPE) return false;
  if (!isLearningUuid(e.aggregateId)) return false;
  return typeof e.aggregateVersion === "number" && Number.isInteger(e.aggregateVersion) && e.aggregateVersion >= 1;
}

/** The producer-side cross-field rule of every Learning fact: the stream key is the payload's learner. */
export function hasLearningFactAggregateIdentity(event: { aggregateId: string; payload: { userId: string } }): boolean {
  return event.aggregateId === event.payload.userId;
}
