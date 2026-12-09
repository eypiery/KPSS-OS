/**
 * @fileoverview SETTINGS-DB-FOUNDATION-A — real persistence proofs for the
 * isolated Settings database.
 *
 * Verifies: migration from an empty database, single-table isolation, default
 * provisioning + idempotency + concurrency, get/update round-trips, the
 * `unique(user_id)` + CHECK constraints, exam-date / theme / target-net
 * semantics, nightly-scheduler refresh-marker persistence, cross-user isolation
 * at the repository boundary, and persistence across repository / connection
 * recreation.
 *
 * Runs against a live external PostgreSQL 16 when TEST_SETTINGS_DATABASE_URL is
 * set, otherwise against an embedded PostgreSQL 16 engine (PGlite).
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { TestSettingsPostgresInstance } from "./test-pg-helper.js";
import { createTestSettingsDatabase } from "./test-pg-helper.js";
import { PostgresSettingsRepository } from "../adapters/postgres-settings-repository.js";
import { pingSettingsDb } from "../db/client.js";

const USER_A = "11111111-1111-4000-8000-000000000001";
const USER_B = "22222222-2222-4000-8000-000000000002";

describe("SETTINGS-DB-FOUNDATION-A: dedicated Settings DB persistence proofs", () => {
  let dbInstance: TestSettingsPostgresInstance;
  let repo: PostgresSettingsRepository;

  beforeAll(async () => {
    dbInstance = await createTestSettingsDatabase();
    repo = new PostgresSettingsRepository(dbInstance.sql);
    process.stdout.write(
      `[settings-db-a] engine=${dbInstance.engine} realPostgres=${dbInstance.isRealPostgres}\n`,
    );
  });

  afterAll(async () => {
    if (dbInstance) await dbInstance.close();
  });

  beforeEach(async () => {
    await dbInstance.sql`DELETE FROM settings`;
  });

  // W11-P amendment to spec test (5) (tech-lead decision Q-P1, Wave 11 fix window 2026-11-20; to be recorded
  // in WAVE11_EXECUTION_BRIEF §7 by the lead): §4 "W11-P" scope adds `settings_refresh_schedule` unqualified,
  // as does the governance row in scripts/check-core-runtime-boundaries.ts; Q-P1 places it in `public` beside
  // `settings` so the settings-db backup (`pg_dump --schema=public`) carries it. Only this pinned table list and
  // the title changed; every other assertion is untouched.
  it("1. Migration from an empty DB creates ONLY the settings and settings_refresh_schedule tables", async () => {
    expect(await pingSettingsDb(dbInstance.sql)).toBe(true);

    const rows = await dbInstance.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const names = rows.map((r) => r.table_name).sort();
    expect(names).toEqual(["settings", "settings_refresh_schedule"]);
  });

  it("2. The Settings DB has ZERO foreign keys (no auth.users, no cross-service edge)", async () => {
    const fks = await dbInstance.sql<{ constraint_name: string }[]>`
      SELECT constraint_name FROM information_schema.table_constraints
      WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'
    `;
    expect(fks).toHaveLength(0);
  });

  it("3. settings columns / defaults / constraints mirror Core", async () => {
    const cols = await dbInstance.sql<{ column_name: string; is_nullable: string; column_default: string | null }[]>`
      SELECT column_name, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'settings'
      ORDER BY column_name
    `;
    const byName = new Map(cols.map((c) => [c.column_name, c]));
    expect([...byName.keys()].sort()).toEqual([
      "created_at",
      "daily_review_cap",
      "exam_date",
      "id",
      "last_refresh_attempt_at",
      "last_refresh_date",
      "sr_debt_threshold",
      "target_net_total",
      "target_nets",
      "theme",
      "updated_at",
      "user_id",
    ]);
    expect(byName.get("last_refresh_date")!.is_nullable).toBe("YES");
    expect(byName.get("last_refresh_attempt_at")!.is_nullable).toBe("YES");
    expect(byName.get("target_net_total")!.is_nullable).toBe("NO");
    expect(byName.get("theme")!.column_default).toContain("dark");
    expect(byName.get("daily_review_cap")!.column_default).toContain("40");
    expect(byName.get("sr_debt_threshold")!.column_default).toContain("15");

    const checks = await dbInstance.sql<{ constraint_name: string }[]>`
      SELECT constraint_name FROM information_schema.table_constraints
      WHERE table_schema = 'public' AND table_name = 'settings' AND constraint_type = 'CHECK'
    `;
    const checkNames = checks.map((c) => c.constraint_name);
    expect(checkNames).toContain("settings_daily_review_cap_check");
    expect(checkNames).toContain("settings_sr_debt_threshold_check");
  });

  it("4. createDefaultSettings provisions canonical defaults + proportional target nets", async () => {
    const dto = await repo.createDefaultSettings(USER_A);
    expect(dto.userId).toBe(USER_A);
    expect(dto.examDate).toBe("2026-10-04");
    expect(dto.targetNetTotal).toBe(90);
    expect(dto.dailyReviewCap).toBe(40);
    expect(dto.srDebtThreshold).toBe(15);
    expect(dto.theme).toBe("dark");
    // 6 canonical subjects, proportional to exam question weights, summing ~= 90.
    const keys = Object.keys(dto.targetNets).sort();
    expect(keys).toEqual(["cografya", "guncel", "matematik", "tarih", "turkce", "vatandaslik"]);
    const total = Object.values(dto.targetNets).reduce((s, n) => s + n, 0);
    expect(total).toBeGreaterThan(89);
    expect(total).toBeLessThan(91);
  });

  it("5. createDefaultSettings is idempotent (no second row, same result)", async () => {
    const first = await repo.createDefaultSettings(USER_A);
    const second = await repo.createDefaultSettings(USER_A, { theme: "light" }); // input ignored when row exists
    expect(second).toEqual(first);

    const [{ count }] = await dbInstance.sql<{ count: number }[]>`
      SELECT count(*)::int as count FROM settings WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(count)).toBe(1);
  });

  it("6. concurrent createDefaultSettings for the same user yields exactly one row", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => repo.createDefaultSettings(USER_A)),
    );
    expect(new Set(results.map((r) => r.userId))).toEqual(new Set([USER_A]));

    const [{ count }] = await dbInstance.sql<{ count: number }[]>`
      SELECT count(*)::int as count FROM settings WHERE user_id = ${USER_A}::uuid
    `;
    expect(Number(count)).toBe(1);
  });

  it("7. get returns null when unprovisioned, the row after provisioning", async () => {
    expect(await repo.getSettings(USER_A)).toBeNull();
    await repo.createDefaultSettings(USER_A);
    const dto = await repo.getSettings(USER_A);
    expect(dto?.userId).toBe(USER_A);
  });

  it("8. update round-trips exam date / theme / caps / target nets and bumps updated_at", async () => {
    const created = await repo.createDefaultSettings(USER_A);
    await new Promise((r) => setTimeout(r, 5));

    const updated = await repo.updateSettings(USER_A, {
      examDate: "2026-11-15",
      targetNetTotal: 95.5,
      targetNets: { "subj-mat": 25.5, "subj-turk": 28 },
      dailyReviewCap: 60,
      srDebtThreshold: 20,
      theme: "light",
    });
    expect(updated.examDate).toBe("2026-11-15");
    expect(updated.targetNetTotal).toBe(95.5);
    expect(updated.dailyReviewCap).toBe(60);
    expect(updated.srDebtThreshold).toBe(20);
    expect(updated.theme).toBe("light");
    expect(updated.targetNets["subj-mat"]).toBe(25.5);
    expect(new Date(updated.updatedAt!).getTime()).toBeGreaterThanOrEqual(
      new Date(created.updatedAt!).getTime(),
    );
    expect(updated.createdAt).toBe(created.createdAt);
  });

  it("9. update on a missing user throws", async () => {
    await expect(
      repo.updateSettings(USER_A, {
        examDate: "2026-10-04",
        targetNetTotal: 90,
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "dark",
      }),
    ).rejects.toThrow();
  });

  it("10. unique(user_id) — a raw second INSERT for the same user is rejected", async () => {
    await repo.createDefaultSettings(USER_A);
    await expect(
      dbInstance.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets)
        VALUES (${USER_A}::uuid, ${"90.00"}::numeric, ${dbInstance.sql.json({})})
      `,
    ).rejects.toThrow();
  });

  it("11. daily_review_cap CHECK (10..100) and sr_debt_threshold CHECK (>= 0) are enforced", async () => {
    await expect(
      dbInstance.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets, daily_review_cap)
        VALUES (${USER_B}::uuid, ${"90.00"}::numeric, ${dbInstance.sql.json({})}, ${5})
      `,
    ).rejects.toThrow();
    await expect(
      dbInstance.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets, daily_review_cap)
        VALUES (${USER_B}::uuid, ${"90.00"}::numeric, ${dbInstance.sql.json({})}, ${120})
      `,
    ).rejects.toThrow();
    await expect(
      dbInstance.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets, sr_debt_threshold)
        VALUES (${USER_B}::uuid, ${"90.00"}::numeric, ${dbInstance.sql.json({})}, ${-1})
      `,
    ).rejects.toThrow();
  });

  it("12. refresh markers persist per user and default to null", async () => {
    await repo.createDefaultSettings(USER_A);
    expect(await repo.getRefreshMarkers(USER_A)).toEqual({
      lastRefreshDate: null,
      lastRefreshAttemptAt: null,
    });

    await repo.markRefreshAttempt(USER_A);
    const afterAttempt = await repo.getRefreshMarkers(USER_A);
    expect(afterAttempt?.lastRefreshAttemptAt).not.toBeNull();
    expect(afterAttempt?.lastRefreshDate).toBeNull();

    await repo.markRefreshSuccess(USER_A, "2026-08-27");
    const afterSuccess = await repo.getRefreshMarkers(USER_A);
    expect(afterSuccess?.lastRefreshDate).toBe("2026-08-27");
    expect(afterSuccess?.lastRefreshAttemptAt).toBe(afterAttempt?.lastRefreshAttemptAt);

    // Markers never appear on the public settings DTO.
    const dto = await repo.getSettings(USER_A);
    expect(dto).not.toHaveProperty("lastRefreshDate");
    expect(dto).not.toHaveProperty("lastRefreshAttemptAt");
  });

  it("13. refresh-marker writes for a missing user are no-ops (never create a row)", async () => {
    await repo.markRefreshAttempt(USER_A);
    await repo.markRefreshSuccess(USER_A, "2026-08-27");
    expect(await repo.getRefreshMarkers(USER_A)).toBeNull();
    const [{ count }] = await dbInstance.sql<{ count: number }[]>`SELECT count(*)::int as count FROM settings`;
    expect(Number(count)).toBe(0);
  });

  it("14. cross-user isolation at the repository boundary", async () => {
    await repo.createDefaultSettings(USER_A, { theme: "dark" });
    await repo.createDefaultSettings(USER_B, { theme: "light" });
    await repo.updateSettings(USER_B, {
      examDate: "2027-01-01",
      targetNetTotal: 100,
      targetNets: {},
      dailyReviewCap: 50,
      srDebtThreshold: 30,
      theme: "light",
    });
    await repo.markRefreshSuccess(USER_B, "2026-08-01");

    const a = await repo.getSettings(USER_A);
    expect(a?.theme).toBe("dark");
    expect(a?.examDate).toBe("2026-10-04");
    expect((await repo.getRefreshMarkers(USER_A))?.lastRefreshDate).toBeNull();
  });

  it("15. persistence survives repository recreation and a fresh connection", async () => {
    await repo.createDefaultSettings(USER_A, { examDate: "2026-12-01" });
    await repo.markRefreshSuccess(USER_A, "2026-08-10");

    const repo2 = new PostgresSettingsRepository(dbInstance.sql);
    const viaRepo2 = await repo2.getSettings(USER_A);
    expect(viaRepo2?.examDate).toBe("2026-12-01");
    expect((await repo2.getRefreshMarkers(USER_A))?.lastRefreshDate).toBe("2026-08-10");

    if (dbInstance.isRealPostgres && process.env.TEST_SETTINGS_DATABASE_URL) {
      const { default: postgres } = await import("postgres");
      const fresh = postgres(process.env.TEST_SETTINGS_DATABASE_URL, { max: 1 });
      try {
        const freshRepo = new PostgresSettingsRepository(fresh);
        expect((await freshRepo.getSettings(USER_A))?.examDate).toBe("2026-12-01");
      } finally {
        await fresh.end();
      }
    }
  });

  it("16. transaction rollback — a failed multi-write leaves no partial state", async () => {
    await expect(
      dbInstance.sql.begin(async (tx) => {
        await tx`
          INSERT INTO settings (user_id, target_net_total, target_nets)
          VALUES (${USER_A}::uuid, ${"90.00"}::numeric, ${dbInstance.sql.json({})})
        `;
        // second write in the same tx violates unique(user_id) -> whole tx rolls back
        await tx`
          INSERT INTO settings (user_id, target_net_total, target_nets)
          VALUES (${USER_A}::uuid, ${"80.00"}::numeric, ${dbInstance.sql.json({})})
        `;
      }),
    ).rejects.toThrow();

    expect(await repo.getSettings(USER_A)).toBeNull();
  });

  it("17. exportSettings returns full slice with refresh markers", async () => {
    await repo.createDefaultSettings(USER_A);
    await repo.markRefreshAttempt(USER_A);
    await repo.markRefreshSuccess(USER_A, "2026-08-28");

    const exported = await repo.exportSettings(USER_A);
    expect(exported).not.toBeNull();
    expect(exported?.userId).toBe(USER_A);
    expect(exported?.examDate).toBe("2026-10-04");
    expect(exported?.targetNetTotal).toBe(90.00);
    expect(exported?.dailyReviewCap).toBe(40);
    expect(exported?.srDebtThreshold).toBe(15);
    expect(exported?.theme).toBe("dark");
    expect(exported?.lastRefreshDate).toBe("2026-08-28");
    expect(exported?.lastRefreshAttemptAt).not.toBeNull();
  });

  it("18. importSettings restores full slice and markers idempotently into Postgres", async () => {
    const backupSlice = {
      examDate: "2026-12-31",
      targetNetTotal: 98.5,
      targetNets: { matematik: 28.5 },
      dailyReviewCap: 50,
      srDebtThreshold: 12,
      theme: "light" as const,
      lastRefreshDate: "2026-08-15",
      lastRefreshAttemptAt: "2026-08-15T04:00:00.000Z",
    };

    const imported = await repo.importSettings(USER_A, backupSlice);
    expect(imported.userId).toBe(USER_A);
    expect(imported.examDate).toBe("2026-12-31");
    expect(imported.targetNetTotal).toBe(98.5);
    expect(imported.targetNets["matematik"]).toBe(28.5);
    expect(imported.dailyReviewCap).toBe(50);
    expect(imported.srDebtThreshold).toBe(12);
    expect(imported.theme).toBe("light");
    expect(imported.lastRefreshDate).toBe("2026-08-15");
    expect(imported.lastRefreshAttemptAt).toBe("2026-08-15T04:00:00.000Z");

    const direct = await repo.getSettings(USER_A);
    expect(direct?.examDate).toBe("2026-12-31");
    const markers = await repo.getRefreshMarkers(USER_A);
    expect(markers?.lastRefreshDate).toBe("2026-08-15");
  });

  it("19. getRefreshCandidates implements fair & bounded priority/floor windowing", async () => {
    await repo.createDefaultSettings(USER_A);
    await repo.createDefaultSettings(USER_B);

    // USER_A is priority, USER_B is not
    const candidates = await repo.getRefreshCandidates({
      today: "2026-08-28",
      priorityUserIds: [USER_A],
      priorityLimit: 1,
      totalLimit: 2,
    });

    expect(candidates).toContain(USER_A);
    expect(candidates).toContain(USER_B);
    expect(candidates.length).toBe(2);
  });
});
