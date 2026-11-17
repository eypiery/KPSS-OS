/**
 * @fileoverview Node RUNTIME counterpart of the W6-C content-delivery generation-store contract (WAVE6_EXECUTION_BRIEF
 * §4 "W6-C"; §2 T1 / T2 / T5 / T6 / T8; §1 C8 / C9; D-W6-13) — `contracts/schema/shared/content-delivery.v1.json`:
 *   - `DeliveryManifest` (one sealed generation: entries keyed by `(artifactKind, logicalKey)`), `DeliveryManifestEntry`
 *     and the Class-B pointer `DeliveryPointer` (`<root>/CURRENT.json`);
 *   - the artifact bodies `DeliveryCatalogArtifact`, `DeliveryTopicArtifact` (public, study-content baseline),
 *     `DeliverySecureGamePoolArtifact` (SERVER-ONLY), `KeContentVersionDeliveryArtifact` (public) and
 *     `LearnerQuestionDeliveryArtifact` (SERVER-ONLY in Wave 6, D-W6-13).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones (re-exported here). This
 * module adds the constants every slice shares and strict predicates, parity-locked to the Ajv validators and the golden
 * vectors in `src/__tests__/content-delivery-contracts.test.ts`. The predicates are STRICTER than the schema where JSON
 * Schema cannot express a rule: `logicalKey === sourceVersionId` for the two materialized kinds, and the manifest entry
 * order / uniqueness.
 *
 * Identity (T2, not computed here — this package has no `node:` import): `artifactKey = sha256hex(keCanonicalJson(body))`,
 * `manifestKey = sha256hex(keCanonicalJson(manifest))`; the content-api generation library (W6-A) computes both.
 */

import type {
  DeliveryArtifactKind,
  DeliveryBackboneCursor,
  DeliveryBackboneCursors,
  DeliveryCatalogArtifact,
  DeliveryCatalogSubject,
  DeliveryCatalogTopic,
  DeliveryContentVersion,
  DeliveryEntryStatus,
  DeliveryGamePoolAnswerShape,
  DeliveryGamePoolExplanation,
  DeliveryGamePoolExplanationKind,
  DeliveryGamePoolItem,
  DeliveryManifest,
  DeliveryManifestEntry,
  DeliveryManifestOrigin,
  DeliveryManifestSources,
  DeliveryPointer,
  DeliverySecureGamePoolArtifact,
  DeliveryTopicArtifact,
  DeliveryTopicSection,
  DeliveryVisibility,
  KeContentVersionDeliveryArtifact,
  LearnerQuestionDeliveryArtifact,
} from "./generated/index.js";
import { keCompareUtf16 } from "./knowledge-engine-canonical-json.js";
import { KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE } from "./knowledge-engine-contracts.js";
import { QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE } from "./question-bank-contracts.js";

export type {
  DeliveryArtifactKind,
  DeliveryBackboneCursor,
  DeliveryBackboneCursors,
  DeliveryCatalogArtifact,
  DeliveryCatalogSubject,
  DeliveryCatalogTopic,
  DeliveryContentVersion,
  DeliveryEntryStatus,
  DeliveryGamePoolAnswerShape,
  DeliveryGamePoolExplanation,
  DeliveryGamePoolExplanationKind,
  DeliveryGamePoolItem,
  DeliveryManifest,
  DeliveryManifestEntry,
  DeliveryManifestOrigin,
  DeliveryManifestSources,
  DeliveryPointer,
  DeliverySecureGamePoolArtifact,
  DeliveryTopicArtifact,
  DeliveryTopicSection,
  DeliveryVisibility,
  KeContentVersionDeliveryArtifact,
  LearnerQuestionDeliveryArtifact,
};

// ---------------------------------------------------------------------------------------------------------------------
// Constants (each pinned to the schema by the contract test)
// ---------------------------------------------------------------------------------------------------------------------

