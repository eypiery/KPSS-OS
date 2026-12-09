/**
 * @fileoverview Idempotent migration runner for the Settings Service PostgreSQL database.
 * Physical Isolation: executes ONLY against SETTINGS_DATABASE_URL / TEST_SETTINGS_DATABASE_URL.
 *
 * Owns the `settings` table (and, since W11-P, `settings_refresh_schedule`; see below) — mirroring the current Core schema
 * semantics (columns, types, defaults, `unique(user_id)`, the daily-review-cap
 * and sr-debt-threshold CHECK constraints, the nightly-scheduler refresh markers,
 * ownership + timestamp columns). The Core cross-schema `user_id` ownership edge
 * to `auth.users` is intentionally NOT reproduced: ownership is a verified JWT
 * `sub` UUID, and this database contains no cross-service table and no
 * referential edge of any kind.
 *
 * W11-P (WAVE11 D-W11-1, compatibility window §M4 #12): the nightly-scheduler
 * markers move out of the Preferences aggregate into
 * `public.settings_refresh_schedule`, a separate table in the `public` schema
 * of this same database (tech-lead decision Q-P1, Wave 11 fix window
 * 2026-11-20, to be recorded in WAVE11_EXECUTION_BRIEF §7; §4 "W11-P" scope
 * names the table unqualified: it lives in `public`, so the settings-db backup in
 * .github/workflows/service-db-backup.yml, `pg_dump --schema=public`, carries
 * it together with the `settings` table). Exit of the window: a dispatcher owns
 * the rotation state; retirement owner: the future dispatcher slice, TBD. The
 * table has no foreign key (this database keeps zero referential edges); the
 * runtime only reads a schedule row joined to its settings row, and a newly
 * provisioned settings row discards any orphaned schedule row in the same
 * transaction. The old `settings.last_refresh_*` columns and their index stay
 * in place during the window (dropping them is the deferred cutover,
 * `W11-EXT-CUTOVER`); after the split the runtime neither reads nor writes
 * them. The backfill copies them once per user and never overwrites a schedule
 * row, so it is idempotent and never rolls newer scheduler state back.
 *
 * Split sentinel (defence in depth): the backfill is ONE-SHOT. When it runs it
 * stamps `SPLIT_SENTINEL` as the column comment of both old columns, in the
 * same transaction as the copy. Column comments travel with a dump of
 * `public`, exactly like the schedule table itself, so a restored post-split
 * database is recognised and keeps its restored schedule (`kept`). Should the
 * schedule table ever be missing while the sentinel is present (a partial or
 * hand-edited restore that dropped it), the migration creates the table EMPTY
 * (every user reads as never refreshed, the documented new-user state) and
 * never resurrects the frozen pre-split markers. That state is reported as
 * `schedule-missing-after-split` and logged by `migrateSettingsDb`; it is never
 * silent. A pre-split database (no sentinel) backfills exactly as before.
 */

import { pathToFileURL } from "node:url";
import postgres from "postgres";

/** Column comment stamped on `settings.last_refresh_*` once the W11-P backfill has run (see the file header). */
export const SPLIT_SENTINEL =
  "W11-P frozen pre-split copy; scheduler markers live in public.settings_refresh_schedule; runtime neither reads nor writes this column; drop at W11-EXT-CUTOVER";

/**
 * What the run did with the scheduler state:
 * - `backfilled`: the split ran now (no sentinel yet); old markers copied, sentinel stamped;
 * - `kept`: the split had already run and the schedule table was present; nothing copied;
 * - `schedule-missing-after-split`: the sentinel is present but the schedule table was absent (e.g. restored from a
 *   restore that dropped it); the table was created empty and the frozen old columns were NOT copied back.
 */
export type SettingsScheduleMigrationState = "backfilled" | "kept" | "schedule-missing-after-split";

export interface SettingsMigrationReport {
  readonly scheduleState: SettingsScheduleMigrationState;
}

