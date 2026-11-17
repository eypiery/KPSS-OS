/**
 * W6-A — re-hash on load (WAVE6_EXECUTION_BRIEF §4 "W6-A", T1/T2/T5). Every artifact and manifest byte the store serves
 * is verified here first; any defect is a {@link GenerationIntegrityError} (fail closed — never a partial or empty
 * generation).
 *
 * File format (store invariant): an artifact file and `manifest.json` hold EXACTLY the RFC 8785 canonical text of their
 * JSON value (single line, no trailing newline), so `fileName = sha256(fileBytes) = sha256(JCS(content))`.
 */

import { keCanonicalJson, keCompareUtf16, keParseStrictJson } from "@kpss/contracts";
import { isSha256Hex, sha256HexOfBytes } from "./artifact-key.js";
import {
  DELIVERY_ARTIFACT_KINDS,
  DELIVERY_BACKBONE_EVENT_TYPES,
  DELIVERY_ENTRY_STATUSES,
  DELIVERY_MANIFEST_ORIGINS,
  DELIVERY_MANIFEST_VERSION,
  KE_DELIVERY_PROJECTION_VERSION,
  CATALOG_LOGICAL_KEY,
  SECURE_GAME_POOL_LOGICAL_KEY,
  visibilityForKind,
  type DeliveryArtifactKind,
  type DeliveryManifest,
  type DeliveryManifestEntry,
} from "./model.js";

export const GENERATION_INTEGRITY_CODES = [
  "GENERATION_MISSING",
  "POINTER_MISSING",
  "POINTER_INVALID",
  "MANIFEST_INVALID",
  "MANIFEST_KEY_MISMATCH",
  "ARTIFACT_MISSING",
  "ARTIFACT_HASH_MISMATCH",
  "ARTIFACT_NOT_CANONICAL",
  "ARTIFACT_HASH_CONFLICT",
  "VISIBILITY_VIOLATION",
  "GENERATION_EXISTS",
] as const;
export type GenerationIntegrityCode = (typeof GENERATION_INTEGRITY_CODES)[number];

/** Every store integrity defect. The message names files / keys only, never artifact content. */
export class GenerationIntegrityError extends Error {
  readonly code: GenerationIntegrityCode;

  constructor(code: GenerationIntegrityCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = "GenerationIntegrityError";
    this.code = code;
  }
}

/**
 * `ignoreBOM: true` KEEPS a leading U+FEFF in the decoded text (the WHATWG default strips it). A BOM is never part of a
 * canonical file, so keeping it makes the canonical-form check fail closed instead of silently accepting the file.
 */
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function decodeUtf8(bytes: Uint8Array, what: string, code: GenerationIntegrityCode): string {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw new GenerationIntegrityError(code, `${what} is not valid UTF-8`);
  }
}

/** A canonical file verified byte for byte. */
export interface VerifiedCanonical {
  /** The parsed JSON value. */
  readonly value: unknown;
  /** The decoded text; its UTF-8 encoding is exactly the verified bytes. */
  readonly text: string;
  /** sha256 hex of the RAW bytes (= the file's key). */
  readonly sha256: string;
}

/**
 * Verifies canonical JSON bytes: the RAW bytes must hash to `expectedSha256` (when given) — the hash is taken over the
 * bytes on disk, never over a decoded / normalized text, so a BOM or any other extra byte is a mismatch — and the text
 * must parse strictly (no duplicate member) and be EXACTLY its own RFC 8785 canonical form (a leading BOM fails here).
 * A `string` input is hashed as its UTF-8 encoding.
 */
export function verifyCanonicalBytes(
  input: Uint8Array | string,
  what: string,
  expectedSha256: string | null,
  mismatch: GenerationIntegrityCode = "ARTIFACT_HASH_MISMATCH",
): VerifiedCanonical {
  const bytes = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  const sha256 = sha256HexOfBytes(bytes);
  if (expectedSha256 !== null && sha256 !== expectedSha256) {
    throw new GenerationIntegrityError(mismatch, `${what} does not hash to ${expectedSha256}`);
  }
  const text = decodeUtf8(bytes, what, "ARTIFACT_NOT_CANONICAL");
  let value: unknown;
  try {
    value = keParseStrictJson(text);
  } catch {
    throw new GenerationIntegrityError("ARTIFACT_NOT_CANONICAL", `${what} is not strict JSON`);
  }
  if (keCanonicalJson(value) !== text) {
    throw new GenerationIntegrityError("ARTIFACT_NOT_CANONICAL", `${what} is not in RFC 8785 canonical form`);
  }
  return { value, text, sha256 };
}