/** `DeliveryManifest.manifestVersion`. */
export const CONTENT_DELIVERY_MANIFEST_VERSION = "content-delivery.manifest.v1" as const;
/** `DeliveryPointer.pointerVersion`. */
export const CONTENT_DELIVERY_POINTER_VERSION = "content-delivery.pointer.v1" as const;
/** Every artifact kind of a generation, in schema order. */
export const DELIVERY_ARTIFACT_KINDS = ["catalog", "topic", "secure_game_pool", "ke_content_version", "learner_question"] as const satisfies readonly DeliveryArtifactKind[];
/** The kinds that are ALWAYS `secure` (server-only, stored under `secure/`, 404 on every public route; D-W6-13). */
export const DELIVERY_SECURE_ARTIFACT_KINDS = ["secure_game_pool", "learner_question"] as const satisfies readonly DeliveryArtifactKind[];
/** The kinds that are ALWAYS `public`. */
export const DELIVERY_PUBLIC_ARTIFACT_KINDS = ["catalog", "topic", "ke_content_version"] as const satisfies readonly DeliveryArtifactKind[];
/** The study-content baseline kinds (g0; no owner version, every `source*` field and `projectionVersion` are `null`). */
export const DELIVERY_BASELINE_ARTIFACT_KINDS = ["catalog", "topic", "secure_game_pool"] as const satisfies readonly DeliveryArtifactKind[];
/** The kinds materialized from the Spring publication stream (`logicalKey === sourceVersionId`). */
export const DELIVERY_MATERIALIZED_ARTIFACT_KINDS = ["ke_content_version", "learner_question"] as const satisfies readonly DeliveryArtifactKind[];
export const DELIVERY_VISIBILITIES = ["public", "secure"] as const satisfies readonly DeliveryVisibility[];
export const DELIVERY_MANIFEST_ORIGINS = ["STUDY_CONTENT_BASELINE", "MATERIALIZED"] as const satisfies readonly DeliveryManifestOrigin[];
export const DELIVERY_ENTRY_STATUSES = ["READY", "HELD"] as const satisfies readonly DeliveryEntryStatus[];
export const DELIVERY_GAME_POOL_ANSWER_SHAPES = ["metin", "sayi", "yil", "tarih"] as const satisfies readonly DeliveryGamePoolAnswerShape[];
export const DELIVERY_GAME_POOL_EXPLANATION_KINDS = ["kural", "hata"] as const satisfies readonly DeliveryGamePoolExplanationKind[];
/** The fixed `logicalKey` of the one `catalog` entry. */
export const DELIVERY_CATALOG_LOGICAL_KEY = "catalog" as const;
/** The fixed `logicalKey` of the one `secure_game_pool` entry. */
export const DELIVERY_SECURE_GAME_POOL_LOGICAL_KEY = "secure_game_pool" as const;
/** The `projectionVersion` of every `ke_content_version` entry (T9). */
export const DELIVERY_KE_PROJECTION_VERSION = "ke-delivery-v1" as const;
/** The exact event types the materializer subscribes to = the only keys of `sources.backbone` (C19). */
export const DELIVERY_SUBSCRIBED_EVENT_TYPES = [KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE, QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE] as const;
/** Bound on `heldReason` / `DeliveryPointer.reason` (schema `maxLength`). */
export const DELIVERY_REASON_MAX_LENGTH = 500;
/** Bound on `logicalKey` (schema `maxLength`). */
export const DELIVERY_LOGICAL_KEY_MAX_LENGTH = 200;

// ---------------------------------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------------------------------

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const LOWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ANY_UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const UTC_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?Z$/;
const DECIMAL_XID_RE = /^(0|[1-9][0-9]{0,19})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k));
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isNonNegativeInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1;
const isSha256Hex = (v: unknown): v is string => typeof v === "string" && SHA256_HEX_RE.test(v);
const isNullableSha256Hex = (v: unknown): v is string | null => v === null || isSha256Hex(v);
const isUtcTimestamp = (v: unknown): v is string => typeof v === "string" && UTC_TIMESTAMP_RE.test(v) && !Number.isNaN(Date.parse(v));

/** The visibility a kind ALWAYS has (D-W6-13): `secure` for `secure_game_pool` / `learner_question`, else `public`. */
export function deliveryVisibilityOf(kind: DeliveryArtifactKind): DeliveryVisibility {
  return (DELIVERY_SECURE_ARTIFACT_KINDS as readonly string[]).includes(kind) ? "secure" : "public";
}

/** The generation-relative folder an artifact of that visibility lives in (T1): `artifacts` or `secure`. */
export function deliveryArtifactFolderOf(visibility: DeliveryVisibility): "artifacts" | "secure" {
  return visibility === "secure" ? "secure" : "artifacts";
}

/** Manifest entry order: ascending by (`artifactKind`, `logicalKey`) as UTF-16 code units. */
export function compareDeliveryManifestEntries(
  a: Pick<DeliveryManifestEntry, "artifactKind" | "logicalKey">,
  b: Pick<DeliveryManifestEntry, "artifactKind" | "logicalKey">,
): number {
  return keCompareUtf16(a.artifactKind, b.artifactKind) || keCompareUtf16(a.logicalKey, b.logicalKey);
}

// ---------------------------------------------------------------------------------------------------------------------
// Manifest, entry, pointer
// ---------------------------------------------------------------------------------------------------------------------

export const DELIVERY_MANIFEST_ENTRY_FIELDS = [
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
] as const;

/**
 * True iff `value` is a valid CLOSED manifest entry: every schema rule (per-kind visibility, key, provenance and the
 * READY / HELD consistency) plus `logicalKey === sourceVersionId` for the two materialized kinds.
 */
