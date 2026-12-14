/**
 * @fileoverview W8-B — the Planner BASELINE source (`planner.get-planner-baseline` v1, WAVE8_EXECUTION_BRIEF T6).
 * Read-only; the only reader is the route `GET /v1/internal/planner/planner-baseline` (caller `platform-planner` only).
 * It is a separate adapter on purpose: `postgres-planner-repository.ts` (every legacy writer) is not touched by it.
 *
 * One page = ONE `REPEATABLE READ READ ONLY` transaction:
 *  1. the page's learners: the first `limit` distinct user ids (PostgreSQL uuid order) strictly after `afterUserId`, over
 *     `program_days`, `tasks` AND the two per-learner stream tables (`planner_stream`, `planner_fact_stream`: a learner
 *     whose rows are all gone still has positions a consumer bases its cursor on), plus one look-ahead id for
 *     `nextAfterUserId`;
 *  2. every `program_days` and `tasks` row of those learners through the ONE T22 projection
 *     (`domain/planner-legacy-values.ts`: date / timestamp tokens computed in SQL, raw codes and SMALLINTs, raw free text
 *     plus its digest, the topic key in its T2 / T19 form, each row's `rowSha256`);
 *  3. both stream positions (`planner_stream`, `planner_fact_stream`; 0 when the row is absent) — in the SAME snapshot
 *     as the rows, so a writer that commits mid-page is wholly in or wholly out of a learner's rows AND positions.
 * Keyset on `user_id`, never OFFSET. Inside a learner: days by (`date`, `id`), tasks by (their day's `date`, `sort_order`,
 * `id`) — the T4 fact order. No preparation key exists anywhere here.
 *
 * Engine note: every statement is sent as ONE parameterless text (`tx.unsafe(text)`), so the same code runs on
 * postgres.js and on the embedded test engine. The only values interpolated are the request cursor and the page's user
 * ids — each re-checked against a strict lowercase-uuid pattern immediately before it becomes a `'…'::uuid` literal —
 * and the integer page size. Nothing else ever reaches the SQL text.
 */

import type postgres from "postgres";
import { hasPlannerBaselinePageOrder, isGetPlannerBaselineResponse } from "@kpss/contracts";
import {
  PLANNER_BASELINE_MAX_LIMIT,
  PLANNER_BASELINE_MIN_LIMIT,
  plannerProgramDaySelectSql,
  plannerRowUserId,
  plannerTaskSelectSql,
  toPlannerBaselineProgramDay,
  toPlannerBaselineTask,
  type PlannerBaselineLearner,
  type PlannerBaselinePage,
  type PlannerBaselineRequest,
  type PlannerBaselineSource,
  type PlannerLegacyProjectedRow,
} from "../domain/planner-legacy-values.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A strictly validated lowercase uuid as a SQL literal (throws on anything else). */
function uuidLiteral(value: string): string {
  if (!UUID_RE.test(value)) throw new Error("planner baseline: refusing a non-uuid value in SQL text");
  return `'${value}'::uuid`;
}

function pageIdsSql(after: string | null, take: number): string {
  if (!Number.isInteger(take) || take < 1 || take > PLANNER_BASELINE_MAX_LIMIT + 1) throw new Error("planner baseline: page size out of range");
  return `
    SELECT user_id::text AS user_id FROM (
      SELECT user_id FROM program_days
      UNION SELECT user_id FROM tasks
      UNION SELECT user_id FROM planner_stream
      UNION SELECT user_id FROM planner_fact_stream
    ) learners
    ${after === null ? "" : `WHERE user_id > ${uuidLiteral(after)}`}
    ORDER BY user_id
    LIMIT ${take}`;
}

const idArray = (ids: readonly string[]): string => `ARRAY[${ids.map(uuidLiteral).join(", ")}]::uuid[]`;

const daysSql = (ids: readonly string[]): string =>
  `SELECT ${plannerProgramDaySelectSql("d")} FROM program_days d WHERE d.user_id = ANY(${idArray(ids)}) ORDER BY d.user_id, d.date, d.id`;

