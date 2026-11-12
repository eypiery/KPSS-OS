/**
 * @fileoverview Node RUNTIME constants + predicates of the W5-C Knowledge Engine contracts (WAVE5_EXECUTION_BRIEF §4
 * "W5-C"; WAVE5_KE_QB_PLAN §2.2 / §2.3):
 *   - `contracts/schema/shared/knowledge-engine.v1.json` — KE vocabulary + the four published artifact bodies;
 *   - `contracts/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json` — the Core legacy mutation fact;
 *   - `contracts/schema/events/knowledge-engine-content-version-published.v1.json` — the Spring ContentVersion event;
 *   - `contracts/schema/queries/knowledge-engine.get-authoring-snapshot.v1.json` — the authoring snapshot page format;
 *   - `contracts/schema/queries/knowledge-engine.get-concept-usability.v1.json` — the concept usability query.
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones (re-exported here).
 * This module adds the strict runtime counterpart, parity-locked to the Ajv validators and the golden fixtures in
 * `src/__tests__/knowledge-engine-contracts.test.ts` and typed against the generated contract in `neutral-parity.ts`.
 *
 * Documented differences from the Ajv validators — the predicates are STRICTER, checking the producer guarantees JSON
 * Schema cannot express: id sets strictly ascending (lowercase UUID text), aliases strictly ascending (UTF-16), fact refs
 * strictly ascending by `factNodeId`, `quizAssessmentBlockIds` present iff the block type is `quiz`, every body and
 * fact RFC 8785-canonicalizable, effects ordered and unique with keys that are the canonical identity of the table's
 * key columns, `publication` / `validationResults` only on the ops that can produce them, `aggregateId` /
 * `aggregateVersion` equal to the payload identity, and the origin ↔ publish-time-source ↔ sequence rules. Where the
 * schema is open (tolerant reader: the envelope, the fact payload, the query objects) unknown additional fields are
 * tolerated; the CLOSED objects (the four bodies, their composition rows, the ContentVersion payload) reject them.
 */

import type {
  KeArtifactKind,
  KeAuthoringOp,
  KeAuthoringSnapshotFailureCode,
  KeAuthoringTable,
  KeBlockPlane,
  KeConceptLifecycleOp,
  KeConceptUsability,
  KeConceptUsabilityFailureCode,
  KeConceptUsabilityVerdict,
  KeContentVersionOrigin,
  KeContentVersionPublishedEvent,
  KeContentVersionPublishedPayload,
  KeGetAuthoringSnapshotRequest,
  KeGetAuthoringSnapshotResponse,
  KeGetConceptUsabilityRequest,
  KeGetConceptUsabilityResponse,
  KeLegacyFactFailureCode,
  KeLegacyMutationActor,
  KeLegacyMutationEffect,
  KeLegacyMutationPayload,
  KeLegacyMutationPublication,
  KeLegacyMutationRecordedEvent,
  KeLegacyValidationResult,
  KePublishedArtifactBody,
  KePublishedAtSource,
  KePublishedBlockBody,
  KePublishedBlockFactRef,
  KePublishedConceptBody,
  KePublishedFactNodeBody,
  KePublishedPageBlock,
  KePublishedPageBody,
  KeResolutionMode,
  KeReviewOutcome,
  KeRfcStage,
  KeRole,
  KeStatus,
  KeSubject,
  KeValidationResultKind,
  KeVolatilityTier,
} from "./generated/index.js";
import { isEnrichedEventEnvelope } from "./events.js";
import { isKeCanonicalizable, keCanonicalJson, keCompareUtf16, keParseStrictJson } from "./knowledge-engine-canonical-json.js";

export type {
  KeArtifactKind,
  KeAuthoringOp,
  KeAuthoringSnapshotFailureCode,
  KeAuthoringTable,
  KeBlockPlane,
  KeConceptLifecycleOp,
  KeConceptUsability,
  KeConceptUsabilityFailureCode,
  KeConceptUsabilityVerdict,
  KeContentVersionOrigin,
  KeContentVersionPublishedEvent,
  KeContentVersionPublishedPayload,
  KeGetAuthoringSnapshotRequest,
  KeGetAuthoringSnapshotResponse,
  KeGetConceptUsabilityRequest,
  KeGetConceptUsabilityResponse,
  KeLegacyFactFailureCode,
  KeLegacyMutationActor,
  KeLegacyMutationEffect,
  KeLegacyMutationPayload,
  KeLegacyMutationPublication,
  KeLegacyMutationRecordedEvent,
  KeLegacyValidationResult,
  KePublishedArtifactBody,
  KePublishedAtSource,
  KePublishedBlockBody,
  KePublishedBlockFactRef,
  KePublishedConceptBody,
  KePublishedFactNodeBody,
  KePublishedPageBlock,
  KePublishedPageBody,
  KeResolutionMode,
  KeReviewOutcome,
  KeRfcStage,
  KeRole,
  KeStatus,
  KeSubject,
  KeValidationResultKind,
  KeVolatilityTier,
};

