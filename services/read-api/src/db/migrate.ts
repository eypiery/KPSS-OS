/**
 * @fileoverview The Read API's own L4 logical-database schema (W4-B) — applied by
 * this service's OWN idempotent, forward-only Node migration runner (the same
 * `src/db/migrate.ts` discipline as every other extracted Node service). Not a
 * Spring Flyway migration.
 *
 * This is the CONSUMER-SIDE RELIABILITY substrate only: four small, separate
 * responsibilities, all keyed by projection identity (name + VERSION from day
 * one, so `v_old` and `v_next` can coexist — PLATFORM_ARCHITECTURE §R10):
 *
 *   projection_checkpoints     per-source-stream checkpoint + watermark + stream state
 *   projection_gap_buffer      durable buffer of ordered events that arrived ahead of
 *                              the next expected sequence (or before a baseline)
 *   projection_quarantine      consumer-owned poison isolation / re-drive state
 *   projection_subject_fence   LOCAL anti-resurrection fence for a purged user
 *
 * There is deliberately NO read-model table here — no LearnerHomeReadModel and no
 * projection rows of any real source. There is NO consumer inbox (ordered streams
 * are naturally idempotent through `last_applied_sequence`), NO preparation id and
 * NO cross-domain foreign key.
 */

import postgres from "postgres";
import { resolveReadApiDatabaseUrl } from "../config.js";

