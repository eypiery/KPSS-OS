/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §2 T11, §1 C19) — the local carryover-ledger census.
 *
 * Always: the ledger rules (the semantics of W8-D's `CarryLedger`: link kinds, the five anomaly kinds, `restDayResets`
 * informational only, `blocked` only with an explicit `asOf`), and W8-L's FINAL state (the committed golden's last step)
 * gives 0 anomalies with its step-5 rest-day links counted as `REST_DAY`.
 *
 * PostgreSQL 17 (the W8 live lane, `W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL>`; W8-B's
 * `support/w8-live-pg-lane.ts`: unset → the describe is skipped, which is evidence of nothing; set → a missing or
 * unusable lane FAILS): the CLI's exact counts on a seeded anomaly database, and on W8-L's final state loaded into a
 * real Planner schema (0 anomalies, `REST_DAY` links counted, `restDayResets` as measured). Synthetic learners only.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CarryLedgerCensus,
  LEDGER_ANOMALY_KINDS,
  censusExitCode,
  computeLearnerLedger,
  formatCensusReport,
  representableDate,
  type CensusDay,
  type CensusTask,
} from "@/lib/migration/planner/carry-ledger-census";
import { CENSUS_USAGE, runCensusCli } from "../../scripts/planner/planner-carry-ledger-census";
import {
  expandLegacyPlannerGolden,
  readLegacyPlannerGolden,
  type JsonObject,
} from "../../services/planner-api/src/__tests__/support/legacy-planner-capture";
import {
  createPlannerScratchDatabase,
  W8_LIVE_PG_REQUIRED,
  type PlannerScratchDatabase,
} from "../../services/planner-api/src/__tests__/support/w8-live-pg-lane";

const day = (id: string, isRestDay = false, date: string | null = "2026-07-15"): CensusDay => ({ id, isRestDay, date });
const task = (id: string, dayId: string, status: string, carryCount = 0, carriedFromTaskId: string | null = null): CensusTask => ({
  id,
  dayId,
  status,
  carryCount,
  carriedFromTaskId,
});
const noAnomaly = Object.fromEntries(LEDGER_ANOMALY_KINDS.map((k) => [k, 0]));

// ---------------------------------------------------------------------------------------------------------------------
// W8-L's final state (the committed golden's last step; ids are W8-L aliases, unique per row)
// ---------------------------------------------------------------------------------------------------------------------

interface FinalState {
  learners: Map<string, { days: JsonObject[]; tasks: JsonObject[] }>;
  asOf: string;
}

async function lFinalState(): Promise<FinalState> {
  const golden = expandLegacyPlannerGolden(await readLegacyPlannerGolden());
  const last = golden.steps[golden.steps.length - 1];
  expect(last.id).toBe("S10-export");
  const learners = new Map<string, { days: JsonObject[]; tasks: JsonObject[] }>();
  const of = (userId: string) => {
    if (!learners.has(userId)) learners.set(userId, { days: [], tasks: [] });
    return learners.get(userId)!;
  };
  for (const d of last.rows.program_days) of(String(d.user_id)).days.push(d);
  for (const t of last.rows.tasks) of(String(t.user_id)).tasks.push(t);
  return { learners, asOf: last.asOf };
}

const toCensusDay = (d: JsonObject): CensusDay => ({ id: String(d.id), isRestDay: d.is_rest_day === true, date: String(d.date) });
const toCensusTask = (t: JsonObject): CensusTask => ({
  id: String(t.id),
  dayId: String(t.program_day_id),
  status: String(t.status),
  carryCount: Number(t.carry_count),
  carriedFromTaskId: t.carried_from_task_id === null ? null : String(t.carried_from_task_id),
});

/** The expected W8-L final-state census (derived from the golden rows by the pure ledger; pinned below). */
const L_FINAL_EXPECTED = {
  learners: 2,
  learnersWithAnomaly: 0,
  carriedOut: 23,
  links: { CARRYOVER: 18, REST_DAY: 5 },
  restDayResets: 0,
  anomalies: noAnomaly,
  anomalyTotal: 0,
  verdict: "CLEAN",
};

