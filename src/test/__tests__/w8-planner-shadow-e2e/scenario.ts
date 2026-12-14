/**
 * W8-X — the scripted scenario of the cross-runtime Planner shadow e2e (WAVE8_EXECUTION_BRIEF §4 W8-X).
 *
 * Splits W8-L's legacy characterization scenario at a mid-point across 5 seeded learners:
 *  - 3 attributed (`A1`, `A2`, `A3`);
 *  - 1 `NoBaseline` (`NB1`);
 *  - 1 `INELIGIBLE` (`IN1`).
 *
 * Pre-backfill (before the mid-point):
 *  - `A1`: L's S01-provision, S02-set-task-status, S03a-reconcile-reached, S03b-reconcile-not-reached,
 *          S04-append-task (+ dedupe), S05-declare-rest-day (D5 -> REST_DAY links),
 *          S06a-carryover-remainder (D1 -> D2), S07-seal-day-twice (D1 -> MIGRATION_BASELINE sealed record);
 *  - `A2`: provision, D1#1 + D1#4 tamamlandi, carryover D1 -> D2 (carry_count = 1),
 *          declareRestDay D2 -> resets carried tasks to carry_count = 0 (C19 restDayResets >= 1 + REST_DAY links);
 *  - `A3`: L's S09a-import-with-sealed-day (2026-10-05 sealed + 2026-10-06 unsealed) + S09b-reimport-noop;
 *  - `NB1`, `IN1`: provision (appear in baseline pages; rejected by backfill).
 *
 * Tail (after the mid-point backfill):
 *  - `A1`: L's S06b-carryover-already-carried-rerun, S06c-carryover-blocked-at-count-2,
 *          S06d-fill-next-day-to-96, S06e-carryover-partial-into-100, S06f-carryover-partial-rerun,
 *          S08-post-seal-set-task-status (LIVE_TAIL post-seal change against MIGRATION_BASELINE sealed day D1);
 *  - `A2`: reconcile D1#4 (total 10 < 30 -> bekliyor, LIVE_TAIL reconcileInput), seal D1 twice (LIVE_TAIL sealed record),
 *          post-seal setTaskStatus D1#1 -> bekliyor (LIVE_TAIL post-seal change against LIVE_TAIL sealed day);
 *  - `A3`: import day 2026-10-07 already sealed (`IMPORTED_SEALED`) with an orphan `devredildi` task (no child ->
 *          `LEGACY_LEDGER_ANOMALY` classified, never drift).
 */

import { randomUUID } from "node:crypto";
import type { PlannerProgramDayDto } from "@kpss/contracts";
import type { NodeStack } from "./node-stack";

export interface LearnerIds {
  readonly A1: string;
  readonly A2: string;
  readonly A3: string;
  readonly NB1: string;
  readonly IN1: string;
}

const D1 = "2026-07-15";
const D2 = "2026-07-16";
const D3 = "2026-07-17";
const D4 = "2026-07-18";
const D5 = "2026-07-19";

const STATUS = "/v1/planner/tasks/:id/status";
const RECONCILE = "/v1/planner/tasks/reconcile";
const APPEND = "/v1/planner/tasks/append";
const REST = "/v1/planner/program-days/:id/rest";
const CARRY = "/v1/internal/planner/closing/:date/carryover";
const SEAL = "/v1/internal/planner/closing/:date/seal";

async function taskId(stack: NodeStack, userId: string, date: string, sortOrder: number, depth: number): Promise<string> {
  const rows = await stack.plannerSql<{ id: string; date: string; sort_order: number; from_id: string | null }[]>`
    SELECT t.id::text AS id, d.date::text AS date, t.sort_order, t.carried_from_task_id::text AS from_id
    FROM tasks t JOIN program_days d ON d.id = t.program_day_id
    WHERE t.user_id = ${userId}::uuid
  `;
  const parent = new Map(rows.map((r) => [r.id, r.from_id]));
  const depthOf = (id: string) => {
    let n = 0;
    for (let c = parent.get(id) ?? null; c !== null; c = parent.get(c) ?? null) n++;
    return n;
  };
  const hits = rows.filter((r) => r.date === date && Number(r.sort_order) === sortOrder && depthOf(r.id) === depth);
  if (hits.length !== 1) throw new Error(`W8-X scenario: expected 1 task for ${userId} at ${date}:${sortOrder}:${depth}, got ${hits.length}`);
  return hits[0]!.id;
}

async function dayId(stack: NodeStack, userId: string, date: string): Promise<string> {
  const [row] = await stack.plannerSql<{ id: string }[]>`
    SELECT id::text AS id FROM program_days WHERE user_id = ${userId}::uuid AND date = ${date}::date
  `;
  if (!row) throw new Error(`W8-X scenario: no program day ${date} for ${userId}`);
  return row.id;
}

