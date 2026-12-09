/**
 * W11-P live PostgreSQL 17 proofs (WAVE11_EXECUTION_BRIEF §4 "W11-P", test (4); §3.1 item 7):
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/settings-api/src/__tests__/refresh-schedule-backfill.live-pg.test.ts
 *
 * - (4) on a database that still has the PRE-SPLIT schema (the `settings` DDL as committed before W11-P, with
 *   markers in `settings.last_refresh_*`), the migration backfills `public.settings_refresh_schedule`
 *   from the old columns; a second and a third run change nothing; a schedule row that already exists is never
 *   overwritten by the (now stale) old columns;
 * - after the backfill the repository serves the backfilled markers and new writes go only to the new table;
 * - concurrent attempt/success stamps for one user from separate connections both land (upsert race);
 * - Q-P1 (backup scope): the schedule table lives in `public`, so a post-split `pg_dump --schema=public` artifact
 *   (.github/workflows/service-db-backup.yml) carries it with the sentinel; replaying that artifact's statements
 *   (catalog-derived, below) into a fresh database restores every post-split marker and the next migration keeps it;
 * - the backfill is one-shot: it stamps `SPLIT_SENTINEL` on the old columns, so if the schedule table is ever missing
 *   while the sentinel is present (partial restore) the table is created EMPTY and the frozen pre-split markers are
 *   never resurrected (`schedule-missing-after-split`).
 *
 * Never PGlite. With `W11_LIVE_PG_REQUIRED` unset the describe is skipped (not evidence); with it set, a missing URL
 * or an unreachable server FAILS in `beforeAll`.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SPLIT_SENTINEL, runSettingsMigrations } from "../db/migrate.js";
import { PostgresSettingsRepository } from "../adapters/postgres-settings-repository.js";
import { W11_LIVE_PG_REQUIRED, createSettingsScratchDatabase, type SettingsScratchDatabase } from "./support/w11-live-pg.js";

const U_BOTH = "b1000000-0000-4000-8000-000000000001";
const U_DATE = "b2000000-0000-4000-8000-000000000002";
const U_ATTEMPT = "b3000000-0000-4000-8000-000000000003";
const U_NONE = "b4000000-0000-4000-8000-000000000004";
const U_PRESET = "b5000000-0000-4000-8000-000000000005";
const U_RACE = "b6000000-0000-4000-8000-000000000006";

/** The `settings` DDL exactly as committed before W11-P (services/settings-api/src/db/migrate.ts at dba206a). */
async function createPreSplitSchema(sql: SettingsScratchDatabase["sql"]): Promise<void> {
  await sql`
    CREATE TABLE settings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        exam_date DATE NOT NULL DEFAULT '2026-10-04',
        target_net_total NUMERIC(5, 2) NOT NULL,
        target_nets JSONB NOT NULL,
        daily_review_cap SMALLINT NOT NULL DEFAULT 40,
        sr_debt_threshold SMALLINT NOT NULL DEFAULT 15,
        theme TEXT NOT NULL DEFAULT 'dark',
        last_refresh_date DATE,
        last_refresh_attempt_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT settings_user_id_key UNIQUE (user_id),
        CONSTRAINT settings_daily_review_cap_check CHECK (daily_review_cap BETWEEN 10 AND 100),
        CONSTRAINT settings_sr_debt_threshold_check CHECK (sr_debt_threshold >= 0)
    )
  `;
  await sql`CREATE INDEX idx_settings_refresh_attempt ON settings (last_refresh_attempt_at ASC NULLS FIRST, user_id ASC)`;
}

type ScheduleRow = { user_id: string; last_refresh_date: string | null; last_refresh_attempt_at: string | null };