export function isDeliveryManifestEntry(value: unknown): value is DeliveryManifestEntry {
  if (!isRecord(value) || !hasExactlyKeys(value, DELIVERY_MANIFEST_ENTRY_FIELDS)) return false;
  const kind = value.artifactKind;
  if (!oneOf(DELIVERY_ARTIFACT_KINDS, kind)) return false;
  if (typeof value.logicalKey !== "string" || value.logicalKey.length === 0 || value.logicalKey.length > DELIVERY_LOGICAL_KEY_MAX_LENGTH) return false;
  if (value.visibility !== deliveryVisibilityOf(kind)) return false;
  if (!isNullableSha256Hex(value.artifactKey)) return false;
  if (!oneOf(DELIVERY_ENTRY_STATUSES, value.status)) return false;
  const heldReason = value.heldReason;
  if (heldReason !== null && (typeof heldReason !== "string" || heldReason.length > DELIVERY_REASON_MAX_LENGTH)) return false;
  if (value.status === "READY") {
    if (value.artifactKey === null || heldReason !== null) return false;
  } else if (!isNonEmptyString(heldReason)) {
    return false;
  }
  if ((DELIVERY_BASELINE_ARTIFACT_KINDS as readonly string[]).includes(kind)) {
    if (value.sourceVersionId !== null || value.sourcePublishSequence !== null || value.sourceContentHash !== null || value.projectionVersion !== null) return false;
    if (kind === "catalog") return value.logicalKey === DELIVERY_CATALOG_LOGICAL_KEY;
    if (kind === "secure_game_pool") return value.logicalKey === DELIVERY_SECURE_GAME_POOL_LOGICAL_KEY;
    return true;
  }
  if (typeof value.sourceVersionId !== "string" || !LOWER_UUID_RE.test(value.sourceVersionId) || value.logicalKey !== value.sourceVersionId) return false;
  if (!isPositiveInt(value.sourcePublishSequence) || !isSha256Hex(value.sourceContentHash)) return false;
  return kind === "ke_content_version" ? value.projectionVersion === DELIVERY_KE_PROJECTION_VERSION : value.projectionVersion === null;
}

function isBackboneCursors(value: unknown): value is DeliveryBackboneCursors {
  if (!isRecord(value)) return false;
  for (const [eventType, cursor] of Object.entries(value)) {
    if (!(DELIVERY_SUBSCRIBED_EVENT_TYPES as readonly string[]).includes(eventType)) return false;
    if (!isRecord(cursor) || !hasExactlyKeys(cursor, ["appendXid", "eventId"])) return false;
    if (typeof cursor.appendXid !== "string" || !DECIMAL_XID_RE.test(cursor.appendXid)) return false;
    if (typeof cursor.eventId !== "string" || !ANY_UUID_RE.test(cursor.eventId)) return false;
  }
  return true;
}

export const DELIVERY_MANIFEST_FIELDS = ["manifestVersion", "generationSequence", "parentManifestKey", "createdAt", "origin", "sources", "entries"] as const;

/**
 * True iff `value` is a valid CLOSED sealed manifest: every entry valid, entries strictly ascending by
 * (`artifactKind`, `logicalKey`) (so at most one entry per key), g0 rules (`generationSequence` 0 ⇔ no parent).
 */
export function isDeliveryManifest(value: unknown): value is DeliveryManifest {
  if (!isRecord(value) || !hasExactlyKeys(value, DELIVERY_MANIFEST_FIELDS)) return false;
  if (value.manifestVersion !== CONTENT_DELIVERY_MANIFEST_VERSION || !isNonNegativeInt(value.generationSequence)) return false;
  if (!isNullableSha256Hex(value.parentManifestKey) || !isUtcTimestamp(value.createdAt) || !oneOf(DELIVERY_MANIFEST_ORIGINS, value.origin)) return false;
  const sources = value.sources;
  if (!isRecord(sources) || !hasExactlyKeys(sources, ["studyContentRevision", "backbone"])) return false;
  if (sources.studyContentRevision !== null && !isNonEmptyString(sources.studyContentRevision)) return false;
  if (sources.backbone !== null && !isBackboneCursors(sources.backbone)) return false;
  if (!Array.isArray(value.entries) || !value.entries.every(isDeliveryManifestEntry)) return false;
  const entries = value.entries as DeliveryManifestEntry[];
  for (let i = 1; i < entries.length; i++) if (compareDeliveryManifestEntries(entries[i - 1]!, entries[i]!) >= 0) return false;
  return true;
}

export const DELIVERY_POINTER_FIELDS = ["pointerVersion", "generationSequence", "manifestKey", "previousManifestKey", "pinned", "switchedAt", "reason"] as const;

