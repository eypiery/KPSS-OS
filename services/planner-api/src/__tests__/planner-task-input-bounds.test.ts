/**
 * @fileoverview W4-L D1 — the Planner entry points that accept a task title (append, import) refuse a title outside
 * 1–200 code points, and a `subjectKey` / `topicKey` over 128 (D5), with a 400 BEFORE any write
 * (docs/architecture/W4L_PLANNER_SOURCE.md §6 / §6.1). Real HTTP server over the real PostgreSQL repository (embedded
 * PGlite under `npm test`). "Nothing written" is proven on the business tables, the outbox AND the learner stream.
 * The boundary values themselves (exactly 200 / 128, astral and Turkish code points) are accepted end to end.
 * Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlannerProgramDayDto } from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { MockPlannerClock } from "../domain/clock.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import { plannerTaskInputProblem } from "../domain/task-input-bounds.js";

const curriculum = new CanonicalPlannerCurriculumProvider();
const verifier = new TestTokenVerifier();
const PROVISIONED = randomUUID();
const IMPORTER = randomUUID();
const LEAP_IMPORTER = randomUUID();
const TOKENS: Record<string, string> = {
  [PROVISIONED]: "w4l-bounds-jwt-provisioned",
  [IMPORTER]: "w4l-bounds-jwt-importer",
  [LEAP_IMPORTER]: "w4l-bounds-jwt-leap-importer",
};

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;
let app: PlannerAppInstance;
let base: string;

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
  for (const [sub, token] of Object.entries(TOKENS)) verifier.registerMockToken(token, { sub, role: "authenticated" });
  await repo.ensureProvisioned(PROVISIONED, "2026-07-15", curriculum);
  app = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w4l-bounds" },
    verifier,
    repository: repo,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

/** Everything a write could leave behind for the learner: tasks, days, outbox rows and the stream position. */
async function footprint(userId: string): Promise<{ days: number; tasks: number; outbox: number; sequence: number }> {
  const [days] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM program_days WHERE user_id = ${userId}::uuid`;
  const [tasks] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${userId}::uuid`;
  const [outbox] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
  return { days: Number(days.n), tasks: Number(tasks.n), outbox: Number(outbox.n), sequence: await readPlannerStreamSequence(db.sql, userId) };
}

async function post(userId: string, path: string, body: unknown): Promise<{ status: number; message: string }> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKENS[userId]}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { error?: { message?: string } };
  return { status: res.status, message: String(json.error?.message ?? "") };
}

function importedDay(userId: string, date: string, dayNumber: number, tasks: Array<Partial<PlannerProgramDayDto["tasks"][number]>>): PlannerProgramDayDto {
  const id = randomUUID();
  return {
    id,
    userId,
    date,
    dayNumber,
    phase: "temel",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    note: null,
    closedAt: null,
    tasks: tasks.map((over, i) => ({
      id: randomUUID(),
      programDayId: id,
      userId,
      subjectKey: null,
      topicKey: null,
      type: "tekrar" as const,
      title: `Görev ${i + 1}`,
      targetQuestions: null,
      status: "bekliyor" as const,
      cancelNote: null,
      carriedFromTaskId: null,
      carryCount: 0,
      sortOrder: i,
      completedAt: null,
      ...over,
    })),
  };
}

const TOO_LONG: Array<[string, Record<string, unknown>]> = [
  ["title 201 ASCII", { title: "a".repeat(201) }],
  ["title 201 Turkish", { title: "ş".repeat(201) }],
  ["title 201 astral", { title: "\u{1F4DA}".repeat(201) }],
  ["title 500 (the pre-D1 bound)", { title: "a".repeat(500) }],
  ["subjectKey 129", { subjectKey: "k".repeat(129) }],
  ["topicKey 129", { topicKey: "t".repeat(129) }],
];
const EMPTY: Array<[string, Record<string, unknown>]> = [
  ["title empty", { title: "" }],
  ["title whitespace", { title: "   " }],
  ["title missing", { title: undefined }],
  ["title not a string", { title: 42 }],
];

describe("W4-L D1 — the shared entry-point guard", () => {
  it("accepts exactly the contract domain (code points, not UTF-16 units) and names the first violation", () => {
    expect(plannerTaskInputProblem({ title: "a".repeat(200) })).toBeNull();
    expect(plannerTaskInputProblem({ title: "\u{1F4DA}".repeat(200) })).toBeNull(); // 400 UTF-16 units, 200 code points
    expect(plannerTaskInputProblem({ title: "ğ".repeat(200), subjectKey: "k".repeat(128), topicKey: "\u{1F4DA}".repeat(128) })).toBeNull();
    expect(plannerTaskInputProblem({ title: "x", subjectKey: "k".repeat(65) })).toBeNull(); // over the interim D1 bound, valid since D5
    expect(plannerTaskInputProblem({ title: "x", subjectKey: null, topicKey: null })).toBeNull();
    expect(plannerTaskInputProblem({ title: "a".repeat(201) })).toMatch(/200/);
    expect(plannerTaskInputProblem({ title: "x", subjectKey: "k".repeat(129) })).toMatch(/subjectKey.*128/);
    expect(plannerTaskInputProblem({ title: "x", topicKey: 7 })).toMatch(/topicKey/);
    for (const [name, over] of EMPTY) expect(plannerTaskInputProblem({ ...over }), name).toMatch(/title/);
  });
});