async function scheduleRows(sql: SettingsScratchDatabase["sql"]): Promise<ScheduleRow[]> {
  return sql<ScheduleRow[]>`
    SELECT user_id::text, last_refresh_date::text, to_char(last_refresh_attempt_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS last_refresh_attempt_at
    FROM public.settings_refresh_schedule
    ORDER BY user_id
  `;
}

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-P settings_refresh_schedule backfill (live PostgreSQL 17)", () => {
  let db: SettingsScratchDatabase;

  beforeAll(async () => {
    db = await createSettingsScratchDatabase("w11p_settings", 10);
    await createPreSplitSchema(db.sql);
    const insert = async (userId: string, date: string | null, attempt: string | null) => {
      await db.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets, last_refresh_date, last_refresh_attempt_at)
        VALUES (${userId}::uuid, ${"90.00"}::numeric, ${db.sql.json({ matematik: "20.00" })}, ${date}::date, ${attempt}::timestamptz)
      `;
    };
    await insert(U_BOTH, "2026-08-20", "2026-08-20T03:00:00.000Z");
    await insert(U_DATE, "2026-08-21", null);
    await insert(U_ATTEMPT, null, "2026-08-19T01:30:00.000Z");
    await insert(U_NONE, null, null);
    await insert(U_PRESET, "2026-01-01", "2026-01-01T00:00:00.000Z");
  }, 60_000);

  afterAll(async () => {
    if (db) await db.drop();
  });

  it("(4) backfills from the old columns, runs twice idempotently and never overwrites an existing schedule row", async () => {
    // First run on the pre-split schema: creates the table and copies every user that has any old marker.
    expect(await runSettingsMigrations(db.sql)).toEqual({ scheduleState: "backfilled" });
    const afterFirst = await scheduleRows(db.sql);
    expect(afterFirst).toEqual([
      { user_id: U_BOTH, last_refresh_date: "2026-08-20", last_refresh_attempt_at: "2026-08-20T03:00:00.000Z" },
      { user_id: U_DATE, last_refresh_date: "2026-08-21", last_refresh_attempt_at: null },
      { user_id: U_ATTEMPT, last_refresh_date: null, last_refresh_attempt_at: "2026-08-19T01:30:00.000Z" },
      { user_id: U_PRESET, last_refresh_date: "2026-01-01", last_refresh_attempt_at: "2026-01-01T00:00:00.000Z" },
    ]);
    // U_NONE had no marker → no row (reads as nulls through the join).

    // The split runtime moves U_PRESET forward in the new table; the old columns keep their stale values.
    const repo = new PostgresSettingsRepository(db.sql);
    await repo.refreshSchedule.markRefreshSuccess(U_PRESET, "2026-08-28");

    expect(await runSettingsMigrations(db.sql)).toEqual({ scheduleState: "kept" });
    const afterSecond = await scheduleRows(db.sql);
    expect(await runSettingsMigrations(db.sql)).toEqual({ scheduleState: "kept" });
    const afterThird = await scheduleRows(db.sql);

    expect(afterSecond).toEqual(afterThird);
    expect(afterSecond.find((r) => r.user_id === U_PRESET)).toEqual({
      user_id: U_PRESET,
      last_refresh_date: "2026-08-28",
      last_refresh_attempt_at: "2026-01-01T00:00:00.000Z",
    });
    expect(afterSecond).toHaveLength(4);

    const [{ count }] = await db.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'idx_settings_refresh_schedule_attempt'
    `;
    expect(count).toBe(1);
  });

  it("serves the backfilled markers and writes only the new table afterwards", async () => {
    const repo = new PostgresSettingsRepository(db.sql);
    expect(await repo.getRefreshMarkers(U_BOTH)).toEqual({
      lastRefreshDate: "2026-08-20",
      lastRefreshAttemptAt: "2026-08-20T03:00:00.000Z",
    });
    expect(await repo.getRefreshMarkers(U_NONE)).toEqual({ lastRefreshDate: null, lastRefreshAttemptAt: null });

    const before = await db.sql`SELECT user_id::text, last_refresh_date::text, last_refresh_attempt_at FROM settings ORDER BY user_id`;
    await repo.markRefreshAttempt(U_NONE);
    await repo.markRefreshSuccess(U_NONE, "2026-08-28");
    await repo.importSettings(U_DATE, {
      examDate: "2026-10-04",
      targetNetTotal: 90,
      targetNets: { matematik: 20 },
      dailyReviewCap: 40,
      srDebtThreshold: 15,
      theme: "dark",
      lastRefreshDate: "2026-08-25",
      lastRefreshAttemptAt: "2026-08-25T02:00:00.000Z",
    });
    const after = await db.sql`SELECT user_id::text, last_refresh_date::text, last_refresh_attempt_at FROM settings ORDER BY user_id`;
    expect(after).toEqual(before); // old columns untouched

    const none = await repo.getRefreshMarkers(U_NONE);
    expect(none?.lastRefreshDate).toBe("2026-08-28");
    expect(none?.lastRefreshAttemptAt).not.toBeNull();
    expect((await repo.exportSettings(U_DATE))?.lastRefreshAttemptAt).toBe("2026-08-25T02:00:00.000Z");

    // Fairness ordering reads the new table: U_NONE was just attempted, so it sorts last among floor-due users.
    const candidates = await repo.getRefreshCandidates({ today: "2026-08-29", priorityUserIds: [], priorityLimit: 0, totalLimit: 10 });
    expect(candidates[candidates.length - 1]).toBe(U_NONE);
  });

  it("concurrent attempt and success stamps for one user from separate connections both land", async () => {
    const repo = new PostgresSettingsRepository(db.sql);
    await repo.createDefaultSettings(U_RACE);
    await Promise.all([
      repo.markRefreshAttempt(U_RACE),
      repo.markRefreshSuccess(U_RACE, "2026-08-28"),
      repo.markRefreshAttempt(U_RACE),
      repo.markRefreshSuccess(U_RACE, "2026-08-28"),
    ]);
    const markers = await repo.getRefreshMarkers(U_RACE);
    expect(markers?.lastRefreshDate).toBe("2026-08-28");
    expect(markers?.lastRefreshAttemptAt).not.toBeNull();
    const [{ count }] = await db.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM public.settings_refresh_schedule WHERE user_id = ${U_RACE}::uuid
    `;
    expect(count).toBe(1);
  });

  it("Q-P1: the schedule table, its indexes and the sentinel all live in public, so a public-only restore keeps every post-split marker", async () => {
    // pg_dump --schema=public (service-db-backup.yml) dumps every object of namespace `public`: prove that is all of it.
    const schemas = await db.sql<{ nspname: string }[]>`
      SELECT nspname FROM pg_namespace
      WHERE left(nspname, 3) <> 'pg_' AND nspname <> 'information_schema'
      ORDER BY nspname
    `;
    expect(schemas.map((r) => r.nspname)).toEqual(["public"]);
    const relations = await db.sql<{ relname: string; nspname: string }[]>`
      SELECT c.relname, n.nspname
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relname IN ('settings_refresh_schedule', 'settings_refresh_schedule_pkey', 'idx_settings_refresh_schedule_attempt')
      ORDER BY c.relname
    `;
    expect(relations).toEqual([
      { relname: "idx_settings_refresh_schedule_attempt", nspname: "public" },
      { relname: "settings_refresh_schedule", nspname: "public" },
      { relname: "settings_refresh_schedule_pkey", nspname: "public" },
    ]);
    // The sentinel is stamped on both old columns of public.settings.
    const comments = await db.sql<{ attname: string; comment: string | null }[]>`
      SELECT a.attname, col_description(a.attrelid, a.attnum) AS comment
      FROM pg_attribute a
      WHERE a.attrelid = 'public.settings'::regclass AND a.attname IN ('last_refresh_date', 'last_refresh_attempt_at')
      ORDER BY a.attname
    `;
    expect(comments).toEqual([
      { attname: "last_refresh_attempt_at", comment: SPLIT_SENTINEL },
      { attname: "last_refresh_date", comment: SPLIT_SENTINEL },
    ]);
    // Old columns still hold the stale pre-split values (U_PRESET: 2026-01-01) while the runtime moved on.
    const [preset] = await db.sql<{ d: string }[]>`SELECT last_refresh_date::text AS d FROM settings WHERE user_id = ${U_PRESET}::uuid`;
    expect(preset.d).toBe("2026-01-01");

    // Restore simulation into a fresh database: the public DDL (incl. the column comments) is laid down by the
    // migration itself, then both public tables' rows are copied verbatim, as the dump's data section would.
    const sourceRows = await scheduleRows(db.sql);
    const restored = await createSettingsScratchDatabase("w11p_settings_restore", 2);
    try {
      expect(await runSettingsMigrations(restored.sql)).toEqual({ scheduleState: "backfilled" }); // empty DB: copies nothing
      const [{ settingsJson, scheduleJson }] = await db.sql<{ settingsJson: string; scheduleJson: string }[]>`
        SELECT
          (SELECT coalesce(json_agg(s), '[]'::json)::text FROM public.settings s) AS "settingsJson",
          (SELECT coalesce(json_agg(r), '[]'::json)::text FROM public.settings_refresh_schedule r) AS "scheduleJson"
      `;
      await restored.sql`INSERT INTO public.settings SELECT * FROM json_populate_recordset(NULL::public.settings, (${settingsJson}::text)::json)`;
      await restored.sql`
        INSERT INTO public.settings_refresh_schedule
        SELECT * FROM json_populate_recordset(NULL::public.settings_refresh_schedule, (${scheduleJson}::text)::json)
      `;

      expect(await runSettingsMigrations(restored.sql)).toEqual({ scheduleState: "kept" });
      expect(await scheduleRows(restored.sql)).toEqual(sourceRows);
      const restoredRepo = new PostgresSettingsRepository(restored.sql);
      expect((await restoredRepo.getRefreshMarkers(U_PRESET))?.lastRefreshDate).toBe("2026-08-28"); // post-split marker survives
    } finally {
      await restored.drop();
    }
  });

  it("partial restore without the schedule table (sentinel present): the frozen old columns are NOT copied back", async () => {
    await db.sql`DROP TABLE public.settings_refresh_schedule`;
    expect(await runSettingsMigrations(db.sql)).toEqual({ scheduleState: "schedule-missing-after-split" });
    expect(await scheduleRows(db.sql)).toEqual([]); // empty, never the stale 2026-01-01 / 2026-08-20 markers
    const repo = new PostgresSettingsRepository(db.sql);
    expect(await repo.getRefreshMarkers(U_PRESET)).toEqual({ lastRefreshDate: null, lastRefreshAttemptAt: null });

    // Later runs keep the (now present) table and still never backfill.
    await repo.refreshSchedule.markRefreshSuccess(U_BOTH, "2026-09-01");
    expect(await runSettingsMigrations(db.sql)).toEqual({ scheduleState: "kept" });
    expect((await scheduleRows(db.sql)).map((r) => r.user_id)).toEqual([U_BOTH]);
  });

  it("restore from a PRE-split dump (no sentinel) still backfills", async () => {
    const pre = await createSettingsScratchDatabase("w11p_settings_pre", 2);
    try {
      await createPreSplitSchema(pre.sql);
      await pre.sql`
        INSERT INTO settings (user_id, target_net_total, target_nets, last_refresh_date)
        VALUES (${U_DATE}::uuid, ${"90.00"}::numeric, ${pre.sql.json({ matematik: "20.00" })}, ${"2026-08-21"}::date)
      `;
      expect(await runSettingsMigrations(pre.sql)).toEqual({ scheduleState: "backfilled" });
      expect(await scheduleRows(pre.sql)).toEqual([
        { user_id: U_DATE, last_refresh_date: "2026-08-21", last_refresh_attempt_at: null },
      ]);
    } finally {
      await pre.drop();
    }
  });
});