/** Exactly one of the four closed published bodies (the authoritative `oneOf` of `KePublishedArtifactBody`). */
export type KePublishedBody = KePublishedConceptBody | KePublishedFactNodeBody | KePublishedBlockBody | KePublishedPageBody;

// ---------------------------------------------------------------------------------------------------------------------
// Vocabulary (each equal to the schema enum AND the Core single source, pinned by the contract test)
// ---------------------------------------------------------------------------------------------------------------------

export const KE_STATUSES = ["draft", "review", "approved", "published", "deprecated", "archived"] as const satisfies readonly KeStatus[];
export const KE_SUBJECTS = ["matematik", "tarih", "cografya", "vatandaslik", "turkce"] as const satisfies readonly KeSubject[];
export const KE_VOLATILITY_TIERS = ["stable", "slow", "fast"] as const satisfies readonly KeVolatilityTier[];
export const KE_RESOLUTION_MODES = ["pinned", "tracking"] as const satisfies readonly KeResolutionMode[];
export const KE_BLOCK_PLANES = ["knowledge", "meta_content"] as const satisfies readonly KeBlockPlane[];
export const KE_REVIEW_OUTCOMES = ["approve", "rework", "reject"] as const satisfies readonly KeReviewOutcome[];
export const KE_VALIDATION_RESULT_KINDS = ["pass", "warn", "fail", "not_evaluated"] as const satisfies readonly KeValidationResultKind[];
export const KE_CONCEPT_LIFECYCLE_OPS = ["rename", "alias", "merge", "split", "deprecate", "redirect"] as const satisfies readonly KeConceptLifecycleOp[];
export const KE_RFC_STAGES = ["draft", "review", "consistency_check", "decision", "adr", "apply_fan_out", "release"] as const satisfies readonly KeRfcStage[];
export const KE_ROLES = [
  "author",
  "ai_agent",
  "reviewer",
  "unit_owner",
  "domain_owner",
  "knowledge_architect",
  "document_owner",
  "release_manager",
  "auditor",
  "governance_board",
] as const satisfies readonly KeRole[];
export const KE_ARTIFACT_KINDS = ["concept", "fact_node", "block", "page"] as const satisfies readonly KeArtifactKind[];
export const KE_CONTENT_VERSION_ORIGINS = ["MIGRATION_BASELINE", "LEGACY_SHADOW"] as const satisfies readonly KeContentVersionOrigin[];
export const KE_PUBLISHED_AT_SOURCES = ["LEGACY_FACT", "MIGRATION_TIME"] as const satisfies readonly KePublishedAtSource[];

/** The closed 28 Core KE write paths (brief §1 C6). */
export const KE_AUTHORING_OPS = [
  "concept.create",
  "concept.add_alias",
  "concept.rename",
  "concept.merge",
  "concept.split",
  "concept.deprecate",
  "concept.redirect",
  "fact_node.create",
  "fact_node.create_version",
  "fact_node.approve_version",
  "fact_node.promote_version",
  "block.create",
  "block.create_version",
  "block.promote_update_version",
  "lifecycle.transition",
  "page.compose",
  "page.append_block",
  "edge.propose",
  "review.submit_outcome",
  "review.assert_exit",
  "validation.run",
  "governance.propose_rfc",
  "governance.advance_rfc_stage",
  "governance.record_adr",
  "governance.grant_exception",
  "governance.grant_override",
  "governance.transfer_ownership",
  "governance.record_audit_log",
] as const satisfies readonly KeAuthoringOp[];

/** The only ops that can carry `publication` (a publish happens inside them). */
export const KE_PUBLISHING_OPS = ["lifecycle.transition", "fact_node.promote_version", "block.promote_update_version"] as const satisfies readonly KeAuthoringOp[];

/** The only ops that can carry `validationResults` (they write `validation_result` rows, brief §1 C6). */
export const KE_VALIDATION_WRITING_OPS = ["validation.run", "review.assert_exit"] as const satisfies readonly KeAuthoringOp[];

/**
 * Every authoring table in SNAPSHOT (FK) order with the key columns that identify one of its rows — the primary key,
 * or the unique key where Core declares no primary key (`concept_alias`, `fact_node_version`, `block_version`). These
 * key columns build `effects[].key` and order the rows of a snapshot page.
 */