function initialImportPayload(userId: string): { days: PlannerProgramDayDto[] } {
  const dayX = randomUUID();
  const dayY = randomUUID();
  const t1 = randomUUID();
  const t2 = randomUUID();
  const t3 = randomUUID();
  const t4 = randomUUID();
  return {
    days: [
      {
        id: dayX,
        userId,
        date: "2026-10-05",
        dayNumber: 1,
        phase: "temel",
        isBuffer: false,
        isExamDay: false,
        isRestDay: false,
        note: "W8-X içe aktarılan mühürlü gün",
        closedAt: "2026-10-05T20:59:59.000Z",
        tasks: [
          {
            id: t1,
            programDayId: dayX,
            userId,
            subjectKey: "turkce",
            topicKey: "sozcukte-anlam",
            type: "konu_calisma",
            title: "W8-X içe aktarılan konu",
            targetQuestions: null,
            status: "tamamlandi",
            cancelNote: null,
            carriedFromTaskId: null,
            carryCount: 0,
            sortOrder: 1,
            completedAt: "2026-10-05T09:30:00.000Z",
          },
          {
            id: t2,
            programDayId: dayX,
            userId,
            subjectKey: "turkce",
            topicKey: "sozcukte-anlam",
            type: "soru_cozumu",
            title: "W8-X içe aktarılan soru",
            targetQuestions: 20,
            status: "devredildi",
            cancelNote: null,
            carriedFromTaskId: null,
            carryCount: 0,
            sortOrder: 2,
            completedAt: null,
          },
        ],
      },
      {
        id: dayY,
        userId,
        date: "2026-10-06",
        dayNumber: 2,
        phase: "temel",
        isBuffer: false,
        isExamDay: false,
        isRestDay: false,
        note: null,
        closedAt: null,
        tasks: [
          {
            id: t3,
            programDayId: dayY,
            userId,
            subjectKey: "turkce",
            topicKey: "sozcukte-anlam",
            type: "soru_cozumu",
            title: "W8-X içe aktarılan soru",
            targetQuestions: 8,
            status: "bekliyor",
            cancelNote: null,
            carriedFromTaskId: t2,
            carryCount: 1,
            sortOrder: 2,
            completedAt: null,
          },
          {
            id: t4,
            programDayId: dayY,
            userId,
            subjectKey: null,
            topicKey: null,
            type: "tekrar",
            title: "W8-X içe aktarılan tekrar",
            targetQuestions: null,
            status: "iptal",
            cancelNote: "W8-X içe aktarma iptal notu",
            carriedFromTaskId: null,
            carryCount: 0,
            sortOrder: 1,
            completedAt: null,
          },
        ],
      },
    ],
  };
}

function tailAnomalyImportPayload(userId: string): { days: PlannerProgramDayDto[] } {
  const dayZ = randomUUID();
  const orphanTask = randomUUID();
  return {
    days: [
      {
        id: dayZ,
        userId,
        date: "2026-10-07",
        dayNumber: 3,
        phase: "temel",
        isBuffer: false,
        isExamDay: false,
        isRestDay: false,
        note: "W8-X kuyruk mühürlü anomali günü",
        closedAt: "2026-10-07T20:59:59.000Z",
        tasks: [
          {
            id: orphanTask,
            programDayId: dayZ,
            userId,
            subjectKey: "turkce",
            topicKey: "sozcukte-anlam",
            type: "soru_cozumu",
            title: "W8-X çocuksuz devredildi görevi",
            targetQuestions: 15,
            status: "devredildi",
            cancelNote: null,
            carriedFromTaskId: null,
            carryCount: 0,
            sortOrder: 1,
            completedAt: null,
          },
        ],
      },
    ],
  };
}

