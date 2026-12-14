/**
 * @fileoverview The ONE planner-api boundary that materializes a `planner.program-day.state.changed` v1 fact (W8-P;
 * contract `contracts/schema/events/planner-program-day-state-changed.v1.json`, WAVE8_EXECUTION_BRIEF §2 T4, T6).
 *
 * The FULL `program_days` row state (every legacy column in its T22 form, free text as a `TextDigest`) of ONE row a
 * legacy write really wrote, on the learner's `learner_planner_facts` stream, plus the writer (`cause`) and the row
 * digest. Called inside the authoritative transaction AFTER the fact sequence was allocated there. The row state comes
 * from W8-B's ONE projection (`domain/planner-legacy-values.ts`), so it equals B's baseline row by construction.
 */

import {
  computePlannerProgramDayRowSha256,
  hasPlannerFactAggregateIdentity,
  hasPlannerProgramDayFactRowDigest,
  PLANNER_FACT_MAX_SERIALIZED_BYTES,
  PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
  validatePlannerProgramDayStateChangedEvent,
  type PlannerFactCause,
  type PlannerProgramDayRowState,
  type PlannerProgramDayStateChangedEvent,
  type PlannerProgramDayStateChangedPayload,
  type TextDigest,
} from "@kpss/contracts";
import type { PlannerEventContext } from "./event-write-context.js";
import { buildPlannerFactEnvelope } from "./planner-fact-stream.js";

/** What the program-day materializer needs beyond the row state. */
export interface PlannerProgramDayFactFacts {
  readonly streamSequence: number;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly cause: PlannerFactCause;
}

function digestCopy(d: TextDigest | null): TextDigest | null {
  return d === null ? null : { sha256: d.sha256, length: d.length };
}

/** The declared row state, copied field by field (no stray property can reach the closed payload). */
function declaredRowState(s: PlannerProgramDayRowState): PlannerProgramDayRowState {
  return {
    userId: s.userId,
    programDayId: s.programDayId,
    dayDate: s.dayDate,
    dayNumber: s.dayNumber,
    phase: s.phase,
    isBuffer: s.isBuffer,
    isExamDay: s.isExamDay,
    isRestDay: s.isRestDay,
    note: digestCopy(s.note),
    editNote: digestCopy(s.editNote),
    editedAt: s.editedAt,
    closedAt: s.closedAt,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

/** Build + validate the final `planner.program-day.state.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializePlannerProgramDayStateChangedV1(
  facts: PlannerProgramDayFactFacts,
  rowState: PlannerProgramDayRowState,
  context: PlannerEventContext,
): PlannerProgramDayStateChangedEvent {
  const state = declaredRowState(rowState);
  const payload: PlannerProgramDayStateChangedPayload = {
    ...state,
    cause: facts.cause,
    rowSha256: computePlannerProgramDayRowSha256(state),
  };
  const envelope = buildPlannerFactEnvelope(
    PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
    { payload, streamSequence: facts.streamSequence, eventId: facts.eventId, occurredAt: facts.occurredAt },
    context,
  );
  if (
    !validatePlannerProgramDayStateChangedEvent(envelope) ||
    !hasPlannerFactAggregateIdentity(envelope) ||
    !hasPlannerProgramDayFactRowDigest(envelope.payload)
  ) {
    throw new Error(
      `materializePlannerProgramDayStateChangedV1: fact failed concrete planner.program-day.state.changed v1 validation (programDayId=${state.programDayId})`,
    );
  }
  const bytes = Buffer.byteLength(JSON.stringify(envelope), "utf8");
  if (bytes > PLANNER_FACT_MAX_SERIALIZED_BYTES) {
    throw new Error(
      `materializePlannerProgramDayStateChangedV1: fact is ${bytes} B, over the ${PLANNER_FACT_MAX_SERIALIZED_BYTES} B bound (programDayId=${state.programDayId})`,
    );
  }
  return envelope;
}