export async function runReadApiMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // Two migration runs must never interleave their catalog changes.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('kpss-read-api:migrate', 0))`;

    // A. Per-source-stream checkpoint. Semantic key: (projection_name, projection_version,
    // source_name, source_stream). `source_stream` is the producer's ordered stream identity
    // (for a learner-scoped source: the learner) — NEVER a single global checkpoint, so one
    // stream's gap or poison can never block another. `last_applied_sequence` is the
    // PROJECTION watermark (the last source position safely applied in THIS store);
    // `highest_seen_sequence` is the highest SOURCE position observed (applied or buffered).
    await tx`
      CREATE TABLE IF NOT EXISTS projection_checkpoints (
          projection_name TEXT NOT NULL,
          projection_version INTEGER NOT NULL,
          source_name TEXT NOT NULL,
          source_stream TEXT NOT NULL,
          user_id UUID,
          bootstrap_mode TEXT NOT NULL,
          baseline_attached BOOLEAN NOT NULL,
          last_applied_sequence BIGINT NOT NULL DEFAULT 0,
          highest_seen_sequence BIGINT NOT NULL DEFAULT 0,
          stream_state TEXT NOT NULL,
          last_applied_at TIMESTAMPTZ,
          as_of TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_name, projection_version, source_name, source_stream),
          CONSTRAINT chk_projection_checkpoints_version CHECK (projection_version >= 1),
          CONSTRAINT chk_projection_checkpoints_bootstrap CHECK (bootstrap_mode IN ('SNAPSHOT_REQUIRED', 'FROM_ZERO')),
          CONSTRAINT chk_projection_checkpoints_state CHECK (stream_state IN ('WARMING', 'LIVE', 'GAP', 'QUARANTINED')),
          CONSTRAINT chk_projection_checkpoints_sequences CHECK (
            last_applied_sequence >= 0 AND highest_seen_sequence >= last_applied_sequence
          ),
          CONSTRAINT chk_projection_checkpoints_warming CHECK (baseline_attached OR stream_state = 'WARMING')
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_checkpoints_user
        ON projection_checkpoints (user_id) WHERE user_id IS NOT NULL;
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_checkpoints_state
        ON projection_checkpoints (projection_name, projection_version, stream_state);
    `;

    // B. Durable gap buffer. Identity INCLUDES the sequence so a redelivered or reordered copy
    // can never create a second row. Holds the bounded, already-validated envelope (the same
    // 8192-byte bound as the backbone) so the event can be replayed once the gap heals — never
    // a source-domain row.
    await tx`
      CREATE TABLE IF NOT EXISTS projection_gap_buffer (
          projection_name TEXT NOT NULL,
          projection_version INTEGER NOT NULL,
          source_name TEXT NOT NULL,
          source_stream TEXT NOT NULL,
          sequence BIGINT NOT NULL,
          event_id UUID NOT NULL,
          user_id UUID,
          occurred_at TIMESTAMPTZ,
          envelope JSONB NOT NULL,
          buffered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_name, projection_version, source_name, source_stream, sequence),
          CONSTRAINT chk_projection_gap_buffer_sequence CHECK (sequence >= 1),
          CONSTRAINT chk_projection_gap_buffer_envelope_size CHECK (pg_column_size(envelope) <= 8192),
          CONSTRAINT fk_projection_gap_buffer_checkpoint
            FOREIGN KEY (projection_name, projection_version, source_name, source_stream)
            REFERENCES projection_checkpoints (projection_name, projection_version, source_name, source_stream)
            ON DELETE CASCADE
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_gap_buffer_user
        ON projection_gap_buffer (user_id) WHERE user_id IS NOT NULL;
    `;

    // C. Consumer-owned poison quarantine. One row per (projection, version, source, event);
    // a redelivery UPSERTs it (never a duplicate row). A ROUTABLE row (trustworthy stream +
    // sequence) blocks only that stream and keeps the bounded validated envelope so it can be
    // re-driven without depending on backbone retention; an UNROUTABLE row (no trustworthy
    // stream/user) carries sanitized metadata ONLY — no stream, no user, no payload.
    await tx`
      CREATE TABLE IF NOT EXISTS projection_quarantine (
          projection_name TEXT NOT NULL,
          projection_version INTEGER NOT NULL,
          source_name TEXT NOT NULL,
          event_id UUID NOT NULL,
          source_stream TEXT,
          user_id UUID,
          sequence BIGINT,
          error_code TEXT NOT NULL,
          error_message TEXT,
          state TEXT NOT NULL,
          attempt_count INTEGER NOT NULL,
          first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          envelope JSONB,
          PRIMARY KEY (projection_name, projection_version, source_name, event_id),
          CONSTRAINT chk_projection_quarantine_state CHECK (state IN ('QUARANTINED', 'RESOLVED_BY_REDRIVE', 'RESOLVED_BY_SNAPSHOT')),
          CONSTRAINT chk_projection_quarantine_attempts CHECK (attempt_count >= 1),
          CONSTRAINT chk_projection_quarantine_sequence CHECK (sequence IS NULL OR sequence >= 1),
          CONSTRAINT chk_projection_quarantine_code CHECK (error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
          CONSTRAINT chk_projection_quarantine_message CHECK (error_message IS NULL OR char_length(error_message) <= 500),
          CONSTRAINT chk_projection_quarantine_envelope_size CHECK (envelope IS NULL OR pg_column_size(envelope) <= 8192),
          CONSTRAINT chk_projection_quarantine_routable CHECK ((source_stream IS NULL) = (sequence IS NULL)),
          CONSTRAINT chk_projection_quarantine_unroutable_no_payload CHECK (source_stream IS NOT NULL OR (envelope IS NULL AND user_id IS NULL)),
          CONSTRAINT fk_projection_quarantine_checkpoint
            FOREIGN KEY (projection_name, projection_version, source_name, source_stream)
            REFERENCES projection_checkpoints (projection_name, projection_version, source_name, source_stream)
            ON DELETE CASCADE
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_quarantine_active_stream
        ON projection_quarantine (projection_name, projection_version, source_name, source_stream)
        WHERE state = 'QUARANTINED' AND source_stream IS NOT NULL;
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_quarantine_user
        ON projection_quarantine (user_id) WHERE user_id IS NOT NULL;
    `;

    // D. LOCAL anti-resurrection fence. It means ONLY "this L4 capability must not recreate
    // durable derived state for this user until an explicit future canonical action says
    // otherwise". It is NOT the Account Lifecycle deletion tombstone and NOT an account status.
    await tx`
      CREATE TABLE IF NOT EXISTS projection_subject_fence (
          user_id UUID PRIMARY KEY,
          fenced_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `;

    // E. LearnerHome study-session rows (append-only). Keyed by the projection VERSION so a rebuild
    // writes beside the live version; the watermark is the checkpoint's, not a column here.
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_study_sessions (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          session_id UUID NOT NULL,
          topic_id TEXT NOT NULL,
          subject_id TEXT NOT NULL,
          correct_count INTEGER NOT NULL,
          wrong_count INTEGER NOT NULL,
          blank_count INTEGER NOT NULL,
          duration_seconds INTEGER,
          completed_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, session_id),
          CONSTRAINT chk_learner_home_study_sessions_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_study_sessions_counts CHECK (correct_count >= 0 AND wrong_count >= 0 AND blank_count >= 0),
          CONSTRAINT chk_learner_home_study_sessions_duration CHECK (duration_seconds IS NULL OR duration_seconds >= 0)
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_study_sessions_user
        ON learner_home_study_sessions (projection_version, user_id);
    `;
  });
}

export async function migrateReadApiDb(): Promise<void> {
  const dbUrl = resolveReadApiDatabaseUrl(); // throws (fail closed) if READ_API_DATABASE_URL is missing — NO fallback
  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10, prepare: false });
  try {
    console.log("[read-api-db] Applying migrations to the Read API L4 database...");
    await runReadApiMigrations(sql);
    console.log("[read-api-db] Migrations successfully applied.");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateReadApiDb().catch((err) => {
    console.error("[read-api-db] Migration failed:", err);
    process.exit(1);
  });
}
