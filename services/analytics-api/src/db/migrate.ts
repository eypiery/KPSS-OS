/**
 * @fileoverview Idempotent migration runner for the Standalone Analytics / Insights PostgreSQL database.
 * Physical Isolation: executes ONLY against ANALYTICS_DATABASE_URL / TEST_ANALYTICS_DATABASE_URL.
 *
 * INSIGHTS-DB-FOUNDATION-A:
 * Owns exactly one table — `insights` — mirroring the current Core schema semantics
 * (columns, types, defaults, `UNIQUE(user_id, dedupe_key)`, check constraints on type/severity/status,
 * ownership + timestamp columns).
 *
 * The Core cross-schema `user_id` ownership edge to `auth.users` is intentionally NOT reproduced:
 * identity is verified at the application boundary (JWT sub UUID / service auth), and this database
 * contains NO cross-service foreign keys.
 *
 * CURRICULUM-IDENTITY-NORMALIZE-A: `subject_id` / `topic_id` are canonical @kpss/curriculum string
 * keys (`matematik`, `paragraf`), NOT Core `subjects.id` / `topics.id` UUIDs — the nightly cron's
 * R1 / R5 / R7 rules now key off the canonical identity the Progress service returns. The columns are
 * `TEXT`; existing UUID rows are converted in place by `backfill-curriculum-identity.ts`.
 */

import { pathToFileURL } from "node:url";
import postgres from "postgres";

export async function runAnalyticsMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      CREATE TABLE IF NOT EXISTS insights (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          type TEXT NOT NULL,
          severity TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          subject_id TEXT,
          topic_id TEXT,
          status TEXT NOT NULL DEFAULT 'aktif',
          rule_key TEXT NOT NULL,
          dedupe_key TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT insights_user_id_dedupe_key_key UNIQUE (user_id, dedupe_key),
          CONSTRAINT insights_type_check CHECK (type IN (
            'zayif_konu', 'dusus_trendi', 'yukselis_trendi', 'tekrar_birikimi',
            'davranissal', 'sure_yonetimi', 'agirlik_sapmasi', 'devir_tikanmasi'
          )),
          CONSTRAINT insights_severity_check CHECK (severity IN ('bilgi', 'uyari', 'kritik')),
          CONSTRAINT insights_status_check CHECK (status IN ('aktif', 'okundu', 'cozuldu', 'arsiv'))
      );
    `;

    // CURRICULUM-IDENTITY-NORMALIZE-A — transition a pre-existing UUID-typed
    // curriculum column to TEXT (canonical @kpss/curriculum key). Lossless
    // (uuid -> text) and idempotent; the one-time backfill then rewrites the
    // text UUID values as canonical keys.
    await tx`ALTER TABLE insights ALTER COLUMN subject_id TYPE TEXT USING subject_id::text`;
    await tx`ALTER TABLE insights ALTER COLUMN topic_id TYPE TEXT USING topic_id::text`;

    // Active insight query index: user_id + status + created_at DESC (Section 11.2 / dashboard strip)
    await tx`
      CREATE INDEX IF NOT EXISTS idx_insights_user_status_created
      ON insights (user_id, status, created_at DESC);
    `;
  });
}

export async function migrateAnalyticsDb(): Promise<void> {
  const dbUrl = process.env.ANALYTICS_DATABASE_URL ?? process.env.TEST_ANALYTICS_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateAnalyticsDb: ANALYTICS_DATABASE_URL is not set. Analytics migrations require explicit Analytics DB configuration and never fall back to the Core database.",
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    process.stdout.write("[analytics-db] Applying migrations to the Analytics PostgreSQL database...\n");
    await runAnalyticsMigrations(sql);
    process.stdout.write("[analytics-db] Migrations successfully applied.\n");
  } finally {
    await sql.end();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (process.env.NODE_ENV !== "test" && invokedDirectly) {
  migrateAnalyticsDb().catch((err) => {
    process.stderr.write(`[analytics-db] Migration failed: ${String(err)}\n`);
    process.exit(1);
  });
}
