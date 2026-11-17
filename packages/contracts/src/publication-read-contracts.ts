/**
 * @fileoverview Node RUNTIME counterpart of the two W6-C owner-fetch publication read contracts (WAVE6_EXECUTION_BRIEF
 * §4 "W6-C" / "W6-S" / "W6-T"; §1 C3 / C6 / C7 / C24 / C25; §2 T3 / T5 / T9; D-W6-2 / D-W6-13):
 *   - `knowledgeEngine.getContentVersionDelivery` v1 (`contracts/schema/queries/knowledge-engine.get-content-version-delivery.v1.json`)
 *     with its body vocabulary `contracts/schema/shared/knowledge-engine-delivery.v1.json` (`ke-delivery-v1`);
 *   - `questionBank.getLearnerQuestionArtifact` v1 (`contracts/schema/queries/question-bank.get-learner-question-artifact.v1.json`).
 *
 * Both are internal GET routes on Spring platform-app, OFF by default, whose only allowlisted caller is `content-api`
 * (the materializer, W6-M). The TypeScript SHAPES are the generated ones (re-exported here). This module adds:
 *   - the route paths, the caller id and the failure-code vocabularies (pinned to the schema by the contract test);
 *   - strict response predicates, parity-locked to Ajv and the goldens in `src/__tests__/publication-read-contracts.test.ts`,
 *     stricter than JSON Schema where it cannot express a rule (`artifactKind` selects the delivery-body shape and equals a
 *     verbatim body's `kind` / `artifactId`; `resolvedBlocks` equals a page's `deliveryBody.blocks` and is `[]` otherwise;
 *     page positions are 0, 1, 2, …; the learner artifact echoes the version id and its released rationale obeys T7);
 *   - `rebuildQuestionBankPublishedQuestionBody`: the C24 verification input (Node never derives question artifacts, it
 *     rebuilds the published body from the learner artifact and checks its content hash) and `keDeliveryHashInput`, the
 *     RFC 8785 bytes `deliveryHash` covers. Hashing itself is the caller's (this package has no `node:` import).
 */

import type {
  KeContentVersionDeliveryFailureCode,
  KeDeliveryBlockBody,
  KeDeliveryBody,
  KeDeliveryPageBody,
  KeDeliveryProjectionVersion,
  KeDeliveryResolvedBlock,
  KeGetContentVersionDeliveryRequest,
  KeGetContentVersionDeliveryResponse,
  QuestionBankGetLearnerQuestionArtifactRequest,
  QuestionBankGetLearnerQuestionArtifactResponse,
  QuestionBankLearnerQuestionArtifactFailureCode,
  QuestionBankPublishedQuestionBody,
} from "./generated/index.js";
import { keCanonicalJson } from "./knowledge-engine-canonical-json.js";
import {
  KE_ARTIFACT_KINDS,
  KE_RESOLUTION_MODES,
  isKeLowerUuid,
  isKePublishedConceptBody,
  isKePublishedFactNodeBody,
  isKeSemver,
  isKeSha256Hex,
} from "./knowledge-engine-contracts.js";
import { QUESTION_BANK_RATIONALE_RELEASE_POLICIES, isQuestionBankLowerUuid } from "./question-bank-contracts.js";
import { isLearnerQuestionArtifact } from "./question-delivery.js";

export type {
  KeContentVersionDeliveryFailureCode,
  KeDeliveryBlockBody,
  KeDeliveryBody,
  KeDeliveryPageBody,
  KeDeliveryProjectionVersion,
  KeDeliveryResolvedBlock,
  KeGetContentVersionDeliveryRequest,
  KeGetContentVersionDeliveryResponse,
  QuestionBankGetLearnerQuestionArtifactRequest,
  QuestionBankGetLearnerQuestionArtifactResponse,
  QuestionBankLearnerQuestionArtifactFailureCode,
};

// ---------------------------------------------------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------------------------------------------------

/** The Wave 6 KE delivery projection version (schema `KeDeliveryProjectionVersion`, T9). */
export const KE_CONTENT_VERSION_DELIVERY_PROJECTION_VERSION = "ke-delivery-v1" as const satisfies KeDeliveryProjectionVersion;
export const KE_CONTENT_VERSION_DELIVERY_FAILURE_CODES = ["NOT_FOUND", "NOT_DELIVERABLE", "INTEGRITY_FAILURE", "FORBIDDEN"] as const satisfies readonly KeContentVersionDeliveryFailureCode[];
export const QUESTION_BANK_LEARNER_ARTIFACT_FAILURE_CODES = ["NOT_FOUND", "FORBIDDEN"] as const satisfies readonly QuestionBankLearnerQuestionArtifactFailureCode[];
/** The only Stage-1 caller allowlisted on both owner routes (T3 / T10). */
export const PUBLICATION_READ_CALLER = "content-api" as const;
/** The platform-app property that registers the KE delivery route (default off). */
export const KE_CONTENT_VERSION_DELIVERY_ROUTE_PROPERTY = "kpss.platform.knowledgeengine.delivery-route.enabled" as const;
/** The platform-app property that registers the QB learner-artifact route (default off). */
export const QUESTION_BANK_LEARNER_ARTIFACT_ROUTE_PROPERTY = "kpss.platform.questionbank.learner-artifact-route.enabled" as const;

