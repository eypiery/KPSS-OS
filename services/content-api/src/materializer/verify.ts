/**
 * W6-M — verification of one owner answer against the backbone event that announced it (WAVE6_EXECUTION_BRIEF §2 T5, T9;
 * §1 C24; Risk 3). Pure: no I/O. A failure here is an INCIDENT for the materializer (nothing written, no cursor advance).
 *
 * KE (`knowledgeEngine.getContentVersionDelivery` v1 → `ke_content_version` artifact, public):
 *   - the response is a valid CLOSED W6-C response (`isKeGetContentVersionDeliveryResponse`; `ke-delivery-v1`);
 *   - its identity equals the event payload (`contentVersionId`, `artifactKind`, `artifactId`, `publishSequence`);
 *   - its SOURCE `contentHash` equals the event payload's `contentHash`;
 *   - `deliveryHash` = sha256(JCS(`deliveryBody`)) is RECOMPUTED here;
 *   - leak scan clean: the learner answer-key ban (`findForbiddenLearnerKeys`) and the `LEAK-CANARY` sentinel scan over the
 *     whole artifact body.
 * QB (`questionBank.getLearnerQuestionArtifact` v1 → `learner_question` artifact, SECURE, D-W6-13):
 *   - a valid CLOSED W6-C response whose identity equals the event (`questionVersionId`, `questionId`, `publishSequence`,
 *     `rationaleReleasePolicy`);
 *   - `contentHash` equals the event's AND equals sha256(JCS(rebuilt `QuestionBankPublishedQuestionBody`)) (C24: Node never
 *     derives question artifacts, it rebuilds the published body from the learner artifact and checks the hash);
 *   - the same leak scan (a learner artifact carries no answer key).
 * The artifact body stored is the owner response VERBATIM (content-delivery.v1: `KeContentVersionDeliveryArtifact` /
 * `LearnerQuestionDeliveryArtifact` = the query responses), keyed by sha256(JCS(body)) (T2).
 */

import { createHash } from "node:crypto";
import {
  findForbiddenLearnerKeys,
  isKeGetContentVersionDeliveryResponse,
  isQuestionBankGetLearnerQuestionArtifactResponse,
  keCanonicalJson,
  keDeliveryHashInput,
  rebuildQuestionBankPublishedQuestionBody,
} from "@kpss/contracts";
import type { PublishedKeContentVersion, PublishedQuestionVersion } from "./platform-backbone-reader.js";

/** The synthetic leak-canary marker (mirror of `KE_DELIVERY_SENTINEL_MARKER` / Spring `DeliveryScan.SENTINEL_MARKER`). */
export const MATERIALIZER_SENTINEL_MARKER = "LEAK-CANARY" as const;
const SENTINEL_RE = /LEAK-CANARY/i;

export type VerifyFailureKind =
  | "RESPONSE_INVALID"
  | "IDENTITY_MISMATCH"
  | "CONTENT_HASH_MISMATCH"
  | "DELIVERY_HASH_MISMATCH"
  | "LEAK_SCAN_HIT";

export interface VerifiedArtifact {
  readonly ok: true;
  /** The verbatim owner response (the artifact body). */
  readonly body: unknown;
  /** RFC 8785 canonical text of `body` (the artifact file bytes). */
  readonly canonicalText: string;
  /** sha256(canonicalText). */
  readonly artifactKey: string;
  /** For a KE page: the block ContentVersion ids its `resolvedBlocks` name (closure rule, T5); `[]` otherwise. */
  readonly requiredContentVersionIds: readonly string[];
}

export interface VerifyFailure {
  readonly ok: false;
  readonly failure: VerifyFailureKind;
  /** Field names / JSON paths only — never a value. */
  readonly detail: string;
}

export type VerifyResult = VerifiedArtifact | VerifyFailure;

