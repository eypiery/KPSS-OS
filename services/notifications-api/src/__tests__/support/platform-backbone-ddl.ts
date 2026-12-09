/**
 * W11-R test-only backbone DDL helper (WAVE11_EXECUTION_BRIEF §4 W11-R "Test DDL").
 *
 * {@link ensurePlatformBackboneSchema} is a statement-for-statement copy of the Spring
 * `services/spring-platform/platform-foundation/src/main/java/dev/kpssos/platform/foundation/outbox/PostgresEventBackbone.java`
 * `ensureSchema()` (L104-135 at the W11 base: the table, `append_xid xid8 DEFAULT pg_current_xact_id()` NOT NULL and
 * both indexes; Node precedent `src/test/w2-account-registered-producer.test.ts:80-90`). Spring provisions the real
 * table; no Node runtime code creates it. Every statement is a parameterless tagged template, so it runs on postgres.js
 * and on the embedded-engine adapter of `notification-consumer.test.ts` alike.
 *
 * {@link createBackboneScratchDatabase} creates a scratch backbone database on the live PG17 lane
 * (`W11_LIVE_PG_URL`, §3.1 item 7) and applies that DDL; it fails (never skips) when the lane is unusable.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";

/** `PostgresEventBackbone.ensureSchema()`, verbatim (idempotent). */
export async function ensurePlatformBackboneSchema(sql: Sql): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8`;
  await sql`UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL`;
  await sql`ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()`;
  await sql`ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL`;
  await sql`CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid ON platform_event_backbone (event_type, append_xid)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid_event_id ON platform_event_backbone (event_type, append_xid, event_id)`;
}

export interface BackboneScratchDatabase {
  readonly name: string;
  readonly url: string;
  /** A pool on the scratch backbone database with the backbone table provisioned. */
  readonly sql: Sql;
  /** Ends the pool and drops the scratch database. */
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** Creates a scratch backbone database on the live PG17 lane. Fails (never skips) when the lane is unusable. */
export async function createBackboneScratchDatabase(prefix = "w11r_backbone", poolMax = 10): Promise<BackboneScratchDatabase> {
  const adminUrl = process.env.W11_LIVE_PG_URL;
  if (!adminUrl) throw new Error("W11_LIVE_PG_REQUIRED=1 but W11_LIVE_PG_URL is not set");
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    if (!(Number(version.split(".")[0]) >= 17)) throw new Error(`W11 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }
  const url = withDatabase(adminUrl, name);
  const sql = postgres(url, { max: poolMax, onnotice: () => undefined, prepare: false, connect_timeout: 10 });
  try {
    await ensurePlatformBackboneSchema(sql);
  } catch (err) {
    await sql.end({ timeout: 2 });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end({ timeout: 2 });
    throw err;
  }
  return {
    name,
    url,
    sql,
    async drop() {
      await sql.end({ timeout: 5 });
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}
