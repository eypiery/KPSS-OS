/**
 * @fileoverview PLANNER-DB-A + PLANNER-DB-UNBLOCK-A — real persistence proofs for
 * the isolated Study Planner database.
 *
 * Verifies: migration from an empty database, 82-day / 399-task atomic provisioning,
 * canonical curriculum-key persistence (never UUIDs), fail-closed resolution +
 * rollback, transaction rollback, concurrency + idempotency, duplicate prevention,
 * carryover (persistence, idempotency, max-carry ceiling), rest days, day sealing,
 * Europe/Istanbul date authority, repository/connection restart persistence,
 * cross-user isolation (IDOR), composite-ownership foreign key rejection, and
 * structural table/FK isolation.
 *
 * Runs against a live external PostgreSQL 16 when TEST_PLANNER_DATABASE_URL is set,
 * otherwise against an embedded PostgreSQL 16 engine (PGlite).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import {
  CANONICAL_SUBJECT_KEYS,
  hasTopic as curriculumHasTopic,
} from "@kpss/curriculum";
import type { TestPostgresInstance } from "./test-pg-helper.js";
import { createTestPlannerDatabase } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
} from "../adapters/providers.js";
import { pingPlannerDb } from "../db/client.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("PLANNER-DB-A: Study Planner DB PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let repo: PostgresPlannerRepository;
  const curriculumProvider = new CanonicalPlannerCurriculumProvider();
  const progressProvider = new InMemoryPlannerProgressProvider();

  const USER_A = "11111111-1111-4000-8000-000000000001";
  const USER_B = "22222222-2222-4000-8000-000000000002";

  beforeAll(async () => {
    dbInstance = await createTestPlannerDatabase();
    // Deterministic starting point regardless of a persistent external test DB.
    await dbInstance.sql`TRUNCATE tasks, program_days`;
    repo = new PostgresPlannerRepository(dbInstance.sql);

    process.stdout.write(
      `[planner-db-a] engine=${dbInstance.engine} realPostgres=${dbInstance.isRealPostgres}\n`,
    );
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.close();
    }
  });

  it("1. Migration from empty DB creates ONLY program_days + tasks, no other domain tables", async () => {
    const isHealthy = await pingPlannerDb(dbInstance.sql);
    expect(isHealthy).toBe(true);

    const rows = await dbInstance.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const names = rows.map((r) => r.table_name);

    expect(names).toContain("program_days");
    expect(names).toContain("tasks");
    for (const forbidden of [
      "settings",
      "subjects",
      "topics",
      "study_sessions",
      "daily_metrics",
      "profiles",
    ]) {
      expect(names).not.toContain(forbidden);
    }
  });

  it("2. Every foreign key stays inside the Planner DB (zero cross-service FKs)", async () => {
    const fks = await dbInstance.sql<{ referenced_table: string }[]>`
      SELECT DISTINCT ccu.table_name AS referenced_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.constraint_column_usage ccu
        ON tc.constraint_name = ccu.constraint_name
       AND tc.table_schema = ccu.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    `;
    const referenced = fks.map((r) => r.referenced_table).sort();
    for (const t of referenced) {
      expect(["program_days", "tasks"]).toContain(t);
    }
  });

  it("3. tasks curriculum columns are TEXT keys, not UUIDs", async () => {
    const cols = await dbInstance.sql<{ column_name: string; data_type: string }[]>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'tasks'
        AND column_name IN ('subject_key', 'topic_key', 'subject_id', 'topic_id')
    `;
    const byName = new Map(cols.map((c) => [c.column_name, c.data_type]));
    expect(byName.get("subject_key")).toBe("text");
    expect(byName.get("topic_key")).toBe("text");
    expect(byName.has("subject_id")).toBe(false);
    expect(byName.has("topic_id")).toBe(false);
  });

  it("4. Initial provisioning atomically creates exactly 82 days and 399 tasks", async () => {
    const res = await repo.ensureProvisioned(USER_A, "2026-07-15", curriculumProvider);

    expect(res.status).toBe("provisioned");
    expect(res.daysCreated).toBe(82);
    expect(res.tasksCreated).toBe(399);

    const [{ count: dayCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM program_days WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(dayCount)).toBe(82);

    const [{ count: taskCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM tasks WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(taskCount)).toBe(399);

    const [{ min_date: minDate, max_date: maxDate }] = await dbInstance.sql<
      { min_date: string; max_date: string }[]
    >`
      SELECT min(date)::text as min_date, max(date)::text as max_date
      FROM program_days WHERE user_id = ${USER_A}::uuid
    `;
    expect(minDate).toBe("2026-07-15");
    expect(maxDate).toBe("2026-10-04");
  });

  it("5. Every persisted subject_key / (subject_key, topic_key) is canonical — zero UUID-derived identity", async () => {
    const tasks = await dbInstance.sql<{ subject_key: string | null; topic_key: string | null }[]>`
      SELECT subject_key, topic_key FROM tasks WHERE user_id = ${USER_A}::uuid
    `;

    let withSubject = 0;
    let withTopic = 0;
    for (const t of tasks) {
      if (t.subject_key !== null) {
        withSubject++;
        expect(UUID_RE.test(t.subject_key)).toBe(false);
        expect([...CANONICAL_SUBJECT_KEYS]).toContain(t.subject_key);
      }
      if (t.topic_key !== null) {
        withTopic++;
        expect(UUID_RE.test(t.topic_key)).toBe(false);
        expect(t.subject_key).not.toBeNull();
        expect(curriculumHasTopic(t.subject_key as string, t.topic_key)).toBe(true);
      }
    }

    expect(withSubject).toBe(276);
    expect(withTopic).toBe(276);
  });

  it("6. Concurrency + idempotency: repeated & parallel ensureProvisioned never duplicates", async () => {
    const sequential = await repo.ensureProvisioned(USER_A, "2026-07-15", curriculumProvider);
    expect(sequential.status).toBe("already_provisioned");

    const results = await Promise.all([
      repo.ensureProvisioned(USER_A, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(USER_A, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(USER_A, "2026-07-15", curriculumProvider),
    ]);
    for (const r of results) {
      expect(r.status).toBe("already_provisioned");
    }

    const [{ count: dayCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM program_days WHERE user_id = ${USER_A}::uuid
    `;
    const [{ count: taskCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM tasks WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(dayCount)).toBe(82);
    expect(Number(taskCount)).toBe(399);
  });

  it("7. Fresh-account concurrent provisioning: exactly one winner, no duplicate rows", async () => {
    const FRESH = "44444444-4444-4000-8000-000000000044";
    const results = await Promise.all([
      repo.ensureProvisioned(FRESH, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(FRESH, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(FRESH, "2026-07-15", curriculumProvider),
    ]);

    const provisioned = results.filter((r) => r.status === "provisioned").length;
    const already = results.filter((r) => r.status === "already_provisioned").length;
    expect(provisioned).toBe(1);
    expect(already).toBe(2);

    const [{ count: dayCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM program_days WHERE user_id = ${FRESH}::uuid
    `;
    const [{ count: taskCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM tasks WHERE user_id = ${FRESH}::uuid
    `;
    expect(Number(dayCount)).toBe(82);
    expect(Number(taskCount)).toBe(399);
  });

  it("8. Fail-closed: an unresolvable required curriculum reference rolls the whole program back", async () => {
    const UNRESOLVED_USER = "55555555-5555-4000-8000-000000000055";
    const brokenCurriculum = {
      resolveSubjectKey: () => null,
      hasTopic: () => false,
    };

    await expect(
      repo.ensureProvisioned(UNRESOLVED_USER, "2026-07-15", brokenCurriculum),
    ).rejects.toThrow(/Kanonik müfredat çözümlenemedi/);

    const [{ count: dayCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM program_days WHERE user_id = ${UNRESOLVED_USER}::uuid
    `;
    const [{ count: taskCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM tasks WHERE user_id = ${UNRESOLVED_USER}::uuid
    `;
    expect(Number(dayCount)).toBe(0);
    expect(Number(taskCount)).toBe(0);
  });

  it("9. Provisioning transaction rollback: a mid-flight failure leaves zero rows", async () => {
    const FAILING_USER = "33333333-3333-4000-8000-000000000003";
    const failingCurriculum = {
      resolveSubjectKey: () => "matematik",
      hasTopic: () => {
        throw new Error("Simulated transient failure during topic resolution");
      },
    };

    await expect(
      repo.ensureProvisioned(FAILING_USER, "2026-07-15", failingCurriculum),
    ).rejects.toThrow("Simulated transient failure");

    const [{ count: dayCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM program_days WHERE user_id = ${FAILING_USER}::uuid
    `;
    const [{ count: taskCount }] = await dbInstance.sql<{ count: string }[]>`
      SELECT count(*)::text as count FROM tasks WHERE user_id = ${FAILING_USER}::uuid
    `;
    expect(Number(dayCount)).toBe(0);
    expect(Number(taskCount)).toBe(0);
  });

  it("10. Database-level CHECK rejects a non-canonical subject_key", async () => {
    const day1A = await repo.getProgramDay(USER_A, 1);
    await expect(
      dbInstance.sql`
        INSERT INTO tasks (user_id, program_day_id, subject_key, type, title, status, sort_order)
        VALUES (${USER_A}::uuid, ${day1A!.id}::uuid, 'not-a-subject', 'konu_calisma', 'bad', 'bekliyor', 900)
      `,
    ).rejects.toThrow();
  });

  it("11. Program overview + program day persist and read back identically", async () => {
    const overview = await repo.getProgramOverview(USER_A);
    expect(overview.totalDays).toBe(82);
    expect(overview.days.length).toBe(82);
    expect(overview.days[0].date).toBe("2026-07-15");
    expect(overview.days[81].date).toBe("2026-10-04");

    const day1 = await repo.getProgramDay(USER_A, 1);
    expect(day1).not.toBeNull();
    expect(day1!.dayNumber).toBe(1);
    expect(day1!.date).toBe("2026-07-15");
    expect(day1!.tasks.length).toBeGreaterThan(0);
    expect(day1!.tasks.every((t) => t.status === "bekliyor")).toBe(true);

    const withCurriculum = day1!.tasks.find((t) => t.subjectKey !== null);
    expect(withCurriculum).toBeDefined();
    expect([...CANONICAL_SUBJECT_KEYS]).toContain(withCurriculum!.subjectKey);

    const dayByDate = await repo.getProgramDayByDate(USER_A, "2026-07-15");
    expect(dayByDate!.id).toBe(day1!.id);
  });

  it("12. Task status update persists in PostgreSQL", async () => {
    const day1 = await repo.getProgramDay(USER_A, 1);
    const task = day1!.tasks[0];

    const updated = await repo.setTaskStatus(USER_A, task.id, { status: "tamamlandi" });
    expect(updated.status).toBe("tamamlandi");
    expect(updated.completedAt).not.toBeNull();

    const reloaded = await repo.getProgramDay(USER_A, 1);
    expect(reloaded!.tasks.find((t) => t.id === task.id)!.status).toBe("tamamlandi");
  });

  it("13. Rest day declaration persists and moves pending tasks to the next day", async () => {
    const day2 = await repo.getProgramDay(USER_A, 2);
    expect(day2!.isRestDay).toBe(false);
    const pendingBefore = day2!.tasks.filter((t) => t.status === "bekliyor").length;
    expect(pendingBefore).toBeGreaterThan(0);

    await repo.declareRestDay(USER_A, day2!.id);

    const day2After = await repo.getProgramDay(USER_A, 2);
    expect(day2After!.isRestDay).toBe(true);
    expect(day2After!.tasks.every((t) => t.status === "devredildi")).toBe(true);

    const day3 = await repo.getProgramDay(USER_A, 3);
    const carried = day3!.tasks.filter((t) => t.carriedFromTaskId !== null);
    expect(carried.length).toBe(pendingBefore);
    // Carried tasks keep their canonical curriculum keys.
    for (const c of carried) {
      if (c.subjectKey !== null) {
        expect([...CANONICAL_SUBJECT_KEYS]).toContain(c.subjectKey);
      }
    }

    await expect(repo.declareRestDay(USER_A, day2!.id)).rejects.toThrow();
  });

  it("14. Carryover persists pending tasks to the next day and increments carryCount", async () => {
    const day4 = await repo.getProgramDay(USER_A, 4);
    const pendingCount = day4!.tasks.filter((t) => t.status === "bekliyor").length;
    expect(pendingCount).toBeGreaterThan(0);

    const carried = await repo.carryOverPendingTasks(USER_A, day4!.date, progressProvider);
    expect(carried).toBe(pendingCount);

    const day5 = await repo.getProgramDay(USER_A, 5);
    const carriedToDay5 = day5!.tasks.filter((t) => t.carriedFromTaskId !== null);
    expect(carriedToDay5.length).toBe(pendingCount);
    expect(carriedToDay5.every((t) => t.carryCount === 1)).toBe(true);

    const day4After = await repo.getProgramDay(USER_A, 4);
    expect(day4After!.tasks.every((t) => t.status !== "bekliyor")).toBe(true);
  });

  it("14b. a day read breaks sort_order ties (a carried task reuses its source's sort_order) by task id — the W4-O read model's order", async () => {
    // A carried task keeps its source task's sort_order and the uniqueness index exempts carried rows, so a day that
    // received a carry-over holds duplicate sort_orders. Plant one tie whose id order is the REVERSE of insertion order:
    // the carried row is inserted AFTER the native one but has the lowest possible id.
    const day5 = await repo.getProgramDay(USER_A, 5);
    const day3 = await repo.getProgramDay(USER_A, 3);
    const native = day5!.tasks.find((t) => t.carriedFromTaskId === null)!;
    const tieId = "00000000-0000-4000-8000-0000000014b0";
    await dbInstance.sql`
      INSERT INTO tasks (id, user_id, program_day_id, type, title, status, carried_from_task_id, carry_count, sort_order)
      VALUES (${tieId}::uuid, ${USER_A}::uuid, ${day5!.id}::uuid, 'tekrar', 'W4-O tie', 'bekliyor', ${day3!.tasks[0].id}::uuid, 1, ${native.sortOrder})
    `;
    const byTie = (a: { sortOrder: number; id: string }, b: { sortOrder: number; id: string }) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    for (const day of [await repo.getProgramDay(USER_A, 5), await repo.getProgramDayByDate(USER_A, day5!.date)]) {
      const ids = day!.tasks.map((t) => t.id);
      expect(ids).toEqual([...day!.tasks].sort(byTie).map((t) => t.id));
      expect(ids.indexOf(tieId)).toBeGreaterThanOrEqual(0);
      expect(ids.indexOf(tieId)).toBeLessThan(ids.indexOf(native.id));
    }
    await dbInstance.sql`DELETE FROM tasks WHERE id = ${tieId}::uuid`;
  });

  it("15. Carryover is idempotent: re-running for the same closing date adds nothing", async () => {
    const day5 = await repo.getProgramDay(USER_A, 5);
    const day6Before = await repo.getProgramDay(USER_A, 6);
    const carriedBefore = day6Before!.tasks.filter((t) => t.carriedFromTaskId !== null).length;

    const first = await repo.carryOverPendingTasks(USER_A, day5!.date, progressProvider);
    const second = await repo.carryOverPendingTasks(USER_A, day5!.date, progressProvider);
    expect(second).toBe(0);

    const day6After = await repo.getProgramDay(USER_A, 6);
    const carriedAfter = day6After!.tasks.filter((t) => t.carriedFromTaskId !== null).length;
    expect(carriedAfter).toBe(carriedBefore + first);
  });

  it("16. Max-carry ceiling: a task carried twice (carryCount=2) is blocked from a third carryover", async () => {
    const day20 = await repo.getProgramDay(USER_A, 20);
    const seed = day20!.tasks.find((t) => t.status === "bekliyor");
    expect(seed).toBeDefined();

    await repo.carryOverPendingTasks(USER_A, day20!.date, progressProvider);
    const day21 = await repo.getProgramDay(USER_A, 21);
    const gen1 = day21!.tasks.find((t) => t.carriedFromTaskId === seed!.id);
    expect(gen1).toBeDefined();
    expect(gen1!.carryCount).toBe(1);

    await repo.carryOverPendingTasks(USER_A, day21!.date, progressProvider);
    const day22 = await repo.getProgramDay(USER_A, 22);
    const gen2 = day22!.tasks.find((t) => t.carriedFromTaskId === gen1!.id);
    expect(gen2).toBeDefined();
    expect(gen2!.carryCount).toBe(2);

    await repo.carryOverPendingTasks(USER_A, day22!.date, progressProvider);
    const day23 = await repo.getProgramDay(USER_A, 23);
    expect(day23!.tasks.find((t) => t.carriedFromTaskId === gen2!.id)).toBeUndefined();

    const day22After = await repo.getProgramDay(USER_A, 22);
    expect(day22After!.tasks.find((t) => t.id === gen2!.id)!.status).toBe("bekliyor");

    // Carry count ceiling is also enforced at the database layer.
    await expect(dbInstance.sql`
      INSERT INTO tasks (user_id, program_day_id, type, title, status, carry_count, sort_order)
      VALUES (${USER_A}::uuid, ${day23!.id}::uuid, 'konu_calisma', 'over-ceiling', 'bekliyor', 3, 999)
    `).rejects.toThrow();
  });

  it("17. Day sealing persists closedAt exactly once", async () => {
    const day4 = await repo.getProgramDay(USER_A, 4);
    expect(day4!.closedAt).toBeNull();

    expect(await repo.sealDay(USER_A, day4!.date)).toBe(true);

    const day4After = await repo.getProgramDay(USER_A, 4);
    expect(day4After!.closedAt).not.toBeNull();

    expect(await repo.sealDay(USER_A, day4!.date)).toBe(false);
  });

  it("18. Repository recreation + fresh connection see identical committed data", async () => {
    const recreatedRepo = new PostgresPlannerRepository(dbInstance.sql);
    const overview = await recreatedRepo.getProgramOverview(USER_A);
    expect(overview.totalDays).toBe(82);

    if (dbInstance.isRealPostgres) {
      const restartSql = postgres(
        process.env.TEST_PLANNER_DATABASE_URL ?? (process.env.PLANNER_DATABASE_URL as string),
        { max: 2, connect_timeout: 3, onnotice: () => {} },
      );
      try {
        const restartRepo = new PostgresPlannerRepository(restartSql);
        const restartOverview = await restartRepo.getProgramOverview(USER_A);
        expect(restartOverview.totalDays).toBe(82);
        expect(restartOverview.days[0].date).toBe("2026-07-15");
      } finally {
        await restartSql.end({ timeout: 1 });
      }
    }
  });

  it("19. Cross-user isolation: User B cannot read or mutate User A's program", async () => {
    const overviewB = await repo.getProgramOverview(USER_B);
    expect(overviewB.totalDays).toBe(0);

    const day1A = await repo.getProgramDay(USER_A, 1);
    expect(await repo.getProgramDay(USER_B, 1)).toBeNull();

    await expect(
      repo.setTaskStatus(USER_B, day1A!.tasks[0].id, { status: "tamamlandi" }),
    ).rejects.toThrow("Görev bulunamadı.");

    await expect(repo.declareRestDay(USER_B, day1A!.id)).rejects.toThrow(
      "Program günü bulunamadı.",
    );

    expect(await repo.sealDay(USER_B, "2026-07-15")).toBe(false);
    expect(await repo.carryOverPendingTasks(USER_B, "2026-07-15", progressProvider)).toBe(0);
  });

  it("20. Composite ownership FK rejects a User B task attached to User A's program day", async () => {
    const day1A = await repo.getProgramDay(USER_A, 1);
    expect(day1A).not.toBeNull();

    await expect(
      dbInstance.sql`
        INSERT INTO tasks (user_id, program_day_id, type, title, status, sort_order)
        VALUES (${USER_B}::uuid, ${day1A!.id}::uuid, 'konu_calisma', 'rogue', 'bekliyor', 1)
      `,
    ).rejects.toThrow();
  });

  it("21. Europe/Istanbul date authority: 00:30 TRT resolves to the next calendar day", () => {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    // 2026-07-15T21:30:00Z == 2026-07-16T00:30:00+03:00
    expect(formatter.format(new Date("2026-07-15T21:30:00.000Z"))).toBe("2026-07-16");
    // Winter offset (+03:00 year-round in Türkiye): 2026-01-31T21:30:00Z -> 2026-02-01
    expect(formatter.format(new Date("2026-01-31T21:30:00.000Z"))).toBe("2026-02-01");
  });

  it("22. Health readiness reflects real DB connectivity (up = ok, down = not ready)", async () => {
    expect(await pingPlannerDb(dbInstance.sql)).toBe(true);

    const deadSql = postgres("postgresql://nobody:nobody@127.0.0.1:1/nonexistent", {
      connect_timeout: 1,
      max: 1,
      onnotice: () => {},
    });
    try {
      expect(await pingPlannerDb(deadSql)).toBe(false);
    } finally {
      await deadSql.end({ timeout: 1 }).catch(() => undefined);
    }
  });

  // ---- PLANNER-CUTOVER-A repository surface ----

  it("23. reconcileTasks: soru_cozumu task auto-completes and reverts from question totals", async () => {
    const day30 = await repo.getProgramDay(USER_A, 30);
    const soru = day30!.tasks.find((t) => t.type === "soru_cozumu" && t.targetQuestions !== null);
    expect(soru).toBeDefined();
    const target = soru!.targetQuestions!;

    progressProvider.setTaskCount(soru!.id, target);
    const up = await repo.reconcileTasks(USER_A, [soru!.id], progressProvider);
    expect(up.reconciled[0]).toMatchObject({ taskId: soru!.id, status: "tamamlandi", changed: true });
    expect(up.affectedDates).toContain(day30!.date);
    expect((await repo.getProgramDay(USER_A, 30))!.tasks.find((t) => t.id === soru!.id)!.status).toBe(
      "tamamlandi",
    );

    progressProvider.setTaskCount(soru!.id, Math.max(0, target - 1));
    const down = await repo.reconcileTasks(USER_A, [soru!.id], progressProvider);
    expect(down.reconciled[0]).toMatchObject({ status: "bekliyor", changed: true });

    progressProvider.setTaskCount(soru!.id, 0);
  });

  it("24. reconcileTasks ignores non-soru tasks and is cross-user safe", async () => {
    const day31 = await repo.getProgramDay(USER_A, 31);
    const konu = day31!.tasks.find((t) => t.type !== "soru_cozumu");
    const res = await repo.reconcileTasks(USER_A, [konu!.id], progressProvider);
    expect(res.reconciled[0].changed).toBe(false);

    const day1A = await repo.getProgramDay(USER_A, 1);
    const bRes = await repo.reconcileTasks(USER_B, [day1A!.tasks[0].id], progressProvider);
    expect(bRes.reconciled).toEqual([]);
  });

  it("25. getDayMetricsInput exposes only Planner-owned raw state", async () => {
    const m = await repo.getDayMetricsInput(USER_A, "2026-07-15");
    expect(m.exists).toBe(true);
    expect(m.programStarted).toBe(true);
    expect(m.tasksTotal).toBeGreaterThan(0);
    expect(typeof m.tasksCompleted).toBe("number");
    expect(typeof m.tasksCarried).toBe("number");
    expect(["temel", "gelisim", "deneme", "taper", "sinav"]).toContain(m.phase);

    const none = await repo.getDayMetricsInput(USER_B, "2026-07-15");
    expect(none.exists).toBe(false);
    expect(none.programStarted).toBe(false);
    expect(none.phase).toBeNull();
  });

  it("26. getDayStates returns per-day neutral + completed-task flags through a date", async () => {
    const states = await repo.getDayStates(USER_A, "2026-07-20");
    expect(states.length).toBe(6);
    expect(states[0].date).toBe("2026-07-15");
    for (const s of states) {
      expect(typeof s.isNeutral).toBe("boolean");
      expect(typeof s.hasCompletedTask).toBe("boolean");
    }
    expect(await repo.getDayStates(USER_B, "2026-10-04")).toEqual([]);
  });

  it("27. appendTask adds a Planner-owned task to a day with the next sort order", async () => {
    const before = await repo.getProgramDay(USER_A, 40);
    const maxSort = Math.max(...before!.tasks.map((t) => t.sortOrder));

    const appended = await repo.appendTask(USER_A, "2026-07-15", {
      type: "deneme_analizi",
      title: "Deneme analizi",
      date: before!.date,
    });
    expect(appended.sortOrder).toBe(maxSort + 1);
    expect(appended.status).toBe("bekliyor");

    const after = await repo.getProgramDay(USER_A, 40);
    expect(after!.tasks.some((t) => t.id === appended.id)).toBe(true);

    await expect(
      repo.appendTask(USER_A, "2026-07-15", { type: "tekrar", title: "x", date: "2020-01-01" }),
    ).rejects.toThrow();
  });

  it("28b. getRangeSummary / getRangeTasks / getCarryBlockedTasks aggregate Planner state", async () => {
    const summary = await repo.getRangeSummary(USER_A, "2026-07-15", "2026-07-21");
    expect(summary.tasksTotal).toBeGreaterThan(0);
    expect(typeof summary.questionsTarget).toBe("number");
    expect(Object.keys(summary.targetBySubjectKey).length).toBeGreaterThan(0);
    for (const key of Object.keys(summary.targetBySubjectKey)) {
      expect([...CANONICAL_SUBJECT_KEYS]).toContain(key);
    }

    const rangeTasks = await repo.getRangeTasks(USER_A, "2026-07-15", "2026-07-16");
    expect(rangeTasks.length).toBeGreaterThan(0);
    expect(rangeTasks.every((t) => t.date >= "2026-07-15" && t.date <= "2026-07-16")).toBe(true);

    // days 21/22 hold carryCount=2 pending tasks from test 16 -> carry-blocked
    const blocked = await repo.getCarryBlockedTasks(USER_A, progressProvider);
    expect(blocked.some((t) => t.carryCount >= 2)).toBe(true);
  });

  it("28c. appendTask dedupeByTitle returns the existing task instead of duplicating", async () => {
    const first = await repo.appendTask(USER_A, "2026-07-15", {
      type: "tekrar",
      title: "Tekrar Temizleme Bloğu",
      date: "2026-07-15",
      dedupeByTitle: true,
    });
    const second = await repo.appendTask(USER_A, "2026-07-15", {
      type: "tekrar",
      title: "Tekrar Temizleme Bloğu",
      date: "2026-07-15",
      dedupeByTitle: true,
    });
    expect(second.id).toBe(first.id);
  });

  it("29. export -> wipe -> import round-trips days, tasks, carry lineage and canonical keys", async () => {
    const IMPORT_USER = "66666666-6666-4000-8000-000000000066";
    await repo.ensureProvisioned(IMPORT_USER, "2026-07-15", curriculumProvider);
    // create carry lineage: day 1 -> day 2
    await repo.carryOverPendingTasks(IMPORT_USER, "2026-07-15", progressProvider);

    const snapshot = await repo.exportProgram(IMPORT_USER);
    expect(snapshot.days.length).toBe(82);
    const carried = snapshot.days.flatMap((d) => d.tasks).filter((t) => t.carriedFromTaskId !== null);
    expect(carried.length).toBeGreaterThan(0);

    await dbInstance.sql`DELETE FROM tasks WHERE user_id = ${IMPORT_USER}::uuid`;
    await dbInstance.sql`DELETE FROM program_days WHERE user_id = ${IMPORT_USER}::uuid`;
    expect((await repo.getProgramOverview(IMPORT_USER)).totalDays).toBe(0);

    const res = await repo.importProgram(IMPORT_USER, snapshot.days);
    expect(res.daysImported).toBe(82);
    expect(res.tasksImported).toBe(snapshot.days.flatMap((d) => d.tasks).length);

    const restored = await repo.exportProgram(IMPORT_USER);
    expect(restored.days.length).toBe(82);
    const restoredCarried = restored.days
      .flatMap((d) => d.tasks)
      .filter((t) => t.carriedFromTaskId !== null);
    expect(restoredCarried.length).toBe(carried.length);
    const withSubject = restored.days.flatMap((d) => d.tasks).filter((t) => t.subjectKey !== null);
    for (const t of withSubject.slice(0, 20)) {
      expect(CANONICAL_SUBJECT_KEYS).toContain(t.subjectKey as string);
    }
  });

  it("30. getPendingClosures returns the fair, per-user-windowed cross-user closing backlog", async () => {
    const P1 = "77777777-7777-4000-8000-000000000077";
    const P2 = "88888888-8888-4000-8000-000000000088";
    await repo.ensureProvisioned(P1, "2026-07-15", curriculumProvider);
    await repo.ensureProvisioned(P2, "2026-07-15", curriculumProvider);
    // P1 already sealed its oldest overdue day; P2 sealed nothing.
    await repo.sealDay(P1, "2026-07-15");

    const items = await repo.getPendingClosures("2026-07-18", 2, 50);
    const forP1 = items.filter((i) => i.userId === P1).map((i) => i.closingDate);
    const forP2 = items.filter((i) => i.userId === P2).map((i) => i.closingDate);
    expect(forP1).toEqual(["2026-07-16", "2026-07-17"]);
    expect(forP2).toEqual(["2026-07-15", "2026-07-16"]);

    // rn asc, date asc: every user's oldest overdue day precedes any user's 2nd
    const p1First = items.findIndex((i) => i.userId === P1 && i.closingDate === "2026-07-16");
    const p2Second = items.findIndex((i) => i.userId === P2 && i.closingDate === "2026-07-16");
    expect(p1First).toBeGreaterThanOrEqual(0);
    expect(p1First).toBeLessThan(p2Second);

    // global cap is honoured
    expect((await repo.getPendingClosures("2026-07-18", 2, 1)).length).toBe(1);

    // nothing is overdue before the program's first day
    expect(await repo.getPendingClosures("2026-07-15", 2, 50)).toEqual([]);

    await dbInstance.sql`DELETE FROM tasks WHERE user_id = ANY(${[P1, P2]}::uuid[])`;
    await dbInstance.sql`DELETE FROM program_days WHERE user_id = ANY(${[P1, P2]}::uuid[])`;
  });
});