const tasksSql = (ids: readonly string[]): string =>
  `SELECT ${plannerTaskSelectSql("t")} FROM tasks t ` +
  `LEFT JOIN program_days d ON d.id = t.program_day_id AND d.user_id = t.user_id ` +
  `WHERE t.user_id = ANY(${idArray(ids)}) ORDER BY t.user_id, d.date NULLS LAST, t.sort_order, t.id`;

const positionsSql = (ids: readonly string[]): string => `
  SELECT u.user_id::text AS user_id,
         COALESCE(ps.last_sequence, 0)::text AS planner_stream,
         COALESCE(pf.last_sequence, 0)::text AS planner_fact_stream
  FROM unnest(${idArray(ids)}) AS u(user_id)
  LEFT JOIN planner_stream ps ON ps.user_id = u.user_id
  LEFT JOIN planner_fact_stream pf ON pf.user_id = u.user_id`;

function position(field: string, value: unknown): number {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(n)) throw new Error(`planner baseline: stream position out of range (${field})`);
  return n;
}

function groupByUser<T>(table: "program_days" | "tasks", rows: readonly PlannerLegacyProjectedRow[], map: (r: PlannerLegacyProjectedRow) => T): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const userId = plannerRowUserId(table, r);
    let list = out.get(userId);
    if (!list) {
      list = [];
      out.set(userId, list);
    }
    list.push(map(r));
  }
  return out;
}

export function createPlannerBaselineSource(sql: postgres.Sql): PlannerBaselineSource {
  return {
    async getPlannerBaselinePage(request: PlannerBaselineRequest): Promise<PlannerBaselinePage> {
      const limit = request.limit;
      if (!Number.isInteger(limit) || limit < PLANNER_BASELINE_MIN_LIMIT || limit > PLANNER_BASELINE_MAX_LIMIT) {
        throw new Error("planner baseline: limit out of range");
      }
      const after = request.afterUserId === undefined ? null : request.afterUserId.toLowerCase();
      if (after !== null && !UUID_RE.test(after)) throw new Error("planner baseline: afterUserId is not a uuid");

      const page = (await sql.begin("isolation level repeatable read read only", async (tx) => {
        const run = async (text: string) => (await tx.unsafe(text)) as unknown as PlannerLegacyProjectedRow[];
        // the first statement fixes the REPEATABLE READ snapshot; every later read (sequential: one transaction = one
        // connection) sees exactly that cut
        const idRows = await run(pageIdsSql(after, limit + 1));
        const ids = idRows.map((r) => String(r.user_id));
        const pageIds = ids.slice(0, limit);
        const nextAfterUserId = ids.length > limit ? pageIds[pageIds.length - 1]! : null;
        if (pageIds.length === 0) return { learners: [], nextAfterUserId: null };

        const days = groupByUser("program_days", await run(daysSql(pageIds)), toPlannerBaselineProgramDay);
        const tasks = groupByUser("tasks", await run(tasksSql(pageIds)), toPlannerBaselineTask);
        const positions = new Map((await run(positionsSql(pageIds))).map((r) => [String(r.user_id), r]));

        const learners: PlannerBaselineLearner[] = pageIds.map((userId) => {
          const p = positions.get(userId);
          if (!p) throw new Error("planner baseline: position row missing");
          return {
            userId,
            plannerStreamPosition: position("planner_stream", p.planner_stream),
            plannerFactStreamPosition: position("planner_fact_stream", p.planner_fact_stream),
            days: days.get(userId) ?? [],
            tasks: tasks.get(userId) ?? [],
          };
        });
        return { learners, nextAfterUserId };
      })) as PlannerBaselinePage;

      // Fail closed: never serve a page the neutral contract cannot represent.
      if (!isGetPlannerBaselineResponse(page) || !hasPlannerBaselinePageOrder(page, limit)) {
        throw new Error("planner baseline: page is not representable under planner.get-planner-baseline v1");
      }
      return page;
    },
  };
}
