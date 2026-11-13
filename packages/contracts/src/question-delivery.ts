/**
 * @fileoverview Node RUNTIME counterpart of the W5-M question-delivery contract (WAVE5_EXECUTION_BRIEF §4 "W5-M" / §1 C16 /
 * §7 W2-6; decisions T6 / T7 / D3; WAVE5_KE_QB_PLAN §2.4) — `contracts/schema/shared/question-delivery.v1.json`:
 *   - `LearnerQuestionArtifact` (Content Delivery) and `AttemptServingQuestionSnapshot` (Assessment attempt serving): the
 *     two LEARNER-FACING artifacts derived from one immutable QuestionVersion, CLOSED at every level;
 *   - `SecureGradingArtifact`: the SECURE PLANE (answer key, rubric, both rationales) — server-only, never public;
 *   - `KeAssessmentLearnerProjection`: the allow-list learner projection of a Knowledge Engine `assessment` block (D3).
 *
 * The neutral JSON Schema is the source of truth and the TypeScript SHAPES are the GENERATED ones (re-exported here). This
 * module adds:
 *   - the strict predicates, parity-locked to the Ajv validators and the golden vectors in
 *     `src/__tests__/answer-key-leak.test.ts` (stricter than JSON Schema where it cannot express a rule: options have
 *     distinct ids, concept ids are strictly ascending, `releasedRationale` only under ALWAYS, an unreleased rationale
 *     never under ALWAYS, the projection's edges are de-duplicated and sorted);
 *   - the learner key ban (brief C16 — applied ONLY to the learner artifacts and the QB published event, never as a global
 *     ban: `correct` is a legitimate count elsewhere) and a recursive scanner for it;
 *   - `deriveQuestionArtifacts`: the pure TypeScript mirror of the Spring `questionbank.derivation.QuestionArtifactDeriver`
 *     (same golden vectors). It never recomputes the content hash (no `node:` import in this package); the Spring deriver
 *     does, and the contract test does with `node:crypto`;
 *   - `projectKeAssessmentForLearner`: the pure mirror of the Spring `knowledgeengine.projection.AssessmentDeliveryProjection`.
 *
 * Identity reminder (not recomputed here): option i's id is the RFC 4122 name-based UUID of
 * `kpss-os:question-bank:v1:question-option:<versionId>:<i>` — it depends on the version and the stored position only, so
 * an option id never encodes correctness, and the derivation never reorders options around the correct one.
 */

import type {
  AttemptServingQuestionSnapshot,
  KeAssessmentLearnerEdge,
  KeAssessmentLearnerEdgeType,
  KeAssessmentLearnerOption,
  KeAssessmentLearnerProjection,
  LearnerQuestionArtifact,
  QuestionBankDifficulty,
  QuestionBankPublishedOption,
  QuestionBankQuestionOrigin,
  QuestionBankRationaleReleasePolicy,
  QuestionBankSubject,
  SecureGradingAnswerKey,
  SecureGradingArtifact,
} from "./generated/index.js";
import { keCompareUtf16 } from "./knowledge-engine-canonical-json.js";
import {
  QUESTION_BANK_DIFFICULTIES,
  QUESTION_BANK_MAX_CONCEPT_IDS,
  QUESTION_BANK_MAX_OPTIONS,
  QUESTION_BANK_MIN_OPTIONS,
  QUESTION_BANK_QUESTION_ORIGINS,
  QUESTION_BANK_RATIONALE_RELEASE_POLICIES,
  QUESTION_BANK_SUBJECTS,
  isQuestionBankLowerUuid,
} from "./question-bank-contracts.js";

export type {
  AttemptServingQuestionSnapshot,
  KeAssessmentLearnerEdge,
  KeAssessmentLearnerEdgeType,
  KeAssessmentLearnerOption,
  KeAssessmentLearnerProjection,
  LearnerQuestionArtifact,
  SecureGradingAnswerKey,
  SecureGradingArtifact,
};

// ---------------------------------------------------------------------------------------------------------------------
// The learner key ban (brief C16) and its scanner
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A property name a learner-facing artifact (and the QB published event) may NEVER carry, at any depth: anything that is or
 * hints at the answer key, a correctness marker, the rubric, an unreleased / post-answer rationale, solution or grading
 * metadata, a distractor list or a misconception link. Case-insensitive. `releasedRationale` (T7, ALWAYS only) is allowed.
 */