export const KE_AUTHORING_TABLE_KEY_COLUMNS = {
  concept: ["id"],
  concept_alias: ["concept_id", "alias"],
  concept_redirect: ["from_concept_id"],
  concept_lifecycle_event: ["id"],
  learning_objective: ["id"],
  fact_node: ["id"],
  fact_node_version: ["fact_node_id", "version"],
  block: ["id"],
  block_version: ["block_id", "version"],
  block_learning_objective: ["block_id", "learning_objective_id"],
  block_concept: ["block_id", "concept_id"],
  block_fact_ref: ["block_id", "fact_node_id"],
  page: ["id"],
  page_learning_objective: ["page_id", "learning_objective_id"],
  page_block: ["page_id", "position"],
  quiz_assessment: ["quiz_block_id", "assessment_block_id"],
  edge: ["id"],
  derived_source: ["derived_block_id", "source_block_id"],
  glossary_entry: ["id"],
  review_record: ["id"],
  validation_rule: ["val_id"],
  validation_result: ["id"],
  rfc: ["id"],
  adr: ["id"],
  exception_record: ["id"],
  override_record: ["id"],
  audit_log: ["id"],
  governance_event: ["id"],
  stale_dependency_queue: ["id"],
  duplicate_check: ["id"],
  content_health_metric: ["id"],
  profile_role_assignment: ["user_id"],
} as const satisfies Record<KeAuthoringTable, readonly string[]>;

export const KE_AUTHORING_TABLES = Object.keys(KE_AUTHORING_TABLE_KEY_COLUMNS) as KeAuthoringTable[];

export const KE_LEGACY_FACT_FAILURE_CODES = [
  "ENVELOPE_OVERSIZE",
  "NON_CANONICAL_JSON",
  "INVALID_ENVELOPE",
  "INVALID_PAYLOAD",
  "SEQUENCE_GAP",
  "SEQUENCE_CONFLICT",
] as const satisfies readonly KeLegacyFactFailureCode[];
export const KE_AUTHORING_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const satisfies readonly KeAuthoringSnapshotFailureCode[];
export const KE_CONCEPT_USABILITY_VERDICTS = ["USABLE", "NOT_USABLE", "UNKNOWN"] as const satisfies readonly KeConceptUsabilityVerdict[];
export const KE_CONCEPT_USABILITY_FAILURE_CODES = ["SHADOW_NOT_READY"] as const satisfies readonly KeConceptUsabilityFailureCode[];

// --- legacy mutation fact -------------------------------------------------------------------------------------------
export const KE_LEGACY_MUTATION_EVENT_TYPE = "knowledge_engine.legacy.mutation_recorded" as const;
export const KE_LEGACY_MUTATION_V1_EVENT_VERSION = "1.0.0" as const;
export const KE_LEGACY_MUTATION_PRODUCER = "kpss-core" as const;
export const KE_LEGACY_MUTATION_AGGREGATE_TYPE = "knowledge_engine_authoring" as const;
export const KE_LEGACY_MUTATION_AGGREGATE_ID = "global" as const;
/** Producer-side limit: UTF-8 bytes of `JSON.stringify(envelope)`; above it the op fails closed with `ENVELOPE_OVERSIZE`. */
export const KE_LEGACY_FACT_MAX_ENVELOPE_BYTES = 262_144 as const;

// --- ContentVersion event -------------------------------------------------------------------------------------------
export const KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE = "knowledge_engine.content_version.published" as const;
export const KE_CONTENT_VERSION_PUBLISHED_V1_EVENT_VERSION = "1.0.0" as const;
export const KE_CONTENT_VERSION_PUBLISHED_PRODUCER = "platform-knowledge-engine" as const;
export const KE_CONTENT_VERSION_PUBLISHED_AGGREGATE_TYPE = "knowledge_engine_artifact" as const;
/** The Spring `platform_outbox` CHECK bound (`pg_column_size(envelope) <= 16384`) the identity-only event stays under. */
export const KE_CONTENT_VERSION_PUBLISHED_OUTBOX_LIMIT_BYTES = 16_384 as const;
/** The deterministic ContentVersion id name prefix (RFC 4122 name-based UUID, see src/lib/knowledge-engine/content-hash.ts). */
export const KE_CONTENT_VERSION_ID_NAMESPACE = "kpss-os:knowledge-engine:v1:content-version" as const;

// --- queries --------------------------------------------------------------------------------------------------------
export const KE_AUTHORING_SNAPSHOT_MAX_LIMIT = 1000 as const;
export const KE_AUTHORING_SNAPSHOT_CURSOR_MAX_LENGTH = 512 as const;
export const KE_CONCEPT_USABILITY_MAX_IDS = 500 as const;

// ---------------------------------------------------------------------------------------------------------------------
// scalars + helpers
// ---------------------------------------------------------------------------------------------------------------------

const LOWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;
const UTC_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;

export function isKeLowerUuid(value: unknown): value is string {
  return typeof value === "string" && LOWER_UUID_RE.test(value);
}

export function isKeSha256Hex(value: unknown): value is string {
  return typeof value === "string" && SHA256_RE.test(value);
}

export function isKeSemver(value: unknown): value is string {
  return typeof value === "string" && SEMVER_RE.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k));
}

