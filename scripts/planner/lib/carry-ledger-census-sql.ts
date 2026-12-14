/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", T11) — EVERY SQL statement of the local carryover-ledger census.
 *
 * Outside the scanned runtime roots (the W7-N placement): the sealed Planner tables may be named here. The ledger rules
 * and the report are in the pure `src/lib/migration/planner/carry-ledger-census.ts`.
 *
 * Read-only: ONE `REPEATABLE READ READ ONLY` transaction (one consistent snapshot for the whole census), learners paged
 * by an ascending uuid keyset; only the columns the ledger needs are read (no title, note or key). The URL is an
 * explicit argument and must name a local host (refused before connecting).
 */

import type { Sql } from "postgres";
import type { CensusDay, CensusTask } from "../../../src/lib/migration/planner/carry-ledger-census";

export interface CensusLearnerRows {
  readonly days: CensusDay[];
  readonly tasks: CensusTask[];
}

/**
 * Streams every learner (anyone owning a program day or a task) with that learner's days and tasks to `onLearner`, in
 * ascending learner order, inside one read-only snapshot. The learner id is never handed out.
 */
export async function readCarryLedgerCensusRows(
  sql: Sql,
  pageSize: number,
  onLearner: (rows: CensusLearnerRows) => void,
): Promise<void> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 5_000) throw new Error("page size must be an integer in 1..5000");
  await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
    let after: string | null = null;
    for (;;) {
      const learners: { user_id: string }[] = await tx<{ user_id: string }[]>`
        SELECT u.user_id::text AS user_id
          FROM (SELECT user_id FROM program_days UNION SELECT user_id FROM tasks) u
         WHERE ${after}::uuid IS NULL OR u.user_id > ${after}::uuid
         ORDER BY u.user_id
         LIMIT ${pageSize}
      `;
      if (learners.length === 0) return;
      const ids = learners.map((l) => l.user_id);
      const dayRows = await tx<{ id: string; user_id: string; is_rest_day: boolean; date: string | null }[]>`
        SELECT id::text AS id, user_id::text AS user_id, is_rest_day, date::text AS date
          FROM program_days WHERE user_id = ANY(${ids}::uuid[])
      `;
      const taskRows = await tx<{ id: string; user_id: string; day_id: string; status: string; carried_from_task_id: string | null; carry_count: number }[]>`
        SELECT id::text AS id, user_id::text AS user_id, program_day_id::text AS day_id, status,
               carried_from_task_id::text AS carried_from_task_id, carry_count::int AS carry_count
          FROM tasks WHERE user_id = ANY(${ids}::uuid[])
      `;
      const byLearner = new Map<string, CensusLearnerRows>(ids.map((id) => [id, { days: [], tasks: [] }]));
      for (const d of dayRows) byLearner.get(d.user_id)!.days.push({ id: d.id, isRestDay: d.is_rest_day, date: d.date });
      for (const t of taskRows) {
        byLearner.get(t.user_id)!.tasks.push({
          id: t.id,
          dayId: t.day_id,
          status: t.status,
          carriedFromTaskId: t.carried_from_task_id,
          carryCount: Number(t.carry_count),
        });
      }
      for (const id of ids) onLearner(byLearner.get(id)!);
      after = ids[ids.length - 1];
      if (learners.length < pageSize) return;
    }
  });
}