/** {@link verifyCanonicalBytes}, returning only the parsed value. */
export function parseCanonicalBytes(
  bytes: Uint8Array | string,
  what: string,
  expectedSha256: string | null,
  mismatch: GenerationIntegrityCode = "ARTIFACT_HASH_MISMATCH",
): unknown {
  return verifyCanonicalBytes(bytes, what, expectedSha256, mismatch).value;
}

/** Verifies one artifact file's bytes against its key (= its file name). */
export function verifyArtifactBytes(artifactKey: string, bytes: Uint8Array | string, what = `artifact ${artifactKey}`): VerifiedCanonical {
  if (!isSha256Hex(artifactKey)) throw new GenerationIntegrityError("ARTIFACT_HASH_MISMATCH", `${what}: not a sha256 key`);
  return verifyCanonicalBytes(bytes, what, artifactKey);
}

// ---------------------------------------------------------------------------------------------------------------------
// Manifest structural validation (runtime mirror of content-delivery.v1 `DeliveryManifest`; Ajv is the test-side check)
// ---------------------------------------------------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?Z$/;

/**
 * An RFC 3339 UTC date-time (`Z` offset) naming a REAL calendar date — stricter than a shape regex, so a month 13 or a
 * day 45 that Ajv `format: date-time` rejects is rejected at runtime too.
 */
export function isUtcDateTime(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = DATE_TIME.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const lastOfMonth = new Date(0);
  lastOfMonth.setUTCFullYear(year, month, 0); // day 0 of the next month = the last day of `month` (years < 100 kept as is)
  const daysInMonth = lastOfMonth.getUTCDate();
  return day <= daysInMonth;
}

const DECIMAL_XID = /^(0|[1-9][0-9]{0,19})$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(where: string, why: string): never {
  throw new GenerationIntegrityError("MANIFEST_INVALID", `${where}: ${why}`);
}

function closed(value: unknown, where: string, keys: readonly string[]): Record<string, unknown> {
  if (!isObject(value)) invalid(where, "not an object");
  for (const k of Object.keys(value)) if (!keys.includes(k)) invalid(where, `unknown member '${k}'`);
  for (const k of keys) if (!(k in value)) invalid(where, `missing member '${k}'`);
  return value;
}

const nullableHash = (v: unknown) => v === null || isSha256Hex(v);

function validateEntry(value: unknown, where: string): DeliveryManifestEntry {
  const e = closed(value, where, [
    "artifactKind",
    "logicalKey",
    "visibility",
    "artifactKey",
    "sourceVersionId",
    "sourcePublishSequence",
    "sourceContentHash",
    "projectionVersion",
    "status",
    "heldReason",
  ]);
  const kind = e.artifactKind as DeliveryArtifactKind;
  if (!DELIVERY_ARTIFACT_KINDS.includes(kind)) invalid(where, "unknown artifactKind");
  if (typeof e.logicalKey !== "string" || e.logicalKey.length < 1 || e.logicalKey.length > 200) invalid(where, "bad logicalKey");
  if (e.visibility !== visibilityForKind(kind)) {
    throw new GenerationIntegrityError("VISIBILITY_VIOLATION", `${where}: a ${kind} entry must be ${visibilityForKind(kind)}`);
  }
  if (!nullableHash(e.artifactKey)) invalid(where, "bad artifactKey");
  if (!(e.sourceVersionId === null || (typeof e.sourceVersionId === "string" && UUID.test(e.sourceVersionId)))) invalid(where, "bad sourceVersionId");
  if (!(e.sourcePublishSequence === null || (Number.isSafeInteger(e.sourcePublishSequence) && (e.sourcePublishSequence as number) >= 1))) {
    invalid(where, "bad sourcePublishSequence");
  }
  if (!nullableHash(e.sourceContentHash)) invalid(where, "bad sourceContentHash");
  if (!(e.projectionVersion === null || (typeof e.projectionVersion === "string" && e.projectionVersion.length > 0))) invalid(where, "bad projectionVersion");
  if (!DELIVERY_ENTRY_STATUSES.includes(e.status as never)) invalid(where, "bad status");
  if (e.status === "READY") {
    if (e.artifactKey === null) invalid(where, "a READY entry needs an artifactKey");
    if (e.heldReason !== null) invalid(where, "a READY entry has heldReason null");
  } else if (typeof e.heldReason !== "string" || e.heldReason.length < 1 || e.heldReason.length > 500) {
    invalid(where, "a HELD entry needs a heldReason");
  }
  const baseline = kind === "catalog" || kind === "topic" || kind === "secure_game_pool";
  if (baseline) {
    if (e.sourceVersionId !== null || e.sourcePublishSequence !== null || e.sourceContentHash !== null || e.projectionVersion !== null) {
      invalid(where, `a ${kind} entry carries no source provenance`);
    }
    if (kind === "catalog" && e.logicalKey !== CATALOG_LOGICAL_KEY) invalid(where, "catalog logicalKey");
    if (kind === "secure_game_pool" && e.logicalKey !== SECURE_GAME_POOL_LOGICAL_KEY) invalid(where, "secure_game_pool logicalKey");
  } else {
    if (typeof e.sourceVersionId !== "string" || e.logicalKey !== e.sourceVersionId) invalid(where, "logicalKey must equal sourceVersionId");
    if (e.sourcePublishSequence === null || e.sourceContentHash === null) invalid(where, "source provenance required");
    if (kind === "ke_content_version" && e.projectionVersion !== KE_DELIVERY_PROJECTION_VERSION) invalid(where, "projectionVersion");
    if (kind === "learner_question" && e.projectionVersion !== null) invalid(where, "projectionVersion");
  }
  return e as unknown as DeliveryManifestEntry;
}