/** Runs the pre-backfill (mid-point) legacy scenario across all 5 learners. */
export async function runPreBackfillScenario(stack: NodeStack, ids: LearnerIds): Promise<void> {
  // --- A1: S01..S05 + S06a + S07 ---------------------------------------------------------------------------
  stack.clock.setToday(D1);
  await stack.asLearner(ids.A1, "POST", "/v1/planner/provisioning/ensure", {});
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D1, 1, 0)), { status: "tamamlandi" });
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D1, 2, 0)), {
    status: "iptal",
    cancelNote: "W8-X iptal gerekçesi",
  });
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D2, 4, 0)), { status: "tamamlandi" });
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D1, 1, 0)), { status: "tamamlandi" });

  const a1D1T4 = await taskId(stack, ids.A1, D1, 4, 0);
  stack.progressProvider.setTaskCount(a1D1T4, 30);
  await stack.asLearner(ids.A1, "POST", RECONCILE, { taskIds: [a1D1T4] });

  const a1D2T4 = await taskId(stack, ids.A1, D2, 4, 0);
  stack.progressProvider.setTaskCount(a1D2T4, 12);
  await stack.asLearner(ids.A1, "POST", RECONCILE, { taskIds: [a1D2T4] });

  const appendInput = { type: "deneme_analizi", title: "W8-X deneme analizi" };
  await stack.asLearner(ids.A1, "POST", APPEND, appendInput);
  await stack.asLearner(ids.A1, "POST", APPEND, { ...appendInput, dedupeByTitle: true });

  await stack.asLearner(ids.A1, "POST", REST.replace(":id", await dayId(stack, ids.A1, D5)), {});

  stack.clock.setToday(D2);
  stack.progressProvider.setTaskCount(await taskId(stack, ids.A1, D1, 5, 0), 12);
  await stack.asLearner(ids.A1, "POST", CARRY.replace(":date", D1), {});
  await stack.asLearner(ids.A1, "POST", SEAL.replace(":date", D1), {});
  await stack.asLearner(ids.A1, "POST", SEAL.replace(":date", D1), {});

  // --- A2: carryover D1 -> D2, then declareRestDay D2 (C19 restDayResets >= 1) ----------------------------
  stack.clock.setToday(D1);
  await stack.asLearner(ids.A2, "POST", "/v1/planner/provisioning/ensure", {});
  await stack.asLearner(ids.A2, "POST", STATUS.replace(":id", await taskId(stack, ids.A2, D1, 1, 0)), { status: "tamamlandi" });
  await stack.asLearner(ids.A2, "POST", STATUS.replace(":id", await taskId(stack, ids.A2, D1, 4, 0)), { status: "tamamlandi" });
  stack.clock.setToday(D2);
  await stack.asLearner(ids.A2, "POST", CARRY.replace(":date", D1), {});
  await stack.asLearner(ids.A2, "POST", REST.replace(":id", await dayId(stack, ids.A2, D2)), {});

  // --- A3: L's S09a + S09b initial import ------------------------------------------------------------------
  stack.clock.setToday(D2);
  const a3Initial = initialImportPayload(ids.A3);
  await stack.asLearner(ids.A3, "POST", "/v1/planner/import", a3Initial);
  await stack.asLearner(ids.A3, "POST", "/v1/planner/import", a3Initial);

  // --- NB1 & IN1: provisioned in planner-api (parked by backfill) ------------------------------------------
  stack.clock.setToday(D1);
  await stack.asLearner(ids.NB1, "POST", "/v1/planner/provisioning/ensure", {});
  await stack.asLearner(ids.IN1, "POST", "/v1/planner/provisioning/ensure", {});
}

/** Runs the post-backfill tail scenario across the attributed learners. */
export async function runTailScenario(stack: NodeStack, ids: LearnerIds): Promise<void> {
  // --- A1: S06b..S06f + S08 post-seal ----------------------------------------------------------------------
  stack.clock.setToday(D2);
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D1, 3, 0)), { status: "bekliyor" });
  await stack.asLearner(ids.A1, "POST", CARRY.replace(":date", D1), {});

  stack.clock.setToday(D3);
  stack.progressProvider.setTaskCount(await taskId(stack, ids.A1, D2, 5, 1), 18);
  await stack.asLearner(ids.A1, "POST", CARRY.replace(":date", D2), {});

  stack.clock.setToday(D4);
  for (let sort = 7; sort <= 96; sort++) {
    await stack.asLearner(ids.A1, "POST", APPEND, {
      type: "tekrar",
      title: `W8-X dolgu ${String(sort).padStart(3, "0")}`,
      date: D4,
    });
  }
  await stack.asLearner(ids.A1, "POST", CARRY.replace(":date", D3), {});
  await stack.asLearner(ids.A1, "POST", CARRY.replace(":date", D3), {});

  stack.clock.setToday(D5);
  await stack.asLearner(ids.A1, "POST", STATUS.replace(":id", await taskId(stack, ids.A1, D1, 1, 0)), { status: "bekliyor" });

  // --- A2: LIVE_TAIL reconcile, LIVE_TAIL seal twice, LIVE_TAIL post-seal setTaskStatus --------------------
  stack.clock.setToday(D2);
  const a2D1T4 = await taskId(stack, ids.A2, D1, 4, 0);
  stack.progressProvider.setTaskCount(a2D1T4, 10); // < 30 -> transitions tamamlandi back to bekliyor
  await stack.asLearner(ids.A2, "POST", RECONCILE, { taskIds: [a2D1T4] });
  await stack.asLearner(ids.A2, "POST", SEAL.replace(":date", D1), {});
  await stack.asLearner(ids.A2, "POST", SEAL.replace(":date", D1), {});
  await stack.asLearner(ids.A2, "POST", STATUS.replace(":id", await taskId(stack, ids.A2, D1, 1, 0)), { status: "bekliyor" });

  // --- A3: tail import with IMPORTED_SEALED day + orphan devredildi task (LEGACY_LEDGER_ANOMALY) ----------
  stack.clock.setToday("2026-07-20");
  await stack.asLearner(ids.A3, "POST", "/v1/planner/import", tailAnomalyImportPayload(ids.A3));
}
