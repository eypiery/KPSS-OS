/**
 * @fileoverview Node RUNTIME constants + predicates of the W5-L Question Bank authoring contracts (WAVE5_EXECUTION_BRIEF
 * §4 "W5-L"; WAVE5_KE_QB_PLAN §2.4):
 *   - `contracts/schema/commands/question-bank.create-question.v1.json` — create + the shared authoring vocabulary
 *     (lowercase id, subject / status / difficulty / rationale-release vocabularies, the draft, the exam mapping and the
 *     command failure codes);
 *   - `contracts/schema/commands/question-bank.{revise-question,submit-question-for-review,review-question,publish-question}.v1.json`;
 *   - `contracts/schema/events/question-bank-question-version-published.v1.json` — the published event (identity +
 *     learner-safe fields, CLOSED) and the content-hash input `QuestionBankPublishedQuestionBody` (CLOSED).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones (re-exported here).
 * This module adds the strict runtime counterpart, parity-locked to the Ajv validators and the golden fixtures in
 * `src/__tests__/question-bank-contracts.test.ts` and typed against the generated contract in `neutral-parity.ts`.
 *
 * Documented differences from the Ajv validators — the predicates are STRICTER, checking what JSON Schema cannot
 * express: a draft's `correctOptionPosition` is below its option count and its option texts are pairwise distinct; the
 * event's `aggregateId` / `aggregateVersion` equal the payload's `questionId` / `publishSequence`; `conceptIds` and
 * `examMappings` are strictly ascending (canonical order); concept ids may be empty only for MIGRATION_BASELINE (T9),
 * which is always publish sequence 1; a published body's option ids are distinct and its `releasedRationale` is set
 * only under the ALWAYS policy (T7); every rubric is a plain JSON object or `null`. Where the schema is open (tolerant
 * reader: the command objects, the envelope) unknown additional fields are tolerated; the CLOSED objects (the event
 * payload, the exam mapping, the published body and its options) reject them. String lengths count Unicode code points
 * and "non-blank" means "contains a character outside the ECMAScript `\s` set" — exactly the JSON Schema semantics, and
 * exactly what the Spring domain implements. Authored text (stem, option, rationale, review note) additionally may not
 * contain U+0000 or a lone surrogate (PostgreSQL text / jsonb can store neither; RFC 8785 has no form for them), and a
 * review response's `status` must be its outcome's status.
 *
 * The version / option identity derivations (RFC 4122 name-based UUIDs, MD5) are not recomputed here (no `node:` import
 * in this package); the contract test checks them against the golden vectors with `node:crypto`.
 */

import type {
  QuestionBankCommandFailureCode,
  QuestionBankCreateQuestionRequest,
  QuestionBankCreateQuestionResponse,
  QuestionBankDifficulty,
  QuestionBankDraft,
  QuestionBankDraftOption,
  QuestionBankExamMapping,
  QuestionBankPublishQuestionRequest,
  QuestionBankPublishQuestionResponse,
  QuestionBankPublishedOption,
  QuestionBankPublishedQuestionBody,
  QuestionBankQuestionOrigin,
  QuestionBankQuestionVersionPublishedEvent,
  QuestionBankQuestionVersionPublishedPayload,
  QuestionBankRationaleReleasePolicy,
  QuestionBankReviewOutcome,
  QuestionBankReviewQuestionRequest,
  QuestionBankReviewQuestionResponse,
  QuestionBankReviseQuestionRequest,
  QuestionBankReviseQuestionResponse,
  QuestionBankStatus,
  QuestionBankSubject,
  QuestionBankSubmitQuestionForReviewRequest,
  QuestionBankSubmitQuestionForReviewResponse,
} from "./generated/index.js";
import { isEnrichedEventEnvelope } from "./events.js";
import { keCanonicalJson, keCompareUtf16 } from "./knowledge-engine-canonical-json.js";