export const QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY =
  /^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$/i;

/** Every forbidden learner key in `value`, as JSON paths (`$.options[1].correct`); `[]` when clean. */
export function findForbiddenLearnerKeys(value: unknown): string[] {
  const hits: string[] = [];
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
      return;
    }
    if (node && typeof node === "object") {
      for (const [key, child] of Object.entries(node)) {
        if (QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY.test(key)) hits.push(`${where}.${key}`);
        walk(child, `${where}.${key}`);
      }
    }
  };
  walk(value, "$");
  return hits;
}

/** The KE edge types a learner projection keeps (schema `KeAssessmentLearnerEdgeType`, in order). */
export const KE_ASSESSMENT_LEARNER_EDGE_TYPES = ["requires", "relatedTo", "elaborates", "exampleOf"] as const satisfies readonly KeAssessmentLearnerEdgeType[];
/** The only KE block type with a learner projection. */
export const KE_ASSESSMENT_LEARNER_BLOCK_TYPE = "assessment" as const;
/** At most this many options in a projection (the Question Bank bound). */
export const KE_ASSESSMENT_LEARNER_MAX_OPTIONS = QUESTION_BANK_MAX_OPTIONS;

// ---------------------------------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------------------------------

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const PUBLISHED_AT_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function hasExactlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k));
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function isNullableDifficulty(value: unknown): value is QuestionBankDifficulty | null {
  return value === null || oneOf(QUESTION_BANK_DIFFICULTIES, value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isStrictlyAscending(values: readonly string[]): boolean {
  for (let i = 1; i < values.length; i++) if (keCompareUtf16(values[i - 1]!, values[i]!) >= 0) return false;
  return true;
}

function isConceptIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= QUESTION_BANK_MAX_CONCEPT_IDS && value.every(isQuestionBankLowerUuid) && isStrictlyAscending(value);
}

function isOption(value: unknown): value is QuestionBankPublishedOption {
  return isRecord(value) && hasExactlyKeys(value, ["id", "text"]) && isQuestionBankLowerUuid(value.id) && typeof value.text === "string" && value.text.length > 0;
}

function isOptionList(value: unknown): value is QuestionBankPublishedOption[] {
  if (!Array.isArray(value) || value.length < QUESTION_BANK_MIN_OPTIONS || value.length > QUESTION_BANK_MAX_OPTIONS) return false;
  if (!value.every(isOption)) return false;
  return new Set(value.map((o) => o.id)).size === value.length;
}

function isReleasedRationale(value: unknown, policy: unknown): boolean {
  return value === null || (typeof value === "string" && value.length > 0 && policy === "ALWAYS");
}

// ---------------------------------------------------------------------------------------------------------------------
// The three derived artifacts
// ---------------------------------------------------------------------------------------------------------------------

const LEARNER_KEYS = ["questionVersionId", "subject", "stem", "options", "difficulty", "conceptIds", "releasedRationale"] as const;
const SNAPSHOT_KEYS = [
  "questionVersionId",
  "questionId",
  "publishSequence",
  "contentHash",
  "subject",
  "stem",
  "options",
  "difficulty",
  "conceptIds",
  "rationaleReleasePolicy",
] as const;
const GRADING_KEYS = ["questionVersionId", "contentHash", "rationaleReleasePolicy", "answerKey", "rubric", "releasedRationale", "unreleasedRationale"] as const;

/** True iff `value` is a valid CLOSED learner artifact (no answer-key / correctness / rubric field can be present). */
export function isLearnerQuestionArtifact(value: unknown): value is LearnerQuestionArtifact {
  if (!isRecord(value) || !hasExactlyKeys(value, LEARNER_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId) || !oneOf(QUESTION_BANK_SUBJECTS, value.subject)) return false;
  if (typeof value.stem !== "string" || value.stem.length === 0 || !isOptionList(value.options)) return false;
  if (!isNullableDifficulty(value.difficulty) || !isConceptIdList(value.conceptIds)) return false;
  return value.releasedRationale === null || (typeof value.releasedRationale === "string" && value.releasedRationale.length > 0);
}

/** True iff `value` is a valid CLOSED attempt-serving snapshot. */
export function isAttemptServingQuestionSnapshot(value: unknown): value is AttemptServingQuestionSnapshot {
  if (!isRecord(value) || !hasExactlyKeys(value, SNAPSHOT_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (typeof value.publishSequence !== "number" || !Number.isInteger(value.publishSequence) || value.publishSequence < 1) return false;
  if (typeof value.contentHash !== "string" || !SHA256_HEX_RE.test(value.contentHash)) return false;
  if (!oneOf(QUESTION_BANK_SUBJECTS, value.subject) || typeof value.stem !== "string" || value.stem.length === 0) return false;
  if (!isOptionList(value.options) || !isNullableDifficulty(value.difficulty) || !isConceptIdList(value.conceptIds)) return false;
  return oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy);
}

/** True iff `value` is a valid CLOSED secure grading artifact (secure plane: it DOES hold the answer key). */
export function isSecureGradingArtifact(value: unknown): value is SecureGradingArtifact {
  if (!isRecord(value) || !hasExactlyKeys(value, GRADING_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId)) return false;
  if (typeof value.contentHash !== "string" || !SHA256_HEX_RE.test(value.contentHash)) return false;
  if (!oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  const key = value.answerKey;
  if (!isRecord(key) || !hasExactlyKeys(key, ["correctOptionId"]) || !isQuestionBankLowerUuid(key.correctOptionId)) return false;
  if (value.rubric !== null && !isPlainJsonObject(value.rubric)) return false;
  if (!isReleasedRationale(value.releasedRationale, value.rationaleReleasePolicy)) return false;
  if (!isNullableString(value.unreleasedRationale)) return false;
  return !(value.rationaleReleasePolicy === "ALWAYS" && value.unreleasedRationale !== null);
}

/** The learner-safe `question_version` row (joined with its question's subject) — what the runtime role may read. */
export interface QuestionDeliveryVersionRow {
  questionVersionId: string;
  questionId: string;
  publishSequence: number;
  origin: QuestionBankQuestionOrigin;
  subject: QuestionBankSubject;
  stem: string;
  options: QuestionBankPublishedOption[];
  difficulty: QuestionBankDifficulty | null;
  conceptIds: string[];
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  releasedRationale: string | null;
  contentHash: string;
  publishedAt: string;
}

/** The `question_version_secret` row — readable only through the secure DataSource (decision T6). */
export interface QuestionDeliverySecretRow {
  questionVersionId: string;
  answerKey: SecureGradingAnswerKey;
  rubric: Record<string, unknown> | null;
  unreleasedRationale: string | null;
}

/** The three artifacts derived from one QuestionVersion. */
export interface DerivedQuestionArtifacts {
  learner: LearnerQuestionArtifact;
  attemptSnapshot: AttemptServingQuestionSnapshot;
  grading: SecureGradingArtifact;
}

/** True iff `value` is a well-formed learner-safe version row (T7 / T9 / baseline rules included). */
export function isQuestionDeliveryVersionRow(value: unknown): value is QuestionDeliveryVersionRow {
  if (!isRecord(value)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (typeof value.publishSequence !== "number" || !Number.isInteger(value.publishSequence) || value.publishSequence < 1) return false;
  if (!oneOf(QUESTION_BANK_QUESTION_ORIGINS, value.origin) || !oneOf(QUESTION_BANK_SUBJECTS, value.subject)) return false;
  if (typeof value.stem !== "string" || value.stem.length === 0 || !isOptionList(value.options)) return false;
  if (!isNullableDifficulty(value.difficulty) || !isConceptIdList(value.conceptIds)) return false;
  if (!oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  if (!isReleasedRationale(value.releasedRationale, value.rationaleReleasePolicy)) return false;
  if (typeof value.contentHash !== "string" || !SHA256_HEX_RE.test(value.contentHash)) return false;
  if (typeof value.publishedAt !== "string" || !PUBLISHED_AT_RE.test(value.publishedAt)) return false;
  if (value.origin === "MIGRATION_BASELINE") return value.publishSequence === 1;
  return value.conceptIds.length > 0;
}

/**
 * Derives the three artifacts of one QuestionVersion from its learner-safe row and its secret row — the pure mirror of the
 * Spring `QuestionArtifactDeriver`. The learner artifact and the attempt snapshot are built from the learner-safe row
 * ONLY: the secret row feeds the grading artifact and nothing else, so no correctness information can reach a learner.
 *
 * @throws TypeError when the rows are malformed or inconsistent (fails closed): the secret belongs to another version,
 *   the correct option id is not one of the version's options, a released rationale outside ALWAYS, or an unreleased
 *   rationale under ALWAYS (decision T7).
 */
export function deriveQuestionArtifacts(version: QuestionDeliveryVersionRow, secret: QuestionDeliverySecretRow): DerivedQuestionArtifacts {
  if (!isQuestionDeliveryVersionRow(version)) throw new TypeError("not a valid learner-safe question version row");
  if (!isRecord(secret) || secret.questionVersionId !== version.questionVersionId) throw new TypeError("the secret row belongs to another question version");
  const correctOptionId = isRecord(secret.answerKey) ? secret.answerKey.correctOptionId : undefined;
  if (!version.options.some((o) => o.id === correctOptionId)) throw new TypeError("the answer key names no option of this version");
  if (secret.rubric !== null && !isPlainJsonObject(secret.rubric)) throw new TypeError("the rubric must be a JSON object or null");
  if (!isNullableString(secret.unreleasedRationale)) throw new TypeError("the unreleased rationale must be a string or null");
  if (version.rationaleReleasePolicy === "ALWAYS" && secret.unreleasedRationale !== null) {
    throw new TypeError("an ALWAYS version keeps no unreleased rationale (decision T7)");
  }
  const options = version.options.map((o) => ({ id: o.id, text: o.text }));
  const learner: LearnerQuestionArtifact = {
    questionVersionId: version.questionVersionId,
    subject: version.subject,
    stem: version.stem,
    options,
    difficulty: version.difficulty,
    conceptIds: [...version.conceptIds],
    releasedRationale: version.releasedRationale,
  };
  const attemptSnapshot: AttemptServingQuestionSnapshot = {
    questionVersionId: version.questionVersionId,
    questionId: version.questionId,
    publishSequence: version.publishSequence,
    contentHash: version.contentHash,
    subject: version.subject,
    stem: version.stem,
    options: options.map((o) => ({ ...o })),
    difficulty: version.difficulty,
    conceptIds: [...version.conceptIds],
    rationaleReleasePolicy: version.rationaleReleasePolicy,
  };
  const grading: SecureGradingArtifact = {
    questionVersionId: version.questionVersionId,
    contentHash: version.contentHash,
    rationaleReleasePolicy: version.rationaleReleasePolicy,
    answerKey: { correctOptionId: correctOptionId as string },
    rubric: secret.rubric === null ? null : (JSON.parse(JSON.stringify(secret.rubric)) as Record<string, unknown>),
    releasedRationale: version.releasedRationale,
    unreleasedRationale: secret.unreleasedRationale,
  };
  return { learner, attemptSnapshot, grading };
}

// ---------------------------------------------------------------------------------------------------------------------
// The KE assessment learner projection (decision D3)
// ---------------------------------------------------------------------------------------------------------------------

/** One KE edge row as the graph stores it (`edge.from_id`, `edge.to_id`, `edge.edge_type`). */
export interface KeEdgeRow {
  fromId: string;
  toId: string;
  edgeType: string;
}

const PROJECTION_KEYS = ["blockId", "blockType", "version", "stem", "options", "measuredLo", "difficulty", "edges"] as const;

function isLearnerEdgeList(value: unknown): value is KeAssessmentLearnerEdge[] {
  if (!Array.isArray(value)) return false;
  const keys: string[] = [];
  for (const e of value) {
    if (!isRecord(e) || !hasExactlyKeys(e, ["edgeType", "toId"])) return false;
    if (!oneOf(KE_ASSESSMENT_LEARNER_EDGE_TYPES, e.edgeType) || !isQuestionBankLowerUuid(e.toId)) return false;
    keys.push(`${e.edgeType}\u0000${e.toId}`);
  }
  return isStrictlyAscending(keys);
}

/** True iff `value` is a valid CLOSED KE assessment learner projection (sorted, de-duplicated learner edges only). */
export function isKeAssessmentLearnerProjection(value: unknown): value is KeAssessmentLearnerProjection {
  if (!isRecord(value) || !hasExactlyKeys(value, PROJECTION_KEYS)) return false;
  if (!isQuestionBankLowerUuid(value.blockId) || value.blockType !== KE_ASSESSMENT_LEARNER_BLOCK_TYPE) return false;
  if (typeof value.version !== "string" || !SEMVER_RE.test(value.version)) return false;
  if (typeof value.stem !== "string" || value.stem.length === 0) return false;
  const options = value.options;
  if (!Array.isArray(options) || options.length > KE_ASSESSMENT_LEARNER_MAX_OPTIONS) return false;
  if (!options.every((o) => isRecord(o) && hasExactlyKeys(o, ["text"]) && typeof o.text === "string" && o.text.length > 0)) return false;
  if (!isNullableString(value.measuredLo) || !isNullableString(value.difficulty)) return false;
  return isLearnerEdgeList(value.edges);
}

function projectionOption(raw: unknown): KeAssessmentLearnerOption {
  const text = typeof raw === "string" ? raw : isRecord(raw) ? raw.text : undefined;
  if (typeof text !== "string" || text.length === 0) throw new TypeError("an assessment option must be a non-empty string or an object with a non-empty `text`");
  return { text };
}

function optionalText(body: Record<string, unknown>, field: string): string | null {
  const v = body[field];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new TypeError(`assessment body.${field} must be a string or null`);
  return v;
}

/**
 * The learner-safe projection of one published KE block (a `KePublishedBlockBody`) and its graph edges — an ALLOW-LIST:
 * only the stem, the option texts (authored order), `measured_lo`, the difficulty and the block's OUTGOING learner edges
 * survive. `correct_answer`, `answer_rationale`, solution references, every other option member and every other body field
 * are dropped; `misconception` edges (and any other non-learner type) are dropped. Pure mirror of the Spring
 * `AssessmentDeliveryProjection`.
 *
 * @throws TypeError when the block is not a publishable-to-learners `assessment` block (another kind or type, a missing /
 *   empty stem, malformed options, a non-string `measured_lo` / `difficulty`, a malformed id or version, a malformed edge)
 */
export function projectKeAssessmentForLearner(block: unknown, edges: readonly KeEdgeRow[]): KeAssessmentLearnerProjection {
  if (!isRecord(block) || block.kind !== "block") throw new TypeError("not a published KE block");
  if (block.type !== KE_ASSESSMENT_LEARNER_BLOCK_TYPE) throw new TypeError("only an `assessment` block has a learner projection");
  if (!isQuestionBankLowerUuid(block.artifactId)) throw new TypeError("block.artifactId must be a lowercase UUID");
  if (typeof block.version !== "string" || !SEMVER_RE.test(block.version)) throw new TypeError("block.version must be a semver");
  const body = block.body;
  if (!isRecord(body)) throw new TypeError("an assessment body must be an object");
  if (typeof body.stem !== "string" || body.stem.length === 0) throw new TypeError("an assessment body needs a non-empty stem");
  const rawOptions = body.options ?? [];
  if (!Array.isArray(rawOptions) || rawOptions.length > KE_ASSESSMENT_LEARNER_MAX_OPTIONS) throw new TypeError("assessment body.options must be an array of at most 11 options");
  const options = rawOptions.map(projectionOption);
  const measuredLo = optionalText(body, "measured_lo");
  const difficulty = optionalText(body, "difficulty");
  const kept = new Map<string, KeAssessmentLearnerEdge>();
  for (const e of edges) {
    if (!isRecord(e) || !isQuestionBankLowerUuid(e.fromId) || !isQuestionBankLowerUuid(e.toId) || typeof e.edgeType !== "string") {
      throw new TypeError("a KE edge needs lowercase from / to ids and a type");
    }
    if (e.fromId !== block.artifactId || !oneOf(KE_ASSESSMENT_LEARNER_EDGE_TYPES, e.edgeType)) continue;
    kept.set(`${e.edgeType}\u0000${e.toId}`, { edgeType: e.edgeType, toId: e.toId });
  }
  const sortedEdges = [...kept.entries()].sort(([a], [b]) => keCompareUtf16(a, b)).map(([, e]) => e);
  return {
    blockId: block.artifactId,
    blockType: KE_ASSESSMENT_LEARNER_BLOCK_TYPE,
    version: block.version,
    stem: body.stem,
    options,
    measuredLo,
    difficulty,
    edges: sortedEdges,
  };
}