function isStrictlyAscending(values: readonly string[]): boolean {
  for (let i = 1; i < values.length; i++) if (keCompareUtf16(values[i - 1], values[i]) >= 0) return false;
  return true;
}

function isLowerUuidOrNull(value: unknown): value is string | null {
  return value === null || isKeLowerUuid(value);
}

/** A strictly ascending (lowercase UUID text) set of lowercase UUIDs. */
function isSortedLowerUuidSet(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isKeLowerUuid) && isStrictlyAscending(value as string[]);
}

/**
 * Sort an id list into a canonical body id SET: ascending lowercase UUID text. Throws on a non-lowercase UUID or a
 * duplicate (a duplicate is a producer bug, never silently collapsed).
 */
export function keSortIdSet(ids: Iterable<string>): string[] {
  const sorted = [...ids].sort(keCompareUtf16);
  for (let i = 0; i < sorted.length; i++) {
    if (!isKeLowerUuid(sorted[i])) throw new Error(`not a lowercase UUID: ${JSON.stringify(sorted[i])}`);
    if (i > 0 && sorted[i - 1] === sorted[i]) throw new Error(`duplicate id ${sorted[i]}`);
  }
  return sorted;
}

/** UTF-8 byte length of a string (no `TextEncoder` / `Buffer` dependency); a lone surrogate counts as U+FFFD (3 bytes). */
export function keUtf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

// ---------------------------------------------------------------------------------------------------------------------
// published bodies
// ---------------------------------------------------------------------------------------------------------------------

export const KE_PUBLISHED_CONCEPT_BODY_FIELDS = ["kind", "artifactId", "canonicalName", "shortDefinition", "subject", "aliases", "redirectToConceptId"] as const;
export const KE_PUBLISHED_FACT_NODE_BODY_FIELDS = ["kind", "artifactId", "conceptId", "volatilityTier", "version", "canonicalValue"] as const;
export const KE_PUBLISHED_BLOCK_BODY_FIELDS = [
  "kind",
  "artifactId",
  "type",
  "plane",
  "subject",
  "scope",
  "supportsRef",
  "version",
  "body",
  "learningObjectiveIds",
  "conceptIds",
  "factRefs",
  "quizAssessmentBlockIds",
] as const;
export const KE_PUBLISHED_PAGE_BODY_FIELDS = ["kind", "artifactId", "scope", "learningObjectiveIds", "blocks"] as const;

export function isKePublishedConceptBody(value: unknown): value is KePublishedConceptBody {
  if (!isPlainJsonObject(value) || !hasExactKeys(value, KE_PUBLISHED_CONCEPT_BODY_FIELDS)) return false;
  if (value.kind !== "concept" || !isKeLowerUuid(value.artifactId)) return false;
  if (typeof value.canonicalName !== "string" || typeof value.shortDefinition !== "string") return false;
  if (!oneOf(KE_SUBJECTS, value.subject)) return false;
  if (!Array.isArray(value.aliases) || !value.aliases.every((a) => typeof a === "string") || !isStrictlyAscending(value.aliases as string[])) return false;
  if (!isLowerUuidOrNull(value.redirectToConceptId)) return false;
  return isKeCanonicalizable(value);
}

export function isKePublishedFactNodeBody(value: unknown): value is KePublishedFactNodeBody {
  if (!isPlainJsonObject(value) || !hasExactKeys(value, KE_PUBLISHED_FACT_NODE_BODY_FIELDS)) return false;
  if (value.kind !== "fact_node" || !isKeLowerUuid(value.artifactId) || !isKeLowerUuid(value.conceptId)) return false;
  if (!oneOf(KE_VOLATILITY_TIERS, value.volatilityTier) || !isKeSemver(value.version)) return false;
  if (typeof value.canonicalValue !== "string") return false;
  return isKeCanonicalizable(value);
}

function isFactRef(value: unknown): value is KePublishedBlockFactRef {
  return isPlainJsonObject(value) && hasExactKeys(value, ["factNodeId", "resolutionMode"]) && isKeLowerUuid(value.factNodeId) && oneOf(KE_RESOLUTION_MODES, value.resolutionMode);
}

function isPageBlock(value: unknown): value is KePublishedPageBlock {
  return (
    isPlainJsonObject(value) &&
    hasExactKeys(value, ["blockId", "blockVersion", "resolutionMode"]) &&
    isKeLowerUuid(value.blockId) &&
    isKeSemver(value.blockVersion) &&
    oneOf(KE_RESOLUTION_MODES, value.resolutionMode)
  );
}