/** Validates a parsed manifest against the content-delivery.v1 `DeliveryManifest` rules (closed, sorted, unique). */
export function validateManifest(value: unknown, where = "manifest"): DeliveryManifest {
  const m = closed(value, where, ["manifestVersion", "generationSequence", "parentManifestKey", "createdAt", "origin", "sources", "entries"]);
  if (m.manifestVersion !== DELIVERY_MANIFEST_VERSION) invalid(where, "manifestVersion");
  if (!Number.isSafeInteger(m.generationSequence) || (m.generationSequence as number) < 0) invalid(where, "generationSequence");
  if (!nullableHash(m.parentManifestKey)) invalid(where, "parentManifestKey");
  if (!isUtcDateTime(m.createdAt)) invalid(where, "createdAt");
  if (!DELIVERY_MANIFEST_ORIGINS.includes(m.origin as never)) invalid(where, "origin");
  const s = closed(m.sources, `${where}.sources`, ["studyContentRevision", "backbone"]);
  if (!(s.studyContentRevision === null || (typeof s.studyContentRevision === "string" && s.studyContentRevision.length > 0))) {
    invalid(`${where}.sources`, "studyContentRevision");
  }
  if (s.backbone !== null) {
    if (!isObject(s.backbone)) invalid(`${where}.sources`, "backbone");
    for (const [type, cursor] of Object.entries(s.backbone)) {
      if (!DELIVERY_BACKBONE_EVENT_TYPES.includes(type as never)) invalid(`${where}.sources.backbone`, `unsubscribed type '${type}'`);
      const c = closed(cursor, `${where}.sources.backbone.${type}`, ["appendXid", "eventId"]);
      if (typeof c.appendXid !== "string" || !DECIMAL_XID.test(c.appendXid)) invalid(`${where}.sources.backbone.${type}`, "appendXid");
      if (typeof c.eventId !== "string" || !UUID.test(c.eventId)) invalid(`${where}.sources.backbone.${type}`, "eventId");
    }
  }
  if (!Array.isArray(m.entries)) invalid(where, "entries");
  const entries = m.entries.map((e, i) => validateEntry(e, `${where}.entries[${i}]`));
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1]!;
    const b = entries[i]!;
    const order = keCompareUtf16(a.artifactKind, b.artifactKind) || keCompareUtf16(a.logicalKey, b.logicalKey);
    if (order >= 0) invalid(`${where}.entries[${i}]`, "entries are not strictly sorted by (artifactKind, logicalKey)");
  }
  return m as unknown as DeliveryManifest;
}

/** Compares two entries by (artifactKind, logicalKey) as UTF-16 code units — the manifest order. */
export function compareEntries(a: Pick<DeliveryManifestEntry, "artifactKind" | "logicalKey">, b: Pick<DeliveryManifestEntry, "artifactKind" | "logicalKey">): number {
  return keCompareUtf16(a.artifactKind, b.artifactKind) || keCompareUtf16(a.logicalKey, b.logicalKey);
}