describe("W8-N carry-ledger census — T11 rules (pure)", () => {
  it("classifies CARRYOVER and REST_DAY links; a REST_DAY link under a counted parent is a reset, never an anomaly", () => {
    const days = [day("d1"), day("d2", true, "2026-07-16"), day("d3", false, "2026-07-17")];
    const rows = [
      task("a", "d1", "devredildi", 0),
      task("b", "d2", "devredildi", 1, "a"), // CARRYOVER (0 → 1)
      task("c", "d3", "bekliyor", 0, "b"), // REST_DAY (b's day is a rest day, child count 0); b had count 1 → a reset
    ];
    const ledger = computeLearnerLedger(days, rows, null);
    expect(ledger.links.map((l) => `${l.parentId}>${l.childId}:${l.kind}`)).toEqual(["a>b:CARRYOVER", "b>c:REST_DAY"]);
    expect(ledger.restDayResets).toBe(1);
    expect(ledger.anomalies).toEqual(noAnomaly);
    expect(ledger.carriedOut).toBe(2);
    expect(ledger.blocked).toBeNull();
  });

  it("counts each anomaly kind exactly once per occurrence", () => {
    const days = [day("d1"), day("d2", false, "2026-07-16")];
    const rows = [
      task("p", "d1", "devredildi"), // CARRIED_OUT_WITHOUT_CHILD
      task("q", "d1", "devredildi"),
      task("r", "d2", "bekliyor", 2, "q"), // LINK_OF_NEITHER_KIND (0 → 2, parent day not a rest day)
      task("s", "d1", "bekliyor"),
      task("u", "d2", "bekliyor", 1, "s"), // CARRYOVER link whose parent is not carried out → PARENT_NOT_CARRIED_OUT
      task("v", "d2", "bekliyor", 1, "ghost"), // LINK_PARENT_MISSING
      task("w", "ghost-day", "bekliyor"), // TASK_DAY_MISSING
      task("z", "d2", "bekliyor", 0, "q2"), // a second missing parent
    ];
    const ledger = computeLearnerLedger(days, rows, null);
    expect(ledger.anomalies).toEqual({
      CARRIED_OUT_WITHOUT_CHILD: 1,
      LINK_OF_NEITHER_KIND: 1,
      LINK_PARENT_MISSING: 2,
      PARENT_NOT_CARRIED_OUT: 1,
      TASK_DAY_MISSING: 1,
    });
    expect(ledger.links.map((l) => l.kind)).toEqual(["CARRYOVER"]);
    // a count-0 child under a NON-rest parent day is neither kind; under a rest day it is REST_DAY
    expect(computeLearnerLedger([day("d1"), day("d2")], [task("x", "d1", "devredildi"), task("y", "d2", "bekliyor", 0, "x")], null).anomalies.LINK_OF_NEITHER_KIND).toBe(1);
    expect(computeLearnerLedger([day("d1", true), day("d2")], [task("x", "d1", "devredildi"), task("y", "d2", "bekliyor", 0, "x")], null).links[0].kind).toBe("REST_DAY");
  });

  it("blocked = past-day bekliyor tasks at count >= 2, only with an explicit asOf; unrepresentable dates are counted apart", () => {
    const days = [day("past", false, "2026-07-15"), day("today", false, "2026-07-20"), day("bc", false, "0044-03-15 BC"), day("inf", false, "infinity")];
    const rows = [task("t1", "past", "bekliyor", 2), task("t2", "today", "bekliyor", 2), task("t3", "past", "tamamlandi", 2), task("t4", "bc", "bekliyor", 2), task("t5", "inf", "bekliyor", 2), task("t6", "past", "bekliyor", 1)];
    const ledger = computeLearnerLedger(days, rows, "2026-07-20");
    expect(ledger.blocked).toBe(1);
    expect(ledger.blockedDateUnknown).toBe(2);
    expect(computeLearnerLedger(days, rows, null).blocked).toBeNull();
    expect(representableDate("2026-07-15")).toBe("2026-07-15");
    expect(representableDate("12026-01-01")).toBeNull();
    expect(() => computeLearnerLedger(days, rows, "20-07-2026")).toThrow(/asOf/);
  });

  it("is order independent and aggregates learners; --strict exits non-zero only on anomalies, never on resets", () => {
    const days = [day("d1"), day("d2", true, "2026-07-16"), day("d3", false, "2026-07-17")];
    const rows = [task("a", "d1", "devredildi", 1, null), task("b", "d2", "devredildi", 2, "a"), task("c", "d3", "bekliyor", 0, "b")];
    const forward = computeLearnerLedger(days, rows, "2026-07-20");
    const backward = computeLearnerLedger([...days].reverse(), [...rows].reverse(), "2026-07-20");
    expect(backward).toEqual(forward);

    const census = new CarryLedgerCensus(null);
    census.addLearner(days, rows);
    const clean = census.report();
    expect(clean).toMatchObject({ learners: 1, restDayResets: 1, anomalyTotal: 0, verdict: "CLEAN", blocked: null });
    expect(censusExitCode(clean, true)).toBe(0);
    census.addLearner([day("e1")], [task("p", "e1", "devredildi")]);
    const dirty = census.report();
    expect(dirty).toMatchObject({ learners: 2, learnersWithAnomaly: 1, anomalyTotal: 1, verdict: "LEGACY_LEDGER_ANOMALY" });
    expect(censusExitCode(dirty, false)).toBe(0);
    expect(censusExitCode(dirty, true)).toBe(1);
    expect(() => formatCensusReport({ leaked: randomUUID() })).toThrow(/identifier/);
  });

  it("W8-L's final state: 0 anomalies, its step-5 rest-day links counted as REST_DAY, restDayResets as measured", async () => {
    const final = await lFinalState();
    const census = new CarryLedgerCensus(final.asOf);
    for (const learner of final.learners.values()) {
      census.addLearner(learner.days.map(toCensusDay), learner.tasks.map(toCensusTask));
    }
    const report = census.report();
    expect(report).toMatchObject(L_FINAL_EXPECTED);
    // the five REST_DAY links are exactly the children of the step-5 rest day (2026-07-19 → 2026-07-20)
    const a = [...final.learners.values()].find((l) => l.days.some((d) => d.is_rest_day === true))!;
    const restLinks = computeLearnerLedger(a.days.map(toCensusDay), a.tasks.map(toCensusTask), final.asOf).links.filter((l) => l.kind === "REST_DAY");
    expect(restLinks.map((l) => l.parentId)).toEqual(["task:2026-07-19:1:0", "task:2026-07-19:2:0", "task:2026-07-19:3:0", "task:2026-07-19:4:0", "task:2026-07-19:5:0"]);
    expect(report.blocked).toBe(5);
  });

  it("refuses a non-local URL and bad arguments before connecting; help names restDayResets", async () => {
    const remote = await runCensusCli(["--planner-db-url", "postgres://u:secret@planner.example.com:5432/p"]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("secret");
    expect((await runCensusCli([])).exitCode).toBe(2);
    expect((await runCensusCli(["--planner-db-url", "postgres://u:p@127.0.0.1:1/p", "--as-of", "2026-13-99"])).exitCode).toBe(2);
    expect((await runCensusCli(["--bogus"])).exitCode).toBe(2);
    expect(CENSUS_USAGE).toContain("restDayResets");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// PostgreSQL 17
// ---------------------------------------------------------------------------------------------------------------------

/** A deterministic uuid for a W8-L alias (the golden's ids are aliases, the real schema needs uuids). */
function aliasUuid(alias: string): string {
  const h = createHash("sha256").update(`w8n-census:${alias}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-N carry-ledger census — PostgreSQL 17", () => {
  let seeded: PlannerScratchDatabase;
  let lState: PlannerScratchDatabase;

  beforeAll(async () => {
    seeded = await createPlannerScratchDatabase("w8n_census_seeded", 2);
    lState = await createPlannerScratchDatabase("w8n_census_l", 2);
  }, 120_000);

  afterAll(async () => {
    await Promise.allSettled([seeded?.drop(), lState?.drop()]);
  });

  it("exact counts on a seeded anomaly database (two learners); --strict exits 1; the report prints no id", async () => {
    const sql = seeded.sql;
    const X = randomUUID();
    const Y = randomUUID();
    const ids: Record<string, string> = {};
    const id = (k: string) => (ids[k] ??= randomUUID());
    const insertDay = (user: string, k: string, date: string, n: number, rest: boolean) =>
      sql`INSERT INTO program_days (id, user_id, date, day_number, phase, is_rest_day) VALUES (${id(k)}::uuid, ${user}::uuid, ${date}::date, ${n}, 'temel', ${rest})`;
    const insertTask = (user: string, k: string, dayKey: string, status: string, count: number, parent: string | null, sort: number) =>
      sql`INSERT INTO tasks (id, user_id, program_day_id, type, title, status, carried_from_task_id, carry_count, sort_order)
          VALUES (${id(k)}::uuid, ${user}::uuid, ${id(dayKey)}::uuid, 'konu_calisma', 'w8n census', ${status},
                  ${parent === null ? null : id(parent)}::uuid, ${count}, ${sort})`;
    // learner X: a clean chain with a C19 rest-day reset (b has count 1, its day is a rest day, c restarts at 0)
    await insertDay(X, "X1", "2026-07-15", 1, false);
    await insertDay(X, "X2", "2026-07-16", 2, true);
    await insertDay(X, "X3", "2026-07-17", 3, false);
    await insertTask(X, "a", "X1", "devredildi", 0, null, 1);
    await insertTask(X, "b", "X2", "devredildi", 1, "a", 1);
    await insertTask(X, "c", "X3", "bekliyor", 0, "b", 1);
    // learner Y: the three anomaly kinds an import can leave behind (the FKs make the other two unreachable)
    await insertDay(Y, "Y1", "2026-07-15", 1, false);
    await insertDay(Y, "Y2", "2026-07-16", 2, false);
    await insertTask(Y, "p", "Y1", "devredildi", 0, null, 1); // carried out, no child
    await insertTask(Y, "q", "Y1", "devredildi", 0, null, 2);
    await insertTask(Y, "r", "Y2", "bekliyor", 2, "q", 1); // 0 → 2 under a non-rest day: neither kind
    await insertTask(Y, "s", "Y1", "bekliyor", 0, null, 3);
    await insertTask(Y, "u", "Y2", "bekliyor", 1, "s", 2); // CARRYOVER, but its parent is not carried out

    const run = await runCensusCli(["--planner-db-url", seeded.url, "--as-of", "2026-07-20", "--page-size", "1"]);
    expect(run.exitCode, run.output).toBe(0);
    const report = JSON.parse(run.output);
    expect(report).toMatchObject({
      outcome: "COMPLETED",
      learners: 2,
      learnersWithAnomaly: 1,
      days: 5,
      tasks: 8,
      carriedOut: 4,
      links: { CARRYOVER: 2, REST_DAY: 1 },
      restDayResets: 1,
      blocked: 1,
      blockedDateUnknown: 0,
      anomalies: { CARRIED_OUT_WITHOUT_CHILD: 1, LINK_OF_NEITHER_KIND: 1, LINK_PARENT_MISSING: 0, PARENT_NOT_CARRIED_OUT: 1, TASK_DAY_MISSING: 0 },
      anomalyTotal: 3,
      verdict: "LEGACY_LEDGER_ANOMALY",
    });
    for (const v of [X, Y, ...Object.values(ids)]) expect(run.output).not.toContain(v);
    const strict = await runCensusCli(["--planner-db-url", seeded.url, "--strict"]);
    expect(strict.exitCode).toBe(1);
    expect(JSON.parse(strict.output).blocked).toBeNull();
    // read-only: nothing changed
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks`;
    expect(n).toBe(8);
  }, 60_000);

  it("W8-L's final state in a real Planner schema: 0 anomalies, REST_DAY links counted, --strict exits 0", async () => {
    const final = await lFinalState();
    const sql = lState.sql;
    const ts = (v: unknown) => (v === null ? null : new Date("2026-07-20T00:00:00Z"));
    for (const [userId, learner] of final.learners) {
      for (const d of learner.days) {
        await sql`
          INSERT INTO program_days (id, user_id, date, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, edited_at, edit_note, closed_at)
          VALUES (${aliasUuid(String(d.id))}::uuid, ${userId}::uuid, ${String(d.date)}::date, ${Number(d.day_number)}, ${String(d.phase)},
                  ${d.is_buffer === true}, ${d.is_exam_day === true}, ${d.is_rest_day === true}, ${(d.note as string | null) ?? null},
                  ${ts(d.edited_at)}, ${(d.edit_note as string | null) ?? null}, ${ts(d.closed_at)})`;
      }
      // parents before children: the alias ends in the carry depth
      const depth = (t: JsonObject) => Number(String(t.id).split(":").pop());
      for (const t of [...learner.tasks].sort((a, b) => depth(a) - depth(b))) {
        await sql`
          INSERT INTO tasks (id, user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status,
                             carried_from_task_id, carry_count, sort_order, completed_at, cancel_note)
          VALUES (${aliasUuid(String(t.id))}::uuid, ${userId}::uuid, ${aliasUuid(String(t.program_day_id))}::uuid,
                  ${(t.subject_key as string | null) ?? null}, ${(t.topic_key as string | null) ?? null}, ${String(t.type)}, ${String(t.title)},
                  ${t.target_questions === null ? null : Number(t.target_questions)}, ${String(t.status)},
                  ${t.carried_from_task_id === null ? null : aliasUuid(String(t.carried_from_task_id))}::uuid,
                  ${Number(t.carry_count)}, ${Number(t.sort_order)}, ${ts(t.completed_at)}, ${(t.cancel_note as string | null) ?? null})`;
      }
    }
    const run = await runCensusCli(["--planner-db-url", lState.url, "--as-of", final.asOf, "--strict"]);
    expect(run.exitCode, run.output).toBe(0);
    expect(JSON.parse(run.output)).toMatchObject({ ...L_FINAL_EXPECTED, blocked: 5 });
  }, 120_000);
});
