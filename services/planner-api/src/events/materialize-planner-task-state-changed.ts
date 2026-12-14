/**
 * @fileoverview The ONE planner-api boundary that materializes a `planner.task.state.changed` v1 fact (W8-P; contract
 * `contracts/schema/events/planner-task-state-changed.v1.json`, WAVE8_EXECUTION_BRIEF §2 T4, T6, C19).
 *
 * The FULL `tasks` row state (every legacy column in its T22 form, free text as a `TextDigest`, an oversize topic key
 * as its digest) of ONE row a legacy write really wrote, on the learner's `learner_planner_facts` stream, plus the
 * writer (`cause`), the row digest and the RECORDED decision inputs:
 *  - `carryInput` only on the SOURCE-task fact of a carry (`carryover`, the row legacy marked `devredildi`);
 *  - `reconcileInput` exactly on a `reconciled` fact;
 *  - both `null` otherwise, including every `rest_day` fact (C19: the rest-day move reads no progress total).
 * Called inside the authoritative transaction AFTER the fact sequence was allocated there.
 */

import {
  computePlannerTaskRowSha256,
  hasPlannerFactAggregateIdentity,
  hasPlannerTaskFactRowDigest,
  PLANNER_FACT_MAX_SERIALIZED_BYTES,
  PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
  validatePlannerTaskStateChangedEvent,
  type PlannerFactCause,
  type PlannerTaskCarryInput,
  type PlannerTaskReconcileInput,
  type PlannerTaskRowState,
  type PlannerTaskStateChangedEvent,
  type PlannerTaskStateChangedPayload,
  type TextDigest,
} from "@kpss/contracts";
import type { PlannerEventContext } from "./event-write-context.js";
import { buildPlannerFactEnvelope } from "./planner-fact-stream.js";

/** What the task materializer needs beyond the row state. */
export interface PlannerTaskFactFacts {
  readonly streamSequence: number;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly cause: PlannerFactCause;
  readonly carryInput: PlannerTaskCarryInput | null;
  readonly reconcileInput: PlannerTaskReconcileInput | null;
}

function digestCopy(d: TextDigest | null): TextDigest | null {
  return d === null ? null : { sha256: d.sha256, length: d.length };
}

/** The declared row state, copied field by field (no stray property can reach the closed payload). */
function declaredRowState(s: PlannerTaskRowState): PlannerTaskRowState {
  return {
    userId: s.userId,
    taskId: s.taskId,
    programDayId: s.programDayId,
    subjectKey: s.subjectKey,
    topicKey: s.topicKey,
    topicKeyOversize: digestCopy(s.topicKeyOversize),
    type: s.type,
    title: { sha256: s.title.sha256, length: s.title.length },
    targetQuestions: s.targetQuestions,
    status: s.status,
    carriedFromTaskId: s.carriedFromTaskId,
    carryCount: s.carryCount,
    sortOrder: s.sortOrder,
    completedAt: s.completedAt,
    cancelNote: digestCopy(s.cancelNote),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

/** Build + validate the final `planner.task.state.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializePlannerTaskStateChangedV1(
  facts: PlannerTaskFactFacts,
  rowState: PlannerTaskRowState,
  context: PlannerEventContext,
): PlannerTaskStateChangedEvent {
  const state = declaredRowState(rowState);
  const payload: PlannerTaskStateChangedPayload = {
    ...state,
    cause: facts.cause,
    rowSha256: computePlannerTaskRowSha256(state),
    carryInput:
      facts.carryInput === null
        ? null
        : {
            completedQuestions: facts.carryInput.completedQuestions,
            carryCountBefore: facts.carryInput.carryCountBefore,
            targetQuestionsBefore: facts.carryInput.targetQuestionsBefore,
          },
    reconcileInput: facts.reconcileInput === null ? null : { progressTotal: facts.reconcileInput.progressTotal },
  };
  const envelope = buildPlannerFactEnvelope(
    PLANNER_TASK_STATE_CHANGED_EVENT_TYPE,
    { payload, streamSequence: facts.streamSequence, eventId: facts.eventId, occurredAt: facts.occurredAt },
    context,
  );
  if (
    !validatePlannerTaskStateChangedEvent(envelope) ||
    !hasPlannerFactAggregateIdentity(envelope) ||
    !hasPlannerTaskFactRowDigest(envelope.payload)
  ) {
    throw new Error(
      `materializePlannerTaskStateChangedV1: fact failed concrete planner.task.state.changed v1 validation (taskId=${state.taskId})`,
    );
  }
  const bytes = Buffer.byteLength(JSON.stringify(envelope), "utf8");
  if (bytes > PLANNER_FACT_MAX_SERIALIZED_BYTES) {
    throw new Error(
      `materializePlannerTaskStateChangedV1: fact is ${bytes} B, over the ${PLANNER_FACT_MAX_SERIALIZED_BYTES} B bound (taskId=${state.taskId})`,
    );
  }
  return envelope;
}