const sha256Hex = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** Every leak-scan hit (forbidden learner keys, then `LEAK-CANARY` member names / string values) as JSON paths. */
export function scanForLeaks(value: unknown): string[] {
  const hits = findForbiddenLearnerKeys(value).map((p) => `FORBIDDEN_KEY ${p}`);
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
    } else if (node !== null && typeof node === "object") {
      for (const [key, child] of Object.entries(node)) {
        if (SENTINEL_RE.test(key)) hits.push(`SENTINEL ${where}.${key}`);
        walk(child, `${where}.${key}`);
      }
    } else if (typeof node === "string" && SENTINEL_RE.test(node)) {
      hits.push(`SENTINEL ${where}`);
    }
  };
  walk(value, "$");
  return hits;
}

function fail(failure: VerifyFailureKind, detail: string): VerifyFailure {
  return { ok: false, failure, detail: detail.slice(0, 400) };
}

function finish(body: unknown, requiredContentVersionIds: readonly string[]): VerifyResult {
  const leaks = scanForLeaks(body);
  if (leaks.length > 0) return fail("LEAK_SCAN_HIT", leaks.slice(0, 10).join(", "));
  const canonicalText = keCanonicalJson(body);
  return { ok: true, body, canonicalText, artifactKey: sha256Hex(canonicalText), requiredContentVersionIds };
}

/** Verifies a KE delivery response for its `knowledge_engine.content_version.published` event. */
export function verifyKeContentVersionDelivery(event: PublishedKeContentVersion, body: unknown): VerifyResult {
  if (!isKeGetContentVersionDeliveryResponse(body)) return fail("RESPONSE_INVALID", "not a valid knowledgeEngine.getContentVersionDelivery v1 response");
  const payload = event.envelope.payload;
  const mismatched = [
    body.contentVersionId !== payload.contentVersionId ? "contentVersionId" : null,
    body.artifactKind !== payload.artifactKind ? "artifactKind" : null,
    body.artifactId !== payload.artifactId ? "artifactId" : null,
    body.publishSequence !== payload.publishSequence ? "publishSequence" : null,
  ].filter((f): f is string => f !== null);
  if (mismatched.length > 0) return fail("IDENTITY_MISMATCH", mismatched.join(","));
  if (body.contentHash !== payload.contentHash) return fail("CONTENT_HASH_MISMATCH", "contentHash differs from the event payload");
  if (sha256Hex(keDeliveryHashInput(body.deliveryBody)) !== body.deliveryHash) {
    return fail("DELIVERY_HASH_MISMATCH", "deliveryHash does not recompute from deliveryBody");
  }
  return finish(body, body.artifactKind === "page" ? body.resolvedBlocks.map((b) => b.contentVersionId) : []);
}

/** Verifies a QB learner-artifact response for its `question_bank.question_version.published` event. */
export function verifyLearnerQuestionArtifact(event: PublishedQuestionVersion, body: unknown): VerifyResult {
  if (!isQuestionBankGetLearnerQuestionArtifactResponse(body)) return fail("RESPONSE_INVALID", "not a valid questionBank.getLearnerQuestionArtifact v1 response");
  const payload = event.envelope.payload;
  const mismatched = [
    body.questionVersionId !== payload.questionVersionId ? "questionVersionId" : null,
    body.questionId !== payload.questionId ? "questionId" : null,
    body.publishSequence !== payload.publishSequence ? "publishSequence" : null,
    body.rationaleReleasePolicy !== payload.rationaleReleasePolicy ? "rationaleReleasePolicy" : null,
  ].filter((f): f is string => f !== null);
  if (mismatched.length > 0) return fail("IDENTITY_MISMATCH", mismatched.join(","));
  if (body.contentHash !== payload.contentHash) return fail("CONTENT_HASH_MISMATCH", "contentHash differs from the event payload");
  if (sha256Hex(keCanonicalJson(rebuildQuestionBankPublishedQuestionBody(body))) !== payload.contentHash) {
    return fail("CONTENT_HASH_MISMATCH", "the rebuilt QuestionBankPublishedQuestionBody does not hash to contentHash");
  }
  return finish(body, []);
}
