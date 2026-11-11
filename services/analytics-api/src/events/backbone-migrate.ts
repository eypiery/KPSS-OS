/**
 * @fileoverview W4-N Analytics mirror of Progress `events/backbone-migrate.ts` — Transport-only schema for the M9.3 local event backbone
 * (MIGRATION_ROADMAP §M9.3 Phase 16). Executes ONLY against
 * `EVENT_BACKBONE_DATABASE_URL` — a distinct logical DB. No business FKs, no
 * projections, no user / preparation truth. Idempotent.
 */

import postgres from "postgres";

export async function runEventBackboneMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      CREATE SCHEMA IF NOT EXISTS event_backbone;
    `;
    // Durable transport log. `event_id` is the dedup key; `envelope_hash` pins
    // the exact bytes so a conflicting re-publish under the same id fails closed.
    await tx`
      CREATE TABLE IF NOT EXISTS event_backbone.messages (
          event_id UUID PRIMARY KEY,
          event_type TEXT NOT NULL,
          contract_version TEXT NOT NULL,
          producer TEXT NOT NULL,
          aggregate_type TEXT,
          aggregate_id TEXT,
          envelope JSONB NOT NULL,
          envelope_hash TEXT NOT NULL,
          published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144)
      );
    `;
    // W4-L D1 (docs/architecture/W4L_PLANNER_SOURCE.md §6), carried by W4-M and W4-N
    // (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2): the envelope bound is 262 144 bytes. Every producer's
    // migrator (Progress, Planner, Exams AND Analytics) runs this SAME idempotent statement on the shared backbone, so an
    // existing table converges to the same constraint whichever runs first.
    await tx`
      ALTER TABLE event_backbone.messages
        DROP CONSTRAINT IF EXISTS chk_backbone_envelope_size,
        ADD CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_backbone_messages_published_at
        ON event_backbone.messages (published_at, event_id);
    `;
    // Transport-only consumer receipts (at-least-once). NOT a business
    // projection — records only "consumer C has seen event E".
    await tx`
      CREATE TABLE IF NOT EXISTS event_backbone.consumer_receipts (
          consumer_name TEXT NOT NULL,
          event_id UUID NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (consumer_name, event_id)
      );
    `;
  });
}