/** `GET` path of knowledgeEngine.getContentVersionDelivery for one id (W6-S). Throws on a non-canonical id. */
export function keContentVersionDeliveryPath(contentVersionId: string): string {
  if (!isKeLowerUuid(contentVersionId)) throw new TypeError("contentVersionId must be a lowercase UUID");
  return `/v1/internal/knowledge-engine/content-versions/${contentVersionId}/delivery`;
}

/** `GET` path of questionBank.getLearnerQuestionArtifact for one id (W6-T). Throws on a non-canonical id. */
export function questionBankLearnerArtifactPath(questionVersionId: string): string {
  if (!isQuestionBankLowerUuid(questionVersionId)) throw new TypeError("questionVersionId must be a lowercase UUID");
  return `/v1/internal/question-bank/question-versions/${questionVersionId}/learner-artifact`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------------------------------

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

const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1;

// ---------------------------------------------------------------------------------------------------------------------
// knowledgeEngine.getContentVersionDelivery
// ---------------------------------------------------------------------------------------------------------------------

const RESOLVED_BLOCK_FIELDS = ["blockId", "blockVersion", "resolutionMode", "contentVersionId", "position"] as const;

/** True iff `value` is one CLOSED resolved page block. */
export function isKeDeliveryResolvedBlock(value: unknown): value is KeDeliveryResolvedBlock {
  return (
    isRecord(value) &&
    hasExactlyKeys(value, RESOLVED_BLOCK_FIELDS) &&
    isKeLowerUuid(value.blockId) &&
    isKeSemver(value.blockVersion) &&
    oneOf(KE_RESOLUTION_MODES, value.resolutionMode) &&
    isKeLowerUuid(value.contentVersionId) &&
    typeof value.position === "number" &&
    Number.isInteger(value.position) &&
    value.position >= 0
  );
}

/** True iff `value` is a resolved-block list whose positions are exactly 0, 1, 2, … (composition order). */
function isResolvedBlockList(value: unknown): value is KeDeliveryResolvedBlock[] {
  return Array.isArray(value) && value.every((b, i) => isKeDeliveryResolvedBlock(b) && b.position === i);
}

/** True iff `value` is a CLOSED block delivery body `{type, body}`. */
export function isKeDeliveryBlockBody(value: unknown): value is KeDeliveryBlockBody {
  return isRecord(value) && hasExactlyKeys(value, ["type", "body"]) && typeof value.type === "string" && value.type.length > 0;
}

/** True iff `value` is a CLOSED page delivery body `{blocks}`. */
export function isKeDeliveryPageBody(value: unknown): value is KeDeliveryPageBody {
  return isRecord(value) && hasExactlyKeys(value, ["blocks"]) && isResolvedBlockList(value.blocks);
}

export const KE_CONTENT_VERSION_DELIVERY_RESPONSE_FIELDS = [
  "contentVersionId",
  "artifactKind",
  "artifactId",
  "publishSequence",
  "contentHash",
  "deliveryProjectionVersion",
  "deliveryBody",
  "deliveryHash",
  "resolvedBlocks",
] as const;

/**
 * True iff `value` is a valid CLOSED KE delivery response: the delivery body has the shape `artifactKind` selects (a
 * verbatim concept / fact_node body whose `kind` and `artifactId` match, a `{type, body}` block or a `{blocks}` page) and
 * `resolvedBlocks` is the page's `deliveryBody.blocks` (or `[]` for every other kind). It does NOT recompute
 * `deliveryHash` (no hashing here): a consumer hashes `keDeliveryHashInput(response.deliveryBody)` and compares (T5).
 */
export function isKeGetContentVersionDeliveryResponse(value: unknown): value is KeGetContentVersionDeliveryResponse {
  if (!isRecord(value) || !hasExactlyKeys(value, KE_CONTENT_VERSION_DELIVERY_RESPONSE_FIELDS)) return false;
  if (!isKeLowerUuid(value.contentVersionId) || !oneOf(KE_ARTIFACT_KINDS, value.artifactKind) || !isKeLowerUuid(value.artifactId)) return false;
  if (!isPositiveInt(value.publishSequence) || !isKeSha256Hex(value.contentHash) || !isKeSha256Hex(value.deliveryHash)) return false;
  if (value.deliveryProjectionVersion !== KE_CONTENT_VERSION_DELIVERY_PROJECTION_VERSION) return false;
  if (!isResolvedBlockList(value.resolvedBlocks)) return false;
  const body = value.deliveryBody;
  switch (value.artifactKind) {
    case "concept":
      return isKePublishedConceptBody(body) && body.artifactId === value.artifactId && value.resolvedBlocks.length === 0;
    case "fact_node":
      return isKePublishedFactNodeBody(body) && body.artifactId === value.artifactId && value.resolvedBlocks.length === 0;
    case "block":
      return isKeDeliveryBlockBody(body) && value.resolvedBlocks.length === 0;
    case "page":
      return isKeDeliveryPageBody(body) && keCanonicalJson(body.blocks) === keCanonicalJson(value.resolvedBlocks);
    default:
      return false;
  }
}

/** True iff `value` is a valid CLOSED KE delivery request. */
export function isKeGetContentVersionDeliveryRequest(value: unknown): value is KeGetContentVersionDeliveryRequest {
  return isRecord(value) && hasExactlyKeys(value, ["contentVersionId"]) && isKeLowerUuid(value.contentVersionId);
}

/** The RFC 8785 canonical JSON text `deliveryHash` covers: lowercase hex sha256 of its UTF-8 bytes (T2 / T5). */
export function keDeliveryHashInput(deliveryBody: unknown): string {
  return keCanonicalJson(deliveryBody);
}

// ---------------------------------------------------------------------------------------------------------------------
// questionBank.getLearnerQuestionArtifact
// ---------------------------------------------------------------------------------------------------------------------

export const QUESTION_BANK_LEARNER_ARTIFACT_RESPONSE_FIELDS = ["questionVersionId", "questionId", "publishSequence", "rationaleReleasePolicy", "contentHash", "artifact"] as const;

/**
 * True iff `value` is a valid CLOSED learner-artifact response: the artifact is a valid closed `LearnerQuestionArtifact`
 * for the same version, and a released rationale exists only under the ALWAYS policy (decision T7). It does NOT verify
 * the content hash: a consumer hashes `keCanonicalJson(rebuildQuestionBankPublishedQuestionBody(response))` (C24).
 */
export function isQuestionBankGetLearnerQuestionArtifactResponse(value: unknown): value is QuestionBankGetLearnerQuestionArtifactResponse {
  if (!isRecord(value) || !hasExactlyKeys(value, QUESTION_BANK_LEARNER_ARTIFACT_RESPONSE_FIELDS)) return false;
  if (!isQuestionBankLowerUuid(value.questionVersionId) || !isQuestionBankLowerUuid(value.questionId)) return false;
  if (!isPositiveInt(value.publishSequence) || !oneOf(QUESTION_BANK_RATIONALE_RELEASE_POLICIES, value.rationaleReleasePolicy)) return false;
  if (!isKeSha256Hex(value.contentHash) || !isLearnerQuestionArtifact(value.artifact)) return false;
  if (value.artifact.questionVersionId !== value.questionVersionId) return false;
  return value.artifact.releasedRationale === null || value.rationaleReleasePolicy === "ALWAYS";
}

/** True iff `value` is a valid CLOSED learner-artifact request. */
export function isQuestionBankGetLearnerQuestionArtifactRequest(value: unknown): value is QuestionBankGetLearnerQuestionArtifactRequest {
  return isRecord(value) && hasExactlyKeys(value, ["questionVersionId"]) && isQuestionBankLowerUuid(value.questionVersionId);
}

/**
 * Rebuilds the `QuestionBankPublishedQuestionBody` whose sha256(JCS) is the version `contentHash` from a learner-artifact
 * response (C24). Copies, never aliases.
 */
export function rebuildQuestionBankPublishedQuestionBody(response: QuestionBankGetLearnerQuestionArtifactResponse): QuestionBankPublishedQuestionBody {
  const a = response.artifact;
  return {
    questionId: response.questionId,
    subject: a.subject,
    stem: a.stem,
    options: a.options.map((o) => ({ id: o.id, text: o.text })),
    difficulty: a.difficulty,
    conceptIds: [...a.conceptIds],
    rationaleReleasePolicy: response.rationaleReleasePolicy,
    releasedRationale: a.releasedRationale,
  };
}