export function isKePublishedBlockBody(value: unknown): value is KePublishedBlockBody {
  if (!isPlainJsonObject(value) || !hasExactKeys(value, KE_PUBLISHED_BLOCK_BODY_FIELDS)) return false;
  if (value.kind !== "block" || !isKeLowerUuid(value.artifactId)) return false;
  if (typeof value.type !== "string" || value.type.length < 1) return false;
  if (!oneOf(KE_BLOCK_PLANES, value.plane) || !oneOf(KE_SUBJECTS, value.subject) || typeof value.scope !== "string") return false;
  if (!isLowerUuidOrNull(value.supportsRef) || !isKeSemver(value.version)) return false;
  if (value.body === undefined) return false;
  if (!isSortedLowerUuidSet(value.learningObjectiveIds) || !isSortedLowerUuidSet(value.conceptIds)) return false;
  if (!Array.isArray(value.factRefs) || !value.factRefs.every(isFactRef)) return false;
  if (!isStrictlyAscending((value.factRefs as KePublishedBlockFactRef[]).map((r) => r.factNodeId))) return false;
  const quiz = value.quizAssessmentBlockIds;
  if (value.type === "quiz") {
    if (!Array.isArray(quiz) || !quiz.every(isKeLowerUuid) || new Set(quiz).size !== quiz.length) return false;
  } else if (quiz !== null) return false;
  return isKeCanonicalizable(value);
}

export function isKePublishedPageBody(value: unknown): value is KePublishedPageBody {
  if (!isPlainJsonObject(value) || !hasExactKeys(value, KE_PUBLISHED_PAGE_BODY_FIELDS)) return false;
  if (value.kind !== "page" || !isKeLowerUuid(value.artifactId) || typeof value.scope !== "string") return false;
  if (!isSortedLowerUuidSet(value.learningObjectiveIds)) return false;
  if (!Array.isArray(value.blocks) || !value.blocks.every(isPageBlock)) return false;
  return isKeCanonicalizable(value);
}

/** True iff `value` is EXACTLY ONE of the four closed published bodies, with every producer ordering guarantee. */
export function isKePublishedArtifactBody(value: unknown): value is KePublishedBody {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "concept":
      return isKePublishedConceptBody(value);
    case "fact_node":
      return isKePublishedFactNodeBody(value);
    case "block":
      return isKePublishedBlockBody(value);
    case "page":
      return isKePublishedPageBody(value);
    default:
      return false;
  }
}