export type {
  QuestionBankCommandFailureCode,
  QuestionBankCreateQuestionRequest,
  QuestionBankCreateQuestionResponse,
  QuestionBankDifficulty,
  QuestionBankDraft,
  QuestionBankDraftOption,
  QuestionBankExamMapping,
  QuestionBankPublishQuestionRequest,
  QuestionBankPublishQuestionResponse,
  QuestionBankPublishedOption,
  QuestionBankPublishedQuestionBody,
  QuestionBankQuestionOrigin,
  QuestionBankQuestionVersionPublishedEvent,
  QuestionBankQuestionVersionPublishedPayload,
  QuestionBankRationaleReleasePolicy,
  QuestionBankReviewOutcome,
  QuestionBankReviewQuestionRequest,
  QuestionBankReviewQuestionResponse,
  QuestionBankReviseQuestionRequest,
  QuestionBankReviseQuestionResponse,
  QuestionBankStatus,
  QuestionBankSubject,
  QuestionBankSubmitQuestionForReviewRequest,
  QuestionBankSubmitQuestionForReviewResponse,
};

// ---------------------------------------------------------------------------------------------------------------------
// Vocabulary (each equal to the schema enum AND the V017 CHECK list, pinned by the contract test)
// ---------------------------------------------------------------------------------------------------------------------

export const QUESTION_BANK_SUBJECTS = ["matematik", "tarih", "cografya", "vatandaslik", "turkce"] as const satisfies readonly QuestionBankSubject[];
export const QUESTION_BANK_STATUSES = [
  "draft",
  "review",
  "approved",
  "published",
  "rejected",
  "deprecated",
  "archived",
] as const satisfies readonly QuestionBankStatus[];
export const QUESTION_BANK_DIFFICULTIES = ["kolay", "orta", "zor"] as const satisfies readonly QuestionBankDifficulty[];
export const QUESTION_BANK_RATIONALE_RELEASE_POLICIES = ["ALWAYS", "AFTER_ANSWER", "NEVER"] as const satisfies readonly QuestionBankRationaleReleasePolicy[];
export const QUESTION_BANK_REVIEW_OUTCOMES = ["approve", "rework", "reject"] as const satisfies readonly QuestionBankReviewOutcome[];
export const QUESTION_BANK_QUESTION_ORIGINS = ["AUTHORED", "MIGRATION_BASELINE"] as const satisfies readonly QuestionBankQuestionOrigin[];
export const QUESTION_BANK_COMMAND_FAILURE_CODES = [
  "VALIDATION_FAILED",
  "QUESTION_NOT_FOUND",
  "QUESTION_ALREADY_EXISTS",
  "ROLE_NOT_GRANTED",
  "ILLEGAL_TRANSITION",
  "STALE_STATE",
  "FOUR_EYES_VIOLATION",
  "REVIEW_APPROVAL_MISSING",
  "CONCEPT_NOT_USABLE",
  "CONCEPT_USABILITY_UNAVAILABLE",
  "EXAM_MAPPING_INVALID",
] as const satisfies readonly QuestionBankCommandFailureCode[];

/** The authoring commands (the x-contract names of the five command modules). */
export const QUESTION_BANK_COMMANDS = [
  "questionBank.createQuestion",
  "questionBank.reviseQuestion",
  "questionBank.submitQuestionForReview",
  "questionBank.reviewQuestion",
  "questionBank.publishQuestion",
] as const;
export type QuestionBankCommand = (typeof QUESTION_BANK_COMMANDS)[number];

/**
 * The status machine of an AUTHORED question (W5-L): the KE content vocabulary's draft → review → approved → published
 * edges plus the review outcomes (rework → draft, reject → rejected) and the revise of a published question (a new
 * draft cycle — published versions stay immutable). `create` has no `from` (it inserts `draft`). Pinned by the golden
 * `lifecycle` section, which the Spring domain test reads too.
 */