describe("W4-L D1 — append refuses an unrepresentable task with a 400 before any write", () => {
  it("every violation is a 400 and leaves tasks, outbox and stream untouched", async () => {
    const before = await footprint(PROVISIONED);
    for (const [name, over] of [...TOO_LONG, ...EMPTY]) {
      const res = await post(PROVISIONED, "/v1/planner/tasks/append", { type: "tekrar", title: "Geçerli", date: "2026-07-20", ...over });
      expect(res.status, name).toBe(400);
    }
    expect(await footprint(PROVISIONED)).toEqual(before);
  });

  it("the boundary values (200-code-point title, 128-char keys) are accepted and emitted", async () => {
    const before = await footprint(PROVISIONED);
    const title = "\u{1F4DA}".repeat(200);
    const res = await fetch(`${base}/v1/planner/tasks/append`, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKENS[PROVISIONED]}`, "content-type": "application/json" },
      body: JSON.stringify({ type: "tekrar", title, subjectKey: "turkce", topicKey: "t".repeat(128), date: "2026-07-20" }),
    });
    expect(res.status).toBe(200);
    expect(await footprint(PROVISIONED)).toEqual({ ...before, tasks: before.tasks + 1, outbox: before.outbox + 1, sequence: before.sequence + 1 });
  });
});

describe("W4-L D1 — import refuses an unrepresentable task with a 400 before the import transaction", () => {
  it("one bad task anywhere refuses the WHOLE import: no day, no task, no event, no stream row", async () => {
    for (const [name, over] of [...TOO_LONG, ...EMPTY]) {
      const program = [
        importedDay(IMPORTER, "2026-08-01", 1, [{}, {}]),
        importedDay(IMPORTER, "2026-08-02", 2, [{}, over]), // the violation sits in the LAST task of the LAST day
      ];
      const res = await post(IMPORTER, "/v1/planner/import", { days: program });
      expect(res.status, name).toBe(400);
      expect(await footprint(IMPORTER), name).toEqual({ days: 0, tasks: 0, outbox: 0, sequence: 0 });
    }
  });

  it("a malformed day date (five-digit year, impossible date) is a 400 before any write (W4-L D8)", async () => {
    for (const date of ["20260-01-01", "2026-13-40", "not-a-date", "2025-02-30", "2025-04-31", "0000-01-01"]) {
      const res = await post(IMPORTER, "/v1/planner/import", { days: [importedDay(IMPORTER, date, 3, [])] });
      expect(res.status, date).toBe(400);
    }
  });

  it("valid calendar dates incl. a leap day are accepted by the import date check", async () => {
    // a learner of its own: the other tests in this file assume IMPORTER starts empty
    const leapUser = LEAP_IMPORTER;
    const res = await post(leapUser, "/v1/planner/import", { days: [importedDay(leapUser, "2028-02-29", 3, [])] });
    expect(res.status).toBe(200);
  });

  it("a day without a tasks array is a 400 (not a server error)", async () => {
    const day = importedDay(IMPORTER, "2026-08-01", 1, []);
    const res = await post(IMPORTER, "/v1/planner/import", { days: [{ ...day, tasks: undefined }] });
    expect(res.status).toBe(400);
    expect(await footprint(IMPORTER)).toEqual({ days: 0, tasks: 0, outbox: 0, sequence: 0 });
  });

  it("a day of 100 tasks at the contract maxima (4-byte titles, 128-char keys) imports and emits ONE valid event", async () => {
    const userId = IMPORTER;
    const tasks = Array.from({ length: 100 }, (_, i) => ({ title: "\u{1F4DA}".repeat(200), subjectKey: "vatandaslik", topicKey: "p".repeat(128), targetQuestions: 32767, sortOrder: i }));
    const res = await post(userId, "/v1/planner/import", { days: [importedDay(userId, "2026-08-03", 3, tasks)] });
    expect(res.status).toBe(200);
    expect(await footprint(userId)).toEqual({ days: 1, tasks: 100, outbox: 1, sequence: 1 });
    const [row] = await db.sql<{ size: number }[]>`SELECT pg_column_size((envelope::text)::jsonb)::int AS size FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
    // the UNCOMPRESSED size the CHECK measures (a stored datum may be TOAST-compressed): over the former 8 KiB and the
    // interim 64 KiB bounds, inside the amended 262 144-byte bound (W4-L D1 amended, §6.1)
    expect(Number(row.size)).toBeGreaterThan(65536);
    expect(Number(row.size)).toBeLessThanOrEqual(262144);
  });
});