/** The legacy semver a body corresponds to: the `version` of a fact node / block, `null` for a concept / page. */
export function keLegacySemverOf(body: KePublishedBody): string | null {
  return body.kind === "fact_node" || body.kind === "block" ? body.version : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// authoring rows (snapshot + effects)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The canonical row identity used as `effects[].key`: the RFC 8785 canonical JSON of `{ <key column>: <value> }` over
 * the table's key columns. Throws when the row lacks a key column or a key value has no canonical form.
 */
export function keAuthoringRowKey(table: KeAuthoringTable, row: Record<string, unknown>): string {
  const identity: Record<string, unknown> = {};
  for (const column of KE_AUTHORING_TABLE_KEY_COLUMNS[table]) {
    if (!Object.prototype.hasOwnProperty.call(row, column) || row[column] === null || row[column] === undefined) {
      throw new Error(`${table} row has no value for key column ${column}`);
    }
    identity[column] = row[column];
  }
  return keCanonicalJson(identity);
}

/** True iff `key` is exactly the canonical identity text of some row of `table` (key columns only, canonical form). */
export function isKeAuthoringRowKey(table: KeAuthoringTable, key: unknown): key is string {
  if (typeof key !== "string") return false;
  let parsed: unknown;
  try {
    parsed = keParseStrictJson(key);
  } catch {
    return false;
  }
  if (!isPlainJsonObject(parsed)) return false;
  const columns = KE_AUTHORING_TABLE_KEY_COLUMNS[table];
  if (!hasExactKeys(parsed, columns)) return false;
  if (!columns.every((c) => typeof parsed[c] === "string" || (typeof parsed[c] === "number" && Number.isInteger(parsed[c])))) return false;
  return keCanonicalJson(parsed) === key;
}

const TABLE_INDEX = new Map<string, number>(KE_AUTHORING_TABLES.map((t, i) => [t, i]));

/** The required effect order: `table` in `KeAuthoringTable` order, then `key` by UTF-16 code units. */
export function keCompareEffects(a: Pick<KeLegacyMutationEffect, "table" | "key">, b: Pick<KeLegacyMutationEffect, "table" | "key">): number {
  const byTable = (TABLE_INDEX.get(a.table) ?? -1) - (TABLE_INDEX.get(b.table) ?? -1);
  return byTable !== 0 ? byTable : keCompareUtf16(a.key, b.key);
}

// ---------------------------------------------------------------------------------------------------------------------
// legacy mutation fact
// ---------------------------------------------------------------------------------------------------------------------

function isActor(value: unknown): value is KeLegacyMutationActor {
  return isRecord(value) && isKeLowerUuid(value.userId) && oneOf(KE_ROLES, value.role);
}

function isEffect(value: unknown): value is KeLegacyMutationEffect {
  if (!isRecord(value) || !oneOf(KE_AUTHORING_TABLES, value.table)) return false;
  if (!isKeAuthoringRowKey(value.table, value.key)) return false;
  return value.postStateHash === null || isKeSha256Hex(value.postStateHash);
}

function isPublication(value: unknown): value is KeLegacyMutationPublication {
  if (!isRecord(value) || !oneOf(KE_ARTIFACT_KINDS, value.kind) || !isKeLowerUuid(value.artifactId) || !isKeSha256Hex(value.bodyHash)) return false;
  const versioned = value.kind === "fact_node" || value.kind === "block";
  return versioned ? isKeSemver(value.semver) : value.semver === null;
}

function isValidationResult(value: unknown): value is KeLegacyValidationResult {
  return (
    isRecord(value) &&
    isKeLowerUuid(value.id) &&
    isIntInRange(value.seq, 1, Number.MAX_SAFE_INTEGER) &&
    typeof value.entityRef === "string" &&
    value.entityRef.length >= 1 &&
    (value.version === null || typeof value.version === "string") &&
    oneOf(KE_VALIDATION_RESULT_KINDS, value.overall) &&
    Array.isArray(value.violatedCodes) &&
    value.violatedCodes.every((c) => typeof c === "string") &&
    Array.isArray(value.loci) &&
    value.loci.every((l) => typeof l === "string") &&
    typeof value.registryVersion === "string"
  );
}

/** True iff `value` is a valid legacy mutation fact payload, including the ordering / op-coupling guarantees. */
export function isKeLegacyMutationPayload(value: unknown): value is KeLegacyMutationPayload {
  if (!isRecord(value) || !oneOf(KE_AUTHORING_OPS, value.op) || !isActor(value.actor)) return false;
  if (!isPlainJsonObject(value.input) || !isPlainJsonObject(value.generated)) return false;
  if (!Array.isArray(value.effects) || value.effects.length < 1 || !value.effects.every(isEffect)) return false;
  const effects = value.effects as KeLegacyMutationEffect[];
  for (let i = 1; i < effects.length; i++) if (keCompareEffects(effects[i - 1], effects[i]) >= 0) return false;
  if (value.publication !== undefined) {
    if (!oneOf(KE_PUBLISHING_OPS, value.op) || !isPublication(value.publication)) return false;
  }
  if (value.validationResults !== undefined) {
    if (!oneOf(KE_VALIDATION_WRITING_OPS, value.op)) return false;
    if (!Array.isArray(value.validationResults) || !value.validationResults.every(isValidationResult)) return false;
    const rows = value.validationResults as KeLegacyValidationResult[];
    for (let i = 1; i < rows.length; i++) if (rows[i - 1].seq >= rows[i].seq) return false;
  }
  return true;
}

function isCausationId(value: unknown): boolean {
  return value === null || (typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value));
}

/** True iff `event` is a valid `knowledge_engine.legacy.mutation_recorded` v1 envelope. */
export function validateKeLegacyMutationRecordedEvent(event: unknown): event is KeLegacyMutationRecordedEvent {
  return keLegacyMutationEnvelopeShapeOk(event) && isKeLegacyMutationPayload((event as Record<string, unknown>).payload);
}

function keLegacyMutationEnvelopeShapeOk(event: unknown): boolean {
  if (!isEnrichedEventEnvelope<unknown>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  return (
    e.type === KE_LEGACY_MUTATION_EVENT_TYPE &&
    typeof e.version === "string" &&
    V1_ENVELOPE_VERSION_RE.test(e.version) &&
    e.producer === KE_LEGACY_MUTATION_PRODUCER &&
    isCausationId(e.causationId) &&
    e.aggregateType === KE_LEGACY_MUTATION_AGGREGATE_TYPE &&
    e.aggregateId === KE_LEGACY_MUTATION_AGGREGATE_ID &&
    isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)
  );
}

/**
 * The producer-side admission check of ONE fact envelope, in this order: `NON_CANONICAL_JSON` (no RFC 8785 form),
 * `INVALID_ENVELOPE`, `INVALID_PAYLOAD`, `ENVELOPE_OVERSIZE` (UTF-8 bytes of `JSON.stringify(envelope)` >
 * {@link KE_LEGACY_FACT_MAX_ENVELOPE_BYTES}). `null` = admissible. The Core producer rolls the op back on any code.
 */
