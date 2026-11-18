/**
 * @fileoverview Canonical runtime surface of the W8-C `planner.task.state.changed` v1 fact
 * (`contracts/schema/events/planner-task-state-changed.v1.json`; WAVE8_EXECUTION_BRIEF §2 T4, T6, T10, T11, T19, T22,
 * C19, §4 "W8-C").
 *
 * The full-row state of ONE `tasks` row of a learner after a legacy Planner write, on the shared `learner_planner_facts`
 * stream, plus the RECORDED decision inputs that make a replay inside the Planner stream alone exact:
 *  - `carryInput` — only on the SOURCE-task fact of a carry (`cause: "carryover"`, the row legacy marked `devredildi`);
 *  - `reconcileInput` — exactly on a `reconciled` fact;
 *  - both `null` otherwise, including every `rest_day` fact (C19: the rest-day move reads no progress total).
 * The three couplings JSON Schema can see (topic key vs. oversize digest, carry input vs. cause, reconcile input vs.
 * cause) are enforced by the schema (`dependentSchemas`) and by {@link isPlannerTaskStateChangedPayload}.
 * Parity-locked in `src/__tests__/planner-task-state-changed-contract.test.ts` and `neutral-parity.ts`.
 */

import {
  hasLearningExactKeys,
  isLearningLegacyKey128OrNull,
  isLearningLegacySmallint,
  isLearningLegacySmallintOrNull,
  isLearningLegacyTimestamp,
  isLearningLegacyTimestampOrNull,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  isTextDigest,
  isTextDigestOrNull,
} from "./learning-text-digest.js";
import {
  isPlannerFactCause,
  isPlannerFactEnvelope,
  isPlannerLegacyCode32,
  isPlannerRowSha256,
  type PlannerFactCause,
  type PlannerFactEvent,
} from "./planner-program-day-state-changed-events.js";
import { computePlannerTaskRowSha256, plannerTaskRowStateOf, type PlannerTaskRowState } from "./planner-row-digest.js";

export const PLANNER_TASK_STATE_CHANGED_EVENT_TYPE = "planner.task.state.changed" as const;
export const PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS = [
  "userId",
  "taskId",
  "programDayId",
  "cause",
  "subjectKey",
  "topicKey",
  "topicKeyOversize",
  "type",
  "title",
  "targetQuestions",
  "status",
  "carriedFromTaskId",
  "carryCount",
  "sortOrder",
  "completedAt",
  "cancelNote",
  "createdAt",
  "updatedAt",
  "rowSha256",
  "carryInput",
  "reconcileInput",
] as const;
export const PLANNER_TASK_CARRY_INPUT_FIELDS = ["completedQuestions", "carryCountBefore", "targetQuestionsBefore"] as const;
export const PLANNER_TASK_RECONCILE_INPUT_FIELDS = ["progressTotal"] as const;

/** The inputs `decideTaskCarry` really used for a carried source task (T4, T10). */
export interface PlannerTaskCarryInput {
  /** `questionCounts.get(id) ?? 0` — the value legacy used. */
  completedQuestions: number;
  /** The source's `carry_count` before the write. */
  carryCountBefore: number;
  /** The source's `target_questions` before the write. */
  targetQuestionsBefore: number | null;
}

/** The input the reconcile decision really used (T4, T10). */
export interface PlannerTaskReconcileInput {
  /** `counts.get(id) ?? 0`. */
  progressTotal: number;
}

/** The CLOSED payload: the complete `tasks` row state, the writer, the row digest and the recorded inputs. */
export interface PlannerTaskStateChangedPayload extends PlannerTaskRowState {
  cause: PlannerFactCause;
  rowSha256: string;
  carryInput: PlannerTaskCarryInput | null;
  reconcileInput: PlannerTaskReconcileInput | null;
}

export type PlannerTaskStateChangedEvent = PlannerFactEvent<typeof PLANNER_TASK_STATE_CHANGED_EVENT_TYPE, PlannerTaskStateChangedPayload>;

function isSafeInteger(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v);
}

export function isPlannerTaskCarryInput(v: unknown): v is PlannerTaskCarryInput {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, PLANNER_TASK_CARRY_INPUT_FIELDS) &&
    isSafeInteger(v.completedQuestions) &&
    isLearningLegacySmallint(v.carryCountBefore) &&
    isLearningLegacySmallintOrNull(v.targetQuestionsBefore)
  );
}

export function isPlannerTaskReconcileInput(v: unknown): v is PlannerTaskReconcileInput {
  return isLearningRecord(v) && hasLearningExactKeys(v, PLANNER_TASK_RECONCILE_INPUT_FIELDS) && isSafeInteger(v.progressTotal);
}

export function isPlannerTaskStateChangedPayload(v: unknown): v is PlannerTaskStateChangedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, PLANNER_TASK_STATE_CHANGED_PAYLOAD_FIELDS)) return false;
  const shape =
    isLearningUuid(v.userId) &&
    isLearningUuid(v.taskId) &&
    isLearningUuid(v.programDayId) &&
    isPlannerFactCause(v.cause) &&
    isLearningLegacyKey128OrNull(v.subjectKey) &&
    isLearningLegacyKey128OrNull(v.topicKey) &&
    isTextDigestOrNull(v.topicKeyOversize) &&
    isPlannerLegacyCode32(v.type) &&
    isTextDigest(v.title) &&
    isLearningLegacySmallintOrNull(v.targetQuestions) &&
    isPlannerLegacyCode32(v.status) &&
    isLearningUuidOrNull(v.carriedFromTaskId) &&
    isLearningLegacySmallint(v.carryCount) &&
    isLearningLegacySmallint(v.sortOrder) &&
    isLearningLegacyTimestampOrNull(v.completedAt) &&
    isTextDigestOrNull(v.cancelNote) &&
    isLearningLegacyTimestamp(v.createdAt) &&
    isLearningLegacyTimestamp(v.updatedAt) &&
    isPlannerRowSha256(v.rowSha256) &&
    (v.carryInput === null || isPlannerTaskCarryInput(v.carryInput)) &&
    (v.reconcileInput === null || isPlannerTaskReconcileInput(v.reconcileInput));
  if (!shape) return false;
  // (1) the inline topic key and its oversize digest are never both present
  if (v.topicKey !== null && v.topicKeyOversize !== null) return false;
  // (2) only a carryover fact may record a carry input
  if (v.cause !== "carryover" && v.carryInput !== null) return false;
  // (3) a reconciled fact records its reconcile input, no other fact does
  return (v.cause === "reconciled") === (v.reconcileInput !== null);
}

/** STRICT validation of a concrete `planner.task.state.changed` v1 event (strict enriched envelope + closed payload). */
export function validatePlannerTaskStateChangedEvent(event: unknown): event is PlannerTaskStateChangedEvent {
  return isPlannerFactEnvelope(event, PLANNER_TASK_STATE_CHANGED_EVENT_TYPE) && isPlannerTaskStateChangedPayload(event.payload);
}

/** The cross-field digest rule (T6): `rowSha256` equals the digest recomputed over the payload's row state. */
export function hasPlannerTaskFactRowDigest(payload: PlannerTaskStateChangedPayload): boolean {
  return payload.rowSha256 === computePlannerTaskRowSha256(plannerTaskRowStateOf(payload as PlannerTaskStateChangedPayload & Record<string, unknown>));
}