export async function runSettingsMigrations(sql: postgres.Sql): Promise<SettingsMigrationReport> {
  return sql.begin(async (tx) => {
    await tx`
      CREATE TABLE IF NOT EXISTS settings (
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
      );
    `;

    // Nightly bounded/fair refresh scheduler ordering: last_refresh_attempt_at
    // ASC NULLS FIRST. Additive + idempotent.
    await tx`
      CREATE INDEX IF NOT EXISTS idx_settings_refresh_attempt
      ON settings (last_refresh_attempt_at ASC NULLS FIRST, user_id ASC);
    `;

    // W11-P — scheduler state split (D-W11-1). Additive + idempotent.
    const [{ schedule_present: schedulePresent, attempt_comment: attemptComment, date_comment: dateComment }] = await tx<
      { schedule_present: boolean; attempt_comment: string | null; date_comment: string | null }[]
    >`
      SELECT
        to_regclass('public.settings_refresh_schedule') IS NOT NULL AS schedule_present,
        col_description('public.settings'::regclass, (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = 'public.settings'::regclass AND attname = 'last_refresh_attempt_at' AND NOT attisdropped
        )) AS attempt_comment,
        col_description('public.settings'::regclass, (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = 'public.settings'::regclass AND attname = 'last_refresh_date' AND NOT attisdropped
        )) AS date_comment
    `;
    const splitAlreadyRan = attemptComment === SPLIT_SENTINEL || dateComment === SPLIT_SENTINEL;

    await tx`
      CREATE TABLE IF NOT EXISTS public.settings_refresh_schedule (
          user_id UUID PRIMARY KEY,
          last_refresh_date DATE,
          last_refresh_attempt_at TIMESTAMPTZ
      );
    `;
    // Fairness rotation ordering on the new table (same shape as the old index).
    await tx`
      CREATE INDEX IF NOT EXISTS idx_settings_refresh_schedule_attempt
      ON public.settings_refresh_schedule (last_refresh_attempt_at ASC NULLS FIRST, user_id ASC);
    `;
    if (splitAlreadyRan) {
      // One-shot: after the split the old columns are a frozen pre-split copy and are never copied again.
      return { scheduleState: schedulePresent ? "kept" : "schedule-missing-after-split" } as const;
    }

    // First split run: one row per user that has any marker; an existing
    // schedule row always wins (never overwritten). Then stamp the sentinel in
    // the same transaction, so the copy happens at most once.
    await tx`
      INSERT INTO public.settings_refresh_schedule (user_id, last_refresh_date, last_refresh_attempt_at)
      SELECT s.user_id, s.last_refresh_date, s.last_refresh_attempt_at
      FROM public.settings s
      WHERE s.last_refresh_date IS NOT NULL OR s.last_refresh_attempt_at IS NOT NULL
      ON CONFLICT (user_id) DO NOTHING
    `;
    await tx.unsafe(`COMMENT ON COLUMN public.settings.last_refresh_date IS '${SPLIT_SENTINEL}'`);
    await tx.unsafe(`COMMENT ON COLUMN public.settings.last_refresh_attempt_at IS '${SPLIT_SENTINEL}'`);
    return { scheduleState: "backfilled" } as const;
  });
}

export async function migrateSettingsDb(): Promise<void> {
  const dbUrl = process.env.SETTINGS_DATABASE_URL ?? process.env.TEST_SETTINGS_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateSettingsDb: SETTINGS_DATABASE_URL is not set. Settings migrations require explicit Settings DB configuration and never fall back to the Core database.",
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    process.stdout.write("[settings-db] Applying migrations to the Settings PostgreSQL database...\n");
    const report = await runSettingsMigrations(sql);
    if (report.scheduleState === "schedule-missing-after-split") {
      process.stderr.write(
        "[settings-db] WARNING: the W11-P split had already run but public.settings_refresh_schedule was absent (partial restore that dropped it?). It was created EMPTY; the frozen pre-split settings.last_refresh_* markers were NOT copied back. Every user now reads as never refreshed.\n",
      );
    }
    process.stdout.write("[settings-db] Migrations successfully applied.\n");
  } finally {
    await sql.end();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (process.env.NODE_ENV !== "test" && invokedDirectly) {
  migrateSettingsDb().catch((err) => {
    process.stderr.write(`[settings-db] Migration failed: ${String(err)}\n`);
    process.exit(1);
  });
}