export function keLegacyFactAdmissionFailure(envelope: unknown): KeLegacyFactFailureCode | null {
  if (!isKeCanonicalizable(envelope)) return "NON_CANONICAL_JSON";
  if (!keLegacyMutationEnvelopeShapeOk(envelope)) return "INVALID_ENVELOPE";
  if (!isKeLegacyMutationPayload((envelope as Record<string, unknown>).payload)) return "INVALID_PAYLOAD";
  if (keUtf8ByteLength(JSON.stringify(envelope)) > KE_LEGACY_FACT_MAX_ENVELOPE_BYTES) return "ENVELOPE_OVERSIZE";
  return null;
}

export type KeLegacyFactSequenceVerdict = "APPLY" | "DUPLICATE" | Extract<KeLegacyFactFailureCode, "SEQUENCE_GAP" | "SEQUENCE_CONFLICT">;

/**
 * The consumer's strict-order decision for an incoming fact: `APPLY` iff `aggregateVersion = lastApplied + 1`;
 * `DUPLICATE` (no-op) iff an already-applied sequence arrives with the SAME `eventId` it was applied with;
 * `SEQUENCE_CONFLICT` iff it arrives with a different `eventId`; `SEQUENCE_GAP` (halt) iff `aggregateVersion >
 * lastApplied + 1`. `appliedEventIdAt` returns the `eventId` recorded for an applied sequence (the receipt).
 */
export function classifyKeLegacyFactSequence(input: {
  lastApplied: number;
  aggregateVersion: number;
  eventId: string;
  appliedEventIdAt: (sequence: number) => string | undefined;
}): KeLegacyFactSequenceVerdict {
  const { lastApplied, aggregateVersion, eventId, appliedEventIdAt } = input;
  if (aggregateVersion === lastApplied + 1) return "APPLY";
  if (aggregateVersion > lastApplied + 1) return "SEQUENCE_GAP";
  return appliedEventIdAt(aggregateVersion) === eventId ? "DUPLICATE" : "SEQUENCE_CONFLICT";
}

// ---------------------------------------------------------------------------------------------------------------------
// ContentVersion event
// ---------------------------------------------------------------------------------------------------------------------

export const KE_CONTENT_VERSION_PUBLISHED_PAYLOAD_FIELDS = [
  "contentVersionId",
  "artifactKind",
  "artifactId",
  "publishSequence",
  "legacySemver",
  "contentHash",
  "origin",
  "publishedAt",
  "publishedAtSource",
] as const;

/**
 * True iff `value` is a valid CLOSED ContentVersion payload: plus the cross-field rules — `legacySemver` present exactly
 * for a fact node / block, `MIGRATION_BASELINE` ⇒ publish sequence 1 at `MIGRATION_TIME`, `LEGACY_SHADOW` ⇒
 * `LEGACY_FACT`. (The deterministic `contentVersionId` derivation is checked by `src/lib/knowledge-engine/content-hash.ts`
 * `isKeContentVersionIdFor`, which needs MD5.)
 */
export function isKeContentVersionPublishedPayload(value: unknown): value is KeContentVersionPublishedPayload {
  if (!isPlainJsonObject(value) || !hasExactKeys(value, KE_CONTENT_VERSION_PUBLISHED_PAYLOAD_FIELDS)) return false;
  if (!isKeLowerUuid(value.contentVersionId) || !oneOf(KE_ARTIFACT_KINDS, value.artifactKind) || !isKeLowerUuid(value.artifactId)) return false;
  if (!isIntInRange(value.publishSequence, 1, Number.MAX_SAFE_INTEGER) || !isKeSha256Hex(value.contentHash)) return false;
  const versioned = value.artifactKind === "fact_node" || value.artifactKind === "block";
  if (versioned ? !isKeSemver(value.legacySemver) : value.legacySemver !== null) return false;
  if (!oneOf(KE_CONTENT_VERSION_ORIGINS, value.origin) || !oneOf(KE_PUBLISHED_AT_SOURCES, value.publishedAtSource)) return false;
  if (typeof value.publishedAt !== "string" || !UTC_TIMESTAMP_RE.test(value.publishedAt)) return false;
  if (value.origin === "MIGRATION_BASELINE") return value.publishSequence === 1 && value.publishedAtSource === "MIGRATION_TIME";
  return value.publishedAtSource === "LEGACY_FACT";
}