/** True iff `value` is a valid CLOSED pointer (`CURRENT.json`). */
export function isDeliveryPointer(value: unknown): value is DeliveryPointer {
  if (!isRecord(value) || !hasExactlyKeys(value, DELIVERY_POINTER_FIELDS)) return false;
  if (value.pointerVersion !== CONTENT_DELIVERY_POINTER_VERSION || !isNonNegativeInt(value.generationSequence)) return false;
  if (!isSha256Hex(value.manifestKey) || !isNullableSha256Hex(value.previousManifestKey) || typeof value.pinned !== "boolean") return false;
  if (!isUtcTimestamp(value.switchedAt)) return false;
  return isNonEmptyString(value.reason) && value.reason.length <= DELIVERY_REASON_MAX_LENGTH;
}

// ---------------------------------------------------------------------------------------------------------------------
// Baseline artifact bodies
// ---------------------------------------------------------------------------------------------------------------------

function isContentVersion(value: unknown): value is DeliveryContentVersion {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, ["version", "revision", "totalQuestions", "totalTopics"]) &&
    isNonEmptyString(value.version) &&
    isNonEmptyString(value.revision) &&
    isNonNegativeInt(value.totalQuestions) &&
    isNonNegativeInt(value.totalTopics)
  );
}

function isCatalogTopic(value: unknown): value is DeliveryCatalogTopic {
  return isRecord(value) && hasExactlyKeys(value, ["slug", "title", "itemCount"]) && isNonEmptyString(value.slug) && isNonEmptyString(value.title) && isNonNegativeInt(value.itemCount);
}

function isCatalogSubject(value: unknown): value is DeliveryCatalogSubject {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, ["slug", "label", "itemCount", "topics"]) &&
    isNonEmptyString(value.slug) &&
    isNonEmptyString(value.label) &&
    isNonNegativeInt(value.itemCount) &&
    Array.isArray(value.topics) &&
    value.topics.every(isCatalogTopic)
  );
}

/** True iff `value` is a valid CLOSED public catalog artifact. */
export function isDeliveryCatalogArtifact(value: unknown): value is DeliveryCatalogArtifact {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, ["contentVersion", "totalItems", "totalTopics", "subjects"]) &&
    isContentVersion(value.contentVersion) &&
    isNonNegativeInt(value.totalItems) &&
    isNonNegativeInt(value.totalTopics) &&
    Array.isArray(value.subjects) &&
    value.subjects.every(isCatalogSubject)
  );
}

function isTopicSection(value: unknown): value is DeliveryTopicSection {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, ["step", "title", "rule"]) &&
    typeof value.step === "number" &&
    Number.isInteger(value.step) &&
    typeof value.title === "string" &&
    typeof value.rule === "string"
  );
}

/** True iff `value` is a valid CLOSED public topic artifact (sections are exactly `{step, title, rule}`). */
export function isDeliveryTopicArtifact(value: unknown): value is DeliveryTopicArtifact {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, ["slug", "title", "subjectSlug", "subjectLabel", "itemCount", "sections"]) &&
    isNonEmptyString(value.slug) &&
    isNonEmptyString(value.title) &&
    isNonEmptyString(value.subjectSlug) &&
    isNonEmptyString(value.subjectLabel) &&
    isNonNegativeInt(value.itemCount) &&
    Array.isArray(value.sections) &&
    value.sections.every(isTopicSection)
  );
}

const POOL_ITEM_FIELDS = ["id", "subjectSlug", "subjectLabel", "topicSlug", "topicTitle", "sectionTitle", "prompt", "correct", "distractors", "shape", "explanation"] as const;

function isPoolItem(value: unknown): value is DeliveryGamePoolItem {
  if (!isRecord(value) || !hasExactlyKeys(value, POOL_ITEM_FIELDS)) return false;
  for (const f of ["id", "subjectSlug", "subjectLabel", "topicSlug", "topicTitle", "prompt", "correct"] as const) if (!isNonEmptyString(value[f])) return false;
  if (typeof value.sectionTitle !== "string") return false;
  if (!Array.isArray(value.distractors) || !value.distractors.every((d) => typeof d === "string")) return false;
  if (!oneOf(DELIVERY_GAME_POOL_ANSWER_SHAPES, value.shape)) return false;
  const e = value.explanation;
  return isRecord(e) && hasExactlyKeys(e, ["kind", "text"]) && oneOf(DELIVERY_GAME_POOL_EXPLANATION_KINDS, e.kind) && typeof e.text === "string";
}

/** True iff `value` is a valid CLOSED server-only game pool artifact (EXEMPT from the learner key ban). */
export function isDeliverySecureGamePoolArtifact(value: unknown): value is DeliverySecureGamePoolArtifact {
  return isRecord(value) && hasExactlyKeys(value, ["items"]) && Array.isArray(value.items) && value.items.every(isPoolItem);
}
