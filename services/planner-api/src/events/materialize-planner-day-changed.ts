/**
 * @fileoverview The ONE Planner boundary that materializes a `planner.day.changed`
 * v1 event (W4-L; contract `contracts/schema/events/planner-day-changed.v1.json`,
 * docs/architecture/W4L_PLANNER_SOURCE.md §2.1/§3). Mirrors the Progress
 * `materialize-study-session-changed.ts`.
 *
 * Called inside the authoritative planner write transaction, AFTER the learner
 * planner stream sequences were allocated in that same transaction. It READS the
 * program day + ALL of its tasks inside that transaction (the state AFTER the
 * write), builds the final canonical enriched envelope, validates it (generic
 * M9.2 strict + concrete v1 + `aggregateId === payload.userId`) and returns it for
 * the SAME-transaction outbox insert. Any failure throws, so the caller's
 * transaction — the write, the sequence allocation and every outbox row — rolls
 * back. The relay never rebuilds an event from application state.
 *
 * The event is the COMPLETE state of ONE program day on the learner's ordered
 * stream: `aggregateType` `learner_planner_days`, `aggregateId` = the learner's
 * user id, `aggregateVersion` = the learner planner stream sequence (>= 1,
 * producer-owned, never fabricated). It does NOT use the §R9
 * self-contained-replacement exception: a missing sequence stays a GAP.
 */

import {
  createEnrichedEventEnvelope,
  validatePlannerDayChangedEvent,
  PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
  PLANNER_DAY_CHANGED_EVENT_TYPE,
  PLANNER_DAY_CHANGED_PRODUCER,
  PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
  type PlannerDayChangedEvent,
  type PlannerDayState,
} from "@kpss/contracts";
import type postgres from "postgres";
import type { PlannerEventContext } from "./event-write-context.js";
import { plannerDayStateFromRows, readPlannerDayRowsByIds, readPlannerTaskRowsByDay } from "./planner-day-state.js";

export interface PlannerDayChangedFacts {
  /** Owning learner — also the stream key / aggregateId. */
  userId: string;
  /** The changed program day (must belong to `userId`). */
  programDayId: string;
  /** The learner planner stream sequence allocated for THIS event in the SAME transaction (>= 1). */
  streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  eventId: string;
  /** When the change happened, captured ONCE before the outbox insert. */
  occurredAt: string;
}

/**
 * Build + validate the `planner.day.changed` v1 envelope from an already-read day
 * state. Throws if it cannot be made strictly valid. Only the declared payload
 * field set is copied (an extra property can never leak into the event).
 */
export function buildPlannerDayChangedV1(
  facts: Omit<PlannerDayChangedFacts, "programDayId">,
  state: PlannerDayState,
  context: PlannerEventContext,
): PlannerDayChangedEvent {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;

  const payload: PlannerDayState = {
    userId: state.userId,
    programDayId: state.programDayId,
    date: state.date,
    dayNumber: state.dayNumber,
    phase: state.phase,
    isBuffer: state.isBuffer,
    isRestDay: state.isRestDay,
    isExamDay: state.isExamDay,
    closed: state.closed,
    tasks: state.tasks.map((t) => ({
      taskId: t.taskId,
      type: t.type,
      status: t.status,
      title: t.title,
      subjectKey: t.subjectKey,
      topicKey: t.topicKey,
      targetQuestions: t.targetQuestions,
      carried: t.carried,
      sortOrder: t.sortOrder,
    })),
  };

  const envelope = createEnrichedEventEnvelope<PlannerDayState>({
    eventId: facts.eventId,
    type: PLANNER_DAY_CHANGED_EVENT_TYPE,
    version: PLANNER_DAY_CHANGED_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: PLANNER_DAY_CHANGED_PRODUCER,
    payload,
    aggregateType: PLANNER_DAY_CHANGED_AGGREGATE_TYPE,
    aggregateId: facts.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });

  if (
    !validatePlannerDayChangedEvent(envelope) ||
    envelope.aggregateId !== envelope.payload.userId ||
    envelope.aggregateVersion < 1
  ) {
    throw new Error(
      `materializePlannerDayChangedV1: event failed concrete planner.day.changed v1 validation (programDayId=${state.programDayId})`,
    );
  }
  return envelope;
}

/**
 * Read the program day + all of its tasks inside `tx` and materialize the
 * validated `planner.day.changed` v1 event. Throws (→ rollback) when the day does
 * not exist for the learner or the event is not strictly valid.
 */
export async function materializePlannerDayChangedV1(
  tx: postgres.TransactionSql,
  facts: PlannerDayChangedFacts,
  context: PlannerEventContext,
): Promise<PlannerDayChangedEvent> {
  const userId = facts.userId.toLowerCase();
  const [day] = await readPlannerDayRowsByIds(tx, userId, [facts.programDayId]);
  if (!day) {
    throw new Error(`materializePlannerDayChangedV1: program day ${facts.programDayId} not found for the learner`);
  }
  const tasksByDay = await readPlannerTaskRowsByDay(tx, userId, [day.id]);
  const state = plannerDayStateFromRows(day, tasksByDay.get(String(day.id).toLowerCase()) ?? []);
  return buildPlannerDayChangedV1({ ...facts, userId }, state, context);
}
