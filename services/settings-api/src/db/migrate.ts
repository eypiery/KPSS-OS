/**
 * @fileoverview Idempotent migration runner for the Settings Service PostgreSQL database.
 * Physical Isolation: executes ONLY against SETTINGS_DATABASE_URL / TEST_SETTINGS_DATABASE_URL.
 *
 * Owns exactly one table — `settings` — mirroring the current Core schema
 * semantics (columns, types, defaults, `unique(user_id)`, the daily-review-cap
 * and sr-debt-threshold CHECK constraints, the nightly-scheduler refresh markers,
 * ownership + timestamp columns). The Core cross-schema `user_id` ownership edge
 * to `auth.users` is intentionally NOT reproduced: ownership is a verified JWT
 * `sub` UUID, and this database contains no cross-service table and no
 * referential edge of any kind.
 */

import { pathToFileURL } from "node:url";
import postgres from "postgres";

export async function runSettingsMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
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
    await runSettingsMigrations(sql);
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