/** True iff `event` is a valid `knowledge_engine.content_version.published` v1 envelope. */
export function validateKeContentVersionPublishedEvent(event: unknown): event is KeContentVersionPublishedEvent {
  if (!isEnrichedEventEnvelope<unknown>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (!isCausationId(e.causationId) || e.aggregateType !== KE_CONTENT_VERSION_PUBLISHED_AGGREGATE_TYPE) return false;
  if (!isKeContentVersionPublishedPayload(e.payload)) return false;
  return e.aggregateId === e.payload.artifactId && e.aggregateVersion === e.payload.publishSequence;
}

// ---------------------------------------------------------------------------------------------------------------------
// knowledgeEngine.getAuthoringSnapshot
// ---------------------------------------------------------------------------------------------------------------------

function isCursor(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= KE_AUTHORING_SNAPSHOT_CURSOR_MAX_LENGTH;
}

/** True iff `value` is a valid snapshot request (schema domain). */
export function isKeGetAuthoringSnapshotRequest(value: unknown): value is KeGetAuthoringSnapshotRequest {
  if (!isRecord(value)) return false;
  if (value.watermark !== undefined && !isIntInRange(value.watermark, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (value.cursor !== undefined && !isCursor(value.cursor)) return false;
  if (value.limit !== undefined && !isIntInRange(value.limit, 1, KE_AUTHORING_SNAPSHOT_MAX_LIMIT)) return false;
  return true;
}

/** The typed failure a well-formed request earns before any data is read: a cursor without a watermark. */
export function keAuthoringSnapshotRequestFailure(request: KeGetAuthoringSnapshotRequest): KeAuthoringSnapshotFailureCode | null {
  return request.cursor !== undefined && request.watermark === undefined ? "INVALID_CURSOR" : null;
}

/**
 * True iff `value` is a valid snapshot page: every row a JSON object carrying the table's key columns (non-null), rows
 * strictly ascending by their canonical key is NOT checked here (PostgreSQL key order is the exporter's guarantee).
 */
export function isKeGetAuthoringSnapshotResponse(value: unknown): value is KeGetAuthoringSnapshotResponse {
  if (!isRecord(value)) return false;
  if (!isIntInRange(value.watermark, 0, Number.MAX_SAFE_INTEGER) || !oneOf(KE_AUTHORING_TABLES, value.table)) return false;
  if (!isIntInRange(value.tableRowOffset, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.rows) || value.rows.length > KE_AUTHORING_SNAPSHOT_MAX_LIMIT) return false;
  const columns = KE_AUTHORING_TABLE_KEY_COLUMNS[value.table];
  for (const row of value.rows) {
    if (!isPlainJsonObject(row)) return false;
    if (!columns.every((c) => row[c] !== undefined && row[c] !== null)) return false;
  }
  return value.nextCursor === null || isCursor(value.nextCursor);
}

// ---------------------------------------------------------------------------------------------------------------------
// knowledgeEngine.getConceptUsability
// ---------------------------------------------------------------------------------------------------------------------

/** The verdict rule: `USABLE` iff known, `published` and not redirected; `NOT_USABLE` iff known otherwise; `UNKNOWN` iff unknown. */
export function keConceptUsabilityVerdict(lifecycleStatus: KeStatus | undefined, redirectToConceptId: string | null): KeConceptUsabilityVerdict {
  if (lifecycleStatus === undefined) return "UNKNOWN";
  return lifecycleStatus === "published" && redirectToConceptId === null ? "USABLE" : "NOT_USABLE";
}

export function isKeGetConceptUsabilityRequest(value: unknown): value is KeGetConceptUsabilityRequest {
  if (!isRecord(value) || !Array.isArray(value.conceptIds)) return false;
  const ids = value.conceptIds as unknown[];
  if (ids.length < 1 || ids.length > KE_CONCEPT_USABILITY_MAX_IDS || !ids.every(isKeLowerUuid)) return false;
  return new Set(ids).size === ids.length;
}

function isConceptUsability(value: unknown): value is KeConceptUsability {
  if (!isRecord(value) || !isKeLowerUuid(value.conceptId) || !oneOf(KE_CONCEPT_USABILITY_VERDICTS, value.usability)) return false;
  if (!isLowerUuidOrNull(value.redirectToConceptId)) return false;
  if (value.lifecycleStatus !== undefined && !oneOf(KE_STATUSES, value.lifecycleStatus)) return false;
  if (value.usability === "UNKNOWN" && value.redirectToConceptId !== null) return false;
  return keConceptUsabilityVerdict(value.lifecycleStatus as KeStatus | undefined, value.redirectToConceptId) === value.usability;
}

/** True iff `value` is a valid response: entries strictly ascending by `conceptId`, each internally consistent. */
export function isKeGetConceptUsabilityResponse(value: unknown): value is KeGetConceptUsabilityResponse {
  if (!isRecord(value) || !isIntInRange(value.appliedSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.concepts) || value.concepts.length > KE_CONCEPT_USABILITY_MAX_IDS || !value.concepts.every(isConceptUsability)) return false;
  return isStrictlyAscending((value.concepts as KeConceptUsability[]).map((c) => c.conceptId));
}

/** True iff `response` answers EXACTLY the ids of `request` (never more, never fewer). */
export function isKeConceptUsabilityResponseFor(request: KeGetConceptUsabilityRequest, response: KeGetConceptUsabilityResponse): boolean {
  const asked = [...request.conceptIds].sort(keCompareUtf16);
  const answered = response.concepts.map((c) => c.conceptId);
  return asked.length === answered.length && asked.every((id, i) => id === answered[i]);
}
