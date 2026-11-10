/**
 * @fileoverview W4-L — the in-transaction OrderedProjector for `planner.day.changed` v1
 * (docs/architecture/W4L_PLANNER_SOURCE.md §4).
 *
 * The event schema is NOT redefined here: the envelope is validated with the canonical strict
 * `validatePlannerDayChangedEvent` from `@kpss/contracts` (closed day / task objects). Each event carries the COMPLETE state
 * of one program day, so its effect is a REPLACEMENT of that day: the day row is upserted and the day's task rows are replaced
 * by exactly the event's tasks, all through the engine's own L4 transaction. There is NO watermark column and NO checkpoint
 * here: ordering, gap buffering and idempotence belong to `applyOrderedEvent` and `projection_checkpoints`.
 *
 * Mapping choices the contract does not fix: `day_date` is the program date as a SQL date; a task id already held by another
 * day of the same learner is re-homed to this day (the per-day events of one producer write converge either way).
 */

import { validatePlannerDayChangedEvent, type PlannerDayState } from "@kpss/contracts";
import { PoisonEventError } from "./errors.js";
import type { L4Transaction, OrderedProjector, OrderedStreamEvent, ProjectionIdentity } from "./model.js";

/** Case-insensitive UUID equality (a buffered event's id is rebuilt lowercase from a PG uuid). */
function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Writes ONE program day's complete state for `userId` at `projectionVersion` through `tx`: upserts the day row, removes the
 * day's tasks, then inserts the given tasks (re-homing a task id already held by another day). Shared by the projector and the
 * snapshot attachment so both write identical rows.
 */
export async function replacePlannerDay(tx: L4Transaction, projectionVersion: number, userId: string, day: PlannerDayState): Promise<void> {
  const programDayId = day.programDayId.toLowerCase();
  await tx`
    INSERT INTO learner_home_planner_days (
      projection_version, user_id, program_day_id, day_date, day_number, phase,
      is_buffer, is_rest_day, is_exam_day, closed
    ) VALUES (
      ${projectionVersion}, ${userId}::uuid, ${programDayId}::uuid, ${day.date}::date, ${day.dayNumber}, ${day.phase},
      ${day.isBuffer}, ${day.isRestDay}, ${day.isExamDay}, ${day.closed}
    )
    ON CONFLICT (projection_version, user_id, program_day_id) DO UPDATE SET
      day_date = EXCLUDED.day_date,
      day_number = EXCLUDED.day_number,
      phase = EXCLUDED.phase,
      is_buffer = EXCLUDED.is_buffer,
      is_rest_day = EXCLUDED.is_rest_day,
      is_exam_day = EXCLUDED.is_exam_day,
      closed = EXCLUDED.closed,
      updated_at = now()
  `;
  await tx`
    DELETE FROM learner_home_planner_tasks
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND program_day_id = ${programDayId}::uuid
  `;
  for (const task of day.tasks) {
    await tx`
      INSERT INTO learner_home_planner_tasks (
        projection_version, user_id, task_id, program_day_id, task_type, status, title,
        subject_key, topic_key, target_questions, carried, sort_order
      ) VALUES (
        ${projectionVersion}, ${userId}::uuid, ${task.taskId.toLowerCase()}::uuid, ${programDayId}::uuid, ${task.type}, ${task.status}, ${task.title},
        ${task.subjectKey}, ${task.topicKey}, ${task.targetQuestions}, ${task.carried}, ${task.sortOrder}
      )
      ON CONFLICT (projection_version, user_id, task_id) DO UPDATE SET
        program_day_id = EXCLUDED.program_day_id,
        task_type = EXCLUDED.task_type,
        status = EXCLUDED.status,
        title = EXCLUDED.title,
        subject_key = EXCLUDED.subject_key,
        topic_key = EXCLUDED.topic_key,
        target_questions = EXCLUDED.target_questions,
        carried = EXCLUDED.carried,
        sort_order = EXCLUDED.sort_order,
        updated_at = now()
    `;
  }
}

/** True iff two tasks of one day share an id (JSON Schema cannot express uniqueness; such a day is never written). */
export function hasDuplicateTaskIds(day: PlannerDayState): boolean {
  return new Set(day.tasks.map((t) => t.taskId.toLowerCase())).size !== day.tasks.length;
}

export function createPlannerDayProjector(projection: Pick<ProjectionIdentity, "version">): OrderedProjector {
  const projectionVersion = projection.version;

  return {
    async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
      const envelope = event.envelope;
      if (!validatePlannerDayChangedEvent(envelope)) {
        throw new PoisonEventError("PLANNER_DAY_INVALID_ENVELOPE", "not a valid planner.day.changed v1 event");
      }
      const { payload } = envelope;
      if (
        event.userId === null ||
        !sameUuid(payload.userId, event.userId) ||
        !sameUuid(envelope.aggregateId, event.userId) ||
        !sameUuid(envelope.eventId, event.eventId) ||
        envelope.aggregateVersion !== event.sequence
      ) {
        throw new PoisonEventError("PLANNER_DAY_EVENT_MISMATCH", "envelope does not match the ordered stream event");
      }
      if (hasDuplicateTaskIds(payload)) {
        throw new PoisonEventError("PLANNER_DAY_DUPLICATE_TASK", "a program day lists the same task twice");
      }
      await replacePlannerDay(tx, projectionVersion, payload.userId.toLowerCase(), payload);
    },
  };
}
