/**
 * W11-X — the end-to-end's OWN backbone DDL helper (WAVE11_EXECUTION_BRIEF §4 W11-X: "backbone table from X's own DDL
 * copy"; §3.5 W11-X row).
 *
 * {@link ensurePlatformBackboneSchema} is a statement-for-statement copy of the Spring
 * `services/spring-platform/platform-foundation/src/main/java/dev/kpssos/platform/foundation/outbox/PostgresEventBackbone.java`
 * `ensureSchema()` (L104-135 at the W11-X base): the table, `append_xid xid8 DEFAULT pg_current_xact_id()` NOT NULL and
 * both indexes. Spring provisions the real table; no Node runtime code creates it. Test-only.
 */

import type { Sql } from "postgres";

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
