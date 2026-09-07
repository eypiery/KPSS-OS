/**
 * @fileoverview Canonical runtime validation for the `study.session.completed`
 * v2 concrete event (MIGRATION_ROADMAP §M9.3, contract
 * `contracts/schema/events/study-session-completed.v2.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is
 * kept byte-for-byte equivalent to the RESOLVED v2 schema and parity-locked in
 * `src/__tests__/neutral-contracts.test.ts` (same pattern as `trace.ts`
 * `isValidTracestate` ↔ `scalars.v1.json#/$defs/Tracestate`).
 *
 * Why a hand-written predicate: the M9.3 Progress relay/materializer runs inside
 * `@kpss/progress-api`, which has no `ajv` dependency. `@kpss/contracts` is
 * already a Progress dependency and this keeps concrete-event validation
 * canonical + reusable (the later Wave-1 consumer uses the same function).
 *
 * NOT here: any transport, the outbox relay, a broker client, or a
 * `domain_outbox` schema change.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";

/** The semantic event type — identical across v1 and v2 (§C12.1). */
export const STUDY_SESSION_COMPLETED_EVENT_TYPE = "study.session.completed" as const;

/** The v2 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const STUDY_SESSION_COMPLETED_V2_CONTRACT_MAJOR = 2 as const;

/** The concrete envelope version a NEW v2 producer stamps. Callers never choose it. */
export const STUDY_SESSION_COMPLETED_V2_EVENT_VERSION = "2.0.0" as const;

/**
 * `StudySessionCurriculumKeyV2` wire domain — a bounded lowercase slug. This is
 * the STABLE cross-runtime identity domain, NOT a canonical-membership check
 * (the application validates `@kpss/curriculum` membership upstream).
 */
const CURRICULUM_KEY_RE = /^[a-z][a-z0-9_-]*$/;
const CURRICULUM_KEY_MAX_LENGTH = 128;

/** RFC 4122 shape — matches the shared `Uuid` scalar `pattern`. */
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** The v2 envelope-version domain: MAJOR exactly `2` (matches `^2\.\d+\.\d+$`). */
const V2_ENVELOPE_VERSION_RE = /^2\.\d+\.\d+$/;

/** The v2 payload shape (generated `StudySessionCompletedV2Payload`). */
export interface StudySessionCompletedV2Payload {
  studySessionId: string;
  userId: string;
  subjectId: string;
  topicId: string;
}

/** A concrete `study.session.completed` v2 event: the strict enriched envelope narrowed to v2. */
export type StudySessionCompletedV2Event = EnrichedEventEnvelope<StudySessionCompletedV2Payload> & {
  type: typeof STUDY_SESSION_COMPLETED_EVENT_TYPE;
  payload: StudySessionCompletedV2Payload;
};

/** True iff `value` is within the `StudySessionCurriculumKeyV2` wire domain. */
export function isStudySessionCurriculumKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= CURRICULUM_KEY_MAX_LENGTH &&
    CURRICULUM_KEY_RE.test(value)
  );
}

/** True iff `value` is a valid `StudySessionCompletedV2Payload` (all four ids required). */
export function isStudySessionCompletedV2Payload(value: unknown): value is StudySessionCompletedV2Payload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  if (typeof p.studySessionId !== "string" || !UUID_RE.test(p.studySessionId)) return false;
  if (typeof p.userId !== "string" || !UUID_RE.test(p.userId)) return false;
  if (!isStudySessionCurriculumKey(p.subjectId)) return false;
  if (!isStudySessionCurriculumKey(p.topicId)) return false;
  return true;
}

/**
 * STRICT validation of a concrete `study.session.completed` v2 event against the
 * RESOLVED v2 schema domain: it must be a valid M9.2 {@link isEnrichedEventEnvelope}
 * (strict correlationId, causation key, aggregate identity, no self-causation),
 * its `type` must be exactly `study.session.completed`, its `version` MAJOR must
 * be `2`, and its `payload` must be a valid {@link isStudySessionCompletedV2Payload}.
 *
 * This is what the Progress materializer runs before an event enters the outbox,
 * and what the relay/consumer run before publishing/handling — no event enters
 * transport merely because the TypeScript type compiled.
 */
export function validateStudySessionCompletedV2Event(
  event: unknown,
): event is StudySessionCompletedV2Event {
  if (!isEnrichedEventEnvelope<StudySessionCompletedV2Payload>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== STUDY_SESSION_COMPLETED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V2_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (!isStudySessionCompletedV2Payload(e.payload)) return false;
  return true;
}