export const QUESTION_BANK_TRANSITIONS = [
  { command: "questionBank.reviseQuestion", from: "draft", to: "draft" },
  { command: "questionBank.reviseQuestion", from: "published", to: "draft" },
  { command: "questionBank.submitQuestionForReview", from: "draft", to: "review" },
  { command: "questionBank.reviewQuestion", from: "review", to: "approved", outcome: "approve" },
  { command: "questionBank.reviewQuestion", from: "review", to: "draft", outcome: "rework" },
  { command: "questionBank.reviewQuestion", from: "review", to: "rejected", outcome: "reject" },
  { command: "questionBank.publishQuestion", from: "approved", to: "published" },
] as const satisfies ReadonlyArray<{ command: QuestionBankCommand; from: QuestionBankStatus; to: QuestionBankStatus; outcome?: QuestionBankReviewOutcome }>;

/** The Question Bank role each command requires (V017 `question_bank_role_grant.role`, decision D4). */
export const QUESTION_BANK_COMMAND_ROLES = {
  "questionBank.createQuestion": "author",
  "questionBank.reviseQuestion": "author",
  "questionBank.submitQuestionForReview": "author",
  "questionBank.reviewQuestion": "reviewer",
  "questionBank.publishQuestion": "release_manager",
} as const satisfies Record<QuestionBankCommand, "author" | "reviewer" | "domain_owner" | "release_manager">;

/** The status a review outcome moves the question to. */
export function questionBankStatusAfterReview(outcome: QuestionBankReviewOutcome): QuestionBankStatus {
  return outcome === "approve" ? "approved" : outcome === "rework" ? "draft" : "rejected";
}

// --- limits (equal to the schema bounds) ------------------------------------------------------------------------------
export const QUESTION_BANK_MIN_OPTIONS = 2;
export const QUESTION_BANK_MAX_OPTIONS = 11;
export const QUESTION_BANK_MAX_STEM_LENGTH = 4000;
export const QUESTION_BANK_MAX_OPTION_TEXT_LENGTH = 1000;
export const QUESTION_BANK_MAX_RATIONALE_LENGTH = 4000;
export const QUESTION_BANK_MAX_REVIEW_NOTE_LENGTH = 4000;
export const QUESTION_BANK_MAX_CONCEPT_IDS = 50;
export const QUESTION_BANK_MAX_EXAM_MAPPINGS = 20;

// --- event identity ----------------------------------------------------------------------------------------------------
export const QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE = "question_bank.question_version.published" as const;
export const QUESTION_BANK_QUESTION_VERSION_PUBLISHED_V1_EVENT_VERSION = "1.0.0" as const;
export const QUESTION_BANK_QUESTION_VERSION_PUBLISHED_AGGREGATE_TYPE = "question_bank_question" as const;
export const QUESTION_BANK_PRODUCER = "platform-question-bank" as const;
/** The deterministic-identity namespace (Spring `QuestionBankIdentity.NAMESPACE`). */
export const QUESTION_BANK_IDENTITY_NAMESPACE = "kpss-os:question-bank:v1" as const;

// ---------------------------------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------------------------------

const LOWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const LINEAGE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;
const PUBLISHED_AT_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;
/** "Contains a character outside the ECMAScript `\s` set" — the JSON Schema `"pattern": "\\S"`. */
const NON_BLANK_RE = /\S/u;
/** U+0000 or a lone surrogate: PostgreSQL text / jsonb can store neither, and RFC 8785 has no form for them. */
const UNSTORABLE_RE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function codePointLength(value: string): number {
  let n = 0;
  for (const _ of value) n++;
  return n;
}

function isText(value: unknown, min: number, max: number, nonBlank: boolean): value is string {
  if (typeof value !== "string" || UNSTORABLE_RE.test(value)) return false;
  const len = codePointLength(value);
  if (len < min || len > max) return false;
  return !nonBlank || NON_BLANK_RE.test(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function isQuestionBankLowerUuid(value: unknown): value is string {
  return typeof value === "string" && LOWER_UUID_RE.test(value);
}

function isLowerUuidArray(value: unknown, min: number, max: number): value is string[] {
  return Array.isArray(value) && value.length >= min && value.length <= max && value.every(isQuestionBankLowerUuid);
}

function isDistinct(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

function isStrictlyAscending(values: readonly string[]): boolean {
  for (let i = 1; i < values.length; i++) if (keCompareUtf16(values[i - 1]!, values[i]!) >= 0) return false;
  return true;
}

function isRevision(value: unknown, min = 1): value is number {
  return isIntInRange(value, min, Number.MAX_SAFE_INTEGER);
}

function isNullableDifficulty(value: unknown): boolean {
  return value === null || oneOf(QUESTION_BANK_DIFFICULTIES, value);
}

/** The canonical sort key of an exam mapping: `examVersionId` then `curriculumSubjectId`. */
export function questionBankExamMappingKey(mapping: QuestionBankExamMapping): string {
  return `${mapping.examVersionId}/${mapping.curriculumSubjectId}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The draft (authoring plane) and the exam mapping
// ---------------------------------------------------------------------------------------------------------------------

/** True iff `value` is a CLOSED exam mapping (exactly `examVersionId` + `curriculumSubjectId`, lowercase ids). */
export function isQuestionBankExamMapping(value: unknown): value is QuestionBankExamMapping {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.includes("examVersionId") || !keys.includes("curriculumSubjectId")) return false;
  return isQuestionBankLowerUuid(value.examVersionId) && isQuestionBankLowerUuid(value.curriculumSubjectId);
}

function isExamMappingList(value: unknown, requireAscending: boolean): value is QuestionBankExamMapping[] {
  if (!Array.isArray(value) || value.length > QUESTION_BANK_MAX_EXAM_MAPPINGS) return false;
  if (!value.every(isQuestionBankExamMapping)) return false;
  const keys = value.map(questionBankExamMappingKey);
  return requireAscending ? isStrictlyAscending(keys) : isDistinct(keys);
}

/**
 * True iff `value` is a valid draft: the schema domain plus `correctOptionPosition` < the option count, pairwise
 * distinct option texts and a rubric that is a plain JSON object or `null`. Concept usability and exam-mapping
 * validity are NOT checked here (they need the KE / Exam Catalog queries: the Spring application checks them at submit
 * and publish).
 */
export function isQuestionBankDraft(value: unknown): value is QuestionBankDraft {
  if (!isRecord(value)) return false;
  if (!isText(value.stem, 1, QUESTION_BANK_MAX_STEM_LENGTH, true)) return false;
  const options = value.options;
  if (!Array.isArray(options) || options.length < QUESTION_BANK_MIN_OPTIONS || options.length > QUESTION_BANK_MAX_OPTIONS) return false;
  const texts: string[] = [];
  for (const option of options) {
    if (!isRecord(option) || !isText(option.text, 1, QUESTION_BANK_MAX_OPTION_TEXT_LENGTH, true)) return false;
    texts.push(option.text);
  }
  if (!isDistinct(texts)) return false;
  if (!isIntInRange(value.correctOptionPosition, 0, options.length - 1)) return false;
  if (!("rubric" in value) || (value.rubric !== null && !isPlainJsonObject(value.rubric))) return false;
  if (!("rationale" in value) || (value.rationale !== null && !isText(value.rationale, 1, QUESTION_BANK_MAX_RATIONALE_LENGTH, true))) return false;
  if (!oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  if (!("difficulty" in value) || !isNullableDifficulty(value.difficulty)) return false;
  if (!isLowerUuidArray(value.conceptIds, 0, QUESTION_BANK_MAX_CONCEPT_IDS) || !isDistinct(value.conceptIds)) return false;
  return isExamMappingList(value.examMappings, false);
}

// ---------------------------------------------------------------------------------------------------------------------
// The five commands
// ---------------------------------------------------------------------------------------------------------------------

export function isQuestionBankCreateQuestionRequest(value: unknown): value is QuestionBankCreateQuestionRequest {
  if (!isRecord(value)) return false;
  if (!isQuestionBankLowerUuid(value.questionId) || !oneOf(QUESTION_BANK_SUBJECTS, value.subject)) return false;
  if (!isQuestionBankLowerUuid(value.unitOwnerId) || !isQuestionBankLowerUuid(value.domainOwnerId)) return false;
  return isQuestionBankDraft(value.draft);
}

function isAuthoringState(value: unknown, minRevision: number): value is { questionId: string; status: QuestionBankStatus; latestRevision: number } {
  return isRecord(value) && isQuestionBankLowerUuid(value.questionId) && oneOf(QUESTION_BANK_STATUSES, value.status) && isRevision(value.latestRevision, minRevision);
}

export function isQuestionBankCreateQuestionResponse(value: unknown): value is QuestionBankCreateQuestionResponse {
  return isAuthoringState(value, 1);
}

export function isQuestionBankReviseQuestionRequest(value: unknown): value is QuestionBankReviseQuestionRequest {
  return isRecord(value) && isQuestionBankLowerUuid(value.questionId) && isRevision(value.basedOnRevision) && isQuestionBankDraft(value.draft);
}

export function isQuestionBankReviseQuestionResponse(value: unknown): value is QuestionBankReviseQuestionResponse {
  return isAuthoringState(value, 2);
}

export function isQuestionBankSubmitQuestionForReviewRequest(value: unknown): value is QuestionBankSubmitQuestionForReviewRequest {
  return isRecord(value) && isQuestionBankLowerUuid(value.questionId) && isRevision(value.revision);
}

export function isQuestionBankSubmitQuestionForReviewResponse(value: unknown): value is QuestionBankSubmitQuestionForReviewResponse {
  return isAuthoringState(value, 1);
}

export function isQuestionBankReviewQuestionRequest(value: unknown): value is QuestionBankReviewQuestionRequest {
  if (!isRecord(value) || !isQuestionBankLowerUuid(value.questionId) || !isRevision(value.revision)) return false;
  if (!oneOf(QUESTION_BANK_REVIEW_OUTCOMES, value.outcome)) return false;
  return "note" in value && (value.note === null || isText(value.note, 0, QUESTION_BANK_MAX_REVIEW_NOTE_LENGTH, false));
}

export function isQuestionBankReviewQuestionResponse(value: unknown): value is QuestionBankReviewQuestionResponse {
  if (!isRecord(value) || !isQuestionBankLowerUuid(value.reviewId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (!isRevision(value.revision) || !oneOf(QUESTION_BANK_REVIEW_OUTCOMES, value.outcome)) return false;
  return value.status === questionBankStatusAfterReview(value.outcome);
}

export function isQuestionBankPublishQuestionRequest(value: unknown): value is QuestionBankPublishQuestionRequest {
  return isRecord(value) && isQuestionBankLowerUuid(value.questionId) && isRevision(value.revision);
}

export function isQuestionBankPublishQuestionResponse(value: unknown): value is QuestionBankPublishQuestionResponse {
  if (!isRecord(value) || !isQuestionBankLowerUuid(value.questionVersionId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (!isRevision(value.publishSequence) || typeof value.contentHash !== "string" || !SHA256_HEX_RE.test(value.contentHash)) return false;
  return oneOf(QUESTION_BANK_STATUSES, value.status);
}

// ---------------------------------------------------------------------------------------------------------------------
// The content-hash input (CLOSED) and the published event (CLOSED payload)
// ---------------------------------------------------------------------------------------------------------------------

const BODY_KEYS = ["questionId", "subject", "stem", "options", "difficulty", "conceptIds", "rationaleReleasePolicy", "releasedRationale"] as const;
const PAYLOAD_KEYS = [
  "questionVersionId",
  "questionId",
  "publishSequence",
  "origin",
  "subject",
  "difficulty",
  "conceptIds",
  "optionIds",
  "examMappings",
  "rationaleReleasePolicy",
  "contentHash",
  "publishedAt",
] as const;

function hasExactlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k));
}

function isPublishedOption(value: unknown): value is QuestionBankPublishedOption {
  return isRecord(value) && hasExactlyKeys(value, ["id", "text"]) && isQuestionBankLowerUuid(value.id) && typeof value.text === "string" && value.text.length > 0;
}

/**
 * True iff `value` is a valid CLOSED content-hash input: exactly the eight members, 2–11 options with distinct ids,
 * concept ids strictly ascending, and `releasedRationale` non-null only under ALWAYS (T7).
 */
export function isQuestionBankPublishedQuestionBody(value: unknown): value is QuestionBankPublishedQuestionBody {
  if (!isRecord(value) || !hasExactlyKeys(value, BODY_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.questionId) || !oneOf(QUESTION_BANK_SUBJECTS, value.subject)) return false;
  if (typeof value.stem !== "string" || value.stem.length === 0) return false;
  const options = value.options;
  if (!Array.isArray(options) || options.length < QUESTION_BANK_MIN_OPTIONS || options.length > QUESTION_BANK_MAX_OPTIONS) return false;
  if (!options.every(isPublishedOption) || !isDistinct(options.map((o) => o.id))) return false;
  if (!isNullableDifficulty(value.difficulty)) return false;
  if (!isLowerUuidArray(value.conceptIds, 0, QUESTION_BANK_MAX_CONCEPT_IDS) || !isStrictlyAscending(value.conceptIds)) return false;
  if (!oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  if (value.releasedRationale === null) return true;
  return typeof value.releasedRationale === "string" && value.rationaleReleasePolicy === "ALWAYS";
}

/**
 * The RFC 8785 canonical JSON whose UTF-8 sha256 is the version's `contentHash`. Throws on a body that is not a valid
 * `QuestionBankPublishedQuestionBody` (never hashes a malformed body).
 */
export function questionBankContentHashInput(body: unknown): string {
  if (!isQuestionBankPublishedQuestionBody(body)) throw new TypeError("not a valid QuestionBankPublishedQuestionBody");
  return keCanonicalJson(body);
}

/** True iff `value` is a valid CLOSED event payload (with the cross-field rules: canonical order, T9, baseline = 1). */
export function isQuestionBankQuestionVersionPublishedPayload(value: unknown): value is QuestionBankQuestionVersionPublishedPayload {
  if (!isRecord(value) || !hasExactlyKeys(value, PAYLOAD_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (!isRevision(value.publishSequence) || !oneOf(QUESTION_BANK_QUESTION_ORIGINS, value.origin)) return false;
  if (!oneOf(QUESTION_BANK_SUBJECTS, value.subject) || !isNullableDifficulty(value.difficulty)) return false;
  if (!isLowerUuidArray(value.conceptIds, 0, QUESTION_BANK_MAX_CONCEPT_IDS) || !isStrictlyAscending(value.conceptIds)) return false;
  if (!isLowerUuidArray(value.optionIds, QUESTION_BANK_MIN_OPTIONS, QUESTION_BANK_MAX_OPTIONS) || !isDistinct(value.optionIds)) return false;
  if (!isExamMappingList(value.examMappings, true)) return false;
  if (!oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  if (typeof value.contentHash !== "string" || !SHA256_HEX_RE.test(value.contentHash)) return false;
  if (typeof value.publishedAt !== "string" || !PUBLISHED_AT_RE.test(value.publishedAt)) return false;
  if (value.origin === "MIGRATION_BASELINE") return value.publishSequence === 1;
  return value.conceptIds.length > 0; // T9: only the baseline may carry no concepts
}

function isCausationId(value: unknown): boolean {
  return value === null || (typeof value === "string" && LINEAGE_ID_RE.test(value));
}

/** True iff `event` is a valid `question_bank.question_version.published` v1 envelope. */
export function validateQuestionBankQuestionVersionPublishedEvent(event: unknown): event is QuestionBankQuestionVersionPublishedEvent {
  if (!isEnrichedEventEnvelope<unknown>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (!isCausationId(e.causationId) || e.aggregateType !== QUESTION_BANK_QUESTION_VERSION_PUBLISHED_AGGREGATE_TYPE) return false;
  if (!isQuestionBankQuestionVersionPublishedPayload(e.payload)) return false;
  return e.aggregateId === e.payload.questionId && e.aggregateVersion === e.payload.publishSequence;
}
