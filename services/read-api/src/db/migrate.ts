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
 * W4-I / W4-L / W4-M / W4-N append the LearnerHome rows of the five bound sources (sections E, F, I, J and K); W4-T appends
 * the rebuild substrate (section M: read pointer, rebuild record, per-learner resume rows);
 * there is still no generic LearnerHomeReadModel table (W4-O composes the tiles at read time). There is NO consumer
 * inbox (ordered streams are naturally idempotent through `last_applied_sequence`) and NO cross-domain foreign key.
 * The source rows carry NO preparation id; W4-O appends ONE owner-stated Preparation scope per learner (section L).
 */

import postgres from "postgres";
import { resolveReadApiDatabaseUrl } from "../config.js";

/**
 * A named CHECK constraint that later slices re-bound in place (sections G and H). `definition` is the catalog's own
 * rendering (`pg_get_constraintdef`) of `check`, so an already-converged store is recognised from the catalog alone.
 */
export interface ConvergedCheck {
  readonly table: string;
  readonly name: string;
  readonly check: string;
  readonly definition: string;
}

export const CONVERGED_CHECKS: readonly ConvergedCheck[] = [
  {
    table: "projection_gap_buffer",
    name: "chk_projection_gap_buffer_envelope_size",
    check: "CHECK (pg_column_size(envelope) <= 262144)",
    definition: "CHECK ((pg_column_size(envelope) <= 262144))",
  },
  {
    table: "projection_quarantine",
    name: "chk_projection_quarantine_envelope_size",
    check: "CHECK (envelope IS NULL OR pg_column_size(envelope) <= 262144)",
    definition: "CHECK (((envelope IS NULL) OR (pg_column_size(envelope) <= 262144)))",
  },
  {
    table: "learner_home_planner_tasks",
    name: "chk_learner_home_planner_tasks_keys",
    check: "CHECK ((subject_key IS NULL OR char_length(subject_key) <= 128) AND (topic_key IS NULL OR char_length(topic_key) <= 128))",
    definition: "CHECK ((((subject_key IS NULL) OR (char_length(subject_key) <= 128)) AND ((topic_key IS NULL) OR (char_length(topic_key) <= 128))))",
  },
];

/**
 * W4-O — replaces a named CHECK only when it is ABSENT or its catalog definition DIFFERS (an older bound, or NOT VALID).
 * An unconditional DROP/ADD took ACCESS EXCLUSIVE on a worker-written table and rescanned it on EVERY run; a converged
 * store now costs one catalog read and takes no table lock. The identifiers are the constants above, never input.
 */
async function convergeCheckConstraint(tx: postgres.TransactionSql, c: ConvergedCheck): Promise<void> {
  const current = await tx<{ def: string }[]>`
    SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = ${c.table}::regclass AND conname = ${c.name}
  `;
  if (current.length === 1 && current[0].def === c.definition) return;
  await tx.unsafe(`ALTER TABLE ${c.table} DROP CONSTRAINT IF EXISTS ${c.name}, ADD CONSTRAINT ${c.name} ${c.check}`);
}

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
    // bound as the backbone — 262 144 bytes since W4-L D1 as amended, section G) so the event can be replayed
    // once the gap heals — never a source-domain row.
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

    // F. LearnerHome planner rows (W4-L, append-only). One row per program day and one per task, keyed by the projection
    // VERSION + learner + the owner's id, so a rebuild writes beside the live version; the watermark is the checkpoint's.
    // The CHECKs mirror the closed `planner.day.changed` v1 day / task domain (no free text beyond the title, no timestamps
    // of the source). A task belongs to exactly one day of the same learner and version; the writers keep that (no FK: the
    // L4 schema keeps foreign keys inside the projection_* substrate).
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_planner_days (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          program_day_id UUID NOT NULL,
          day_date DATE NOT NULL,
          day_number SMALLINT NOT NULL,
          phase TEXT NOT NULL,
          is_buffer BOOLEAN NOT NULL,
          is_rest_day BOOLEAN NOT NULL,
          is_exam_day BOOLEAN NOT NULL,
          closed BOOLEAN NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, program_day_id),
          CONSTRAINT chk_learner_home_planner_days_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_planner_days_number CHECK (day_number BETWEEN 1 AND 82),
          CONSTRAINT chk_learner_home_planner_days_phase CHECK (phase IN ('temel', 'gelisim', 'deneme', 'taper', 'sinav'))
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_planner_days_user
        ON learner_home_planner_days (projection_version, user_id, day_date);
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_planner_tasks (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          task_id UUID NOT NULL,
          program_day_id UUID NOT NULL,
          task_type TEXT NOT NULL,
          status TEXT NOT NULL,
          title TEXT NOT NULL,
          subject_key TEXT,
          topic_key TEXT,
          target_questions INTEGER,
          carried BOOLEAN NOT NULL,
          sort_order INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, task_id),
          CONSTRAINT chk_learner_home_planner_tasks_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_planner_tasks_type CHECK (
            task_type IN ('konu_calisma', 'soru_cozumu', 'tekrar', 'deneme', 'deneme_analizi', 'yanlis_analizi')
          ),
          CONSTRAINT chk_learner_home_planner_tasks_status CHECK (status IN ('bekliyor', 'tamamlandi', 'devredildi', 'iptal')),
          CONSTRAINT chk_learner_home_planner_tasks_title CHECK (char_length(title) BETWEEN 1 AND 200),
          CONSTRAINT chk_learner_home_planner_tasks_keys CHECK (
            (subject_key IS NULL OR char_length(subject_key) <= 128) AND (topic_key IS NULL OR char_length(topic_key) <= 128)
          ),
          CONSTRAINT chk_learner_home_planner_tasks_target CHECK (target_questions IS NULL OR target_questions BETWEEN 0 AND 32767),
          CONSTRAINT chk_learner_home_planner_tasks_sort CHECK (sort_order BETWEEN -32768 AND 32767)
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_planner_tasks_day
        ON learner_home_planner_tasks (projection_version, user_id, program_day_id);
    `;

    // G. W4-L D1 (docs/architecture/W4L_PLANNER_SOURCE.md §6) — the envelope bound of the gap buffer and of the
    // quarantine follows the backbone's: 262 144 bytes (D1 as amended in §6.1 — one `planner.day.changed` event carries a
    // complete program day and may exceed the former 8 KiB and the interim 64 KiB). Append-only and idempotent: the same
    // named constraints are replaced in place — W4-O: ONLY when absent or different (see `CONVERGED_CHECKS`).
    // H. W4-L D5 (§6.1) — the task key bounds follow the contract back to <= 128 (the owner's identifier width); the title
    // stays 1..200 (the producer truncates a longer stored title on the wire). Idempotent: a store created under the interim
    // 64-character key bound converges to the same named constraint.
    for (const check of CONVERGED_CHECKS) await convergeCheckConstraint(tx, check);

    // I. LearnerHome exam rows (W4-M, docs/architecture/W4M_ASSESSMENT_SOURCE.md §4, append-only). One row per LIVE practice
    // exam and one per subject result of it, keyed by the projection VERSION + learner + the owner's exam id (+ subject id), so
    // a rebuild writes beside the live version; the watermark is the checkpoint's. The CHECKs mirror the closed
    // `assessment.exam.changed` v1 live state (no name / publisher / note: free text stays with the owner; no topic results).
    // `exam_created_at` is the owner's `createdAt` (the ordering tie-breaker after the date), distinct from this row's own
    // `created_at`. `subject_id` uses the "C" collation so the key order IS the contract's code-point order. A deleted exam
    // has no row (a tombstone deletes the exam and its results). A result belongs to exactly one exam of the same learner and
    // version; the writers keep that (no FK: the L4 schema keeps foreign keys inside the projection_* substrate).
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_exams (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          exam_id UUID NOT NULL,
          exam_date DATE NOT NULL,
          exam_created_at TIMESTAMPTZ NOT NULL,
          exam_type TEXT NOT NULL,
          total_questions INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, exam_id),
          CONSTRAINT chk_learner_home_exams_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_exams_type CHECK (exam_type IN ('genel_deneme', 'gy_brans', 'gk_brans', 'konu_denemesi')),
          CONSTRAINT chk_learner_home_exams_total CHECK (total_questions BETWEEN 1 AND 32767)
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_exams_user
        ON learner_home_exams (projection_version, user_id, exam_date DESC, exam_created_at DESC, exam_id);
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_exam_subject_results (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          exam_id UUID NOT NULL,
          subject_id TEXT COLLATE "C" NOT NULL,
          correct INTEGER NOT NULL,
          wrong INTEGER NOT NULL,
          blank INTEGER NOT NULL,
          net NUMERIC(5, 2) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, exam_id, subject_id),
          CONSTRAINT chk_learner_home_exam_subject_results_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_exam_subject_results_subject CHECK (char_length(subject_id) BETWEEN 1 AND 128),
          CONSTRAINT chk_learner_home_exam_subject_results_counts CHECK (
            correct BETWEEN 0 AND 32767 AND wrong BETWEEN 0 AND 32767 AND blank BETWEEN 0 AND 32767
          ),
          CONSTRAINT chk_learner_home_exam_subject_results_net CHECK (net BETWEEN -999.99 AND 999.99)
      );
    `;

    // J. LearnerHome review-item rows (W4-N, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1 / §3, append-only). One row per
    // LIVE spaced-repetition review item of the Progress owner, keyed by the projection VERSION + learner + the owner's item id,
    // so a rebuild writes beside the live version; the watermark is the checkpoint's. The CHECKs mirror the closed
    // `review.item.changed` v1 live state: `ref_type` / `status` are the owner's bounded strings (1..24 code points, NOT closed
    // enums), `topic_id` may be NULL or any string up to 128 (an empty string included), `current_step` is the closed ladder
    // and `lapse_count` the owner's SMALLINT range, never negative. A deleted item has no row (a tombstone deletes it). The
    // index serves the due-queue read (`next_review_date <= today`).
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_review_items (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          review_item_id UUID NOT NULL,
          ref_type TEXT NOT NULL,
          topic_id TEXT,
          wrong_answer_id UUID,
          current_step SMALLINT NOT NULL,
          next_review_date DATE NOT NULL,
          status TEXT NOT NULL,
          lapse_count INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, review_item_id),
          CONSTRAINT chk_learner_home_review_items_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_review_items_ref_type CHECK (char_length(ref_type) BETWEEN 1 AND 24),
          CONSTRAINT chk_learner_home_review_items_topic CHECK (topic_id IS NULL OR char_length(topic_id) <= 128),
          CONSTRAINT chk_learner_home_review_items_step CHECK (current_step IN (1, 3, 7, 14, 30)),
          CONSTRAINT chk_learner_home_review_items_status CHECK (char_length(status) BETWEEN 1 AND 24),
          CONSTRAINT chk_learner_home_review_items_lapses CHECK (lapse_count BETWEEN 0 AND 32767)
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_review_items_due
        ON learner_home_review_items (projection_version, user_id, next_review_date, review_item_id);
    `;

    // K. LearnerHome insight rows (W4-N, §2 / §3, append-only). One row per insight of the Analytics owner (every status), keyed
    // by the projection VERSION + learner + the owner's insight id. The CHECKs mirror the closed `insight.changed` v1 state: the
    // three closed enums, the display text the strip shows (title 1..200, body 1..2000 code points — the producer degrades a
    // longer or empty stored value on the wire), the keys NULL or up to 128. `insight_created_at` is the owner's `createdAt`
    // (the strip's ordering key), distinct from this row's own `created_at`. An insight TOMBSTONE (W4-N §6 — a backup import
    // removed the insight) deletes its row; account deletion is covered by `fenceAndPurgeUser`.
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_insights (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          insight_id UUID NOT NULL,
          insight_type TEXT NOT NULL,
          severity TEXT NOT NULL,
          status TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          subject_id TEXT,
          topic_id TEXT,
          insight_created_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id, insight_id),
          CONSTRAINT chk_learner_home_insights_version CHECK (projection_version >= 1),
          CONSTRAINT chk_learner_home_insights_type CHECK (
            insight_type IN (
              'zayif_konu', 'dusus_trendi', 'yukselis_trendi', 'tekrar_birikimi',
              'davranissal', 'sure_yonetimi', 'agirlik_sapmasi', 'devir_tikanmasi'
            )
          ),
          CONSTRAINT chk_learner_home_insights_severity CHECK (severity IN ('bilgi', 'uyari', 'kritik')),
          CONSTRAINT chk_learner_home_insights_status CHECK (status IN ('aktif', 'okundu', 'cozuldu', 'arsiv')),
          CONSTRAINT chk_learner_home_insights_title CHECK (char_length(title) BETWEEN 1 AND 200),
          CONSTRAINT chk_learner_home_insights_body CHECK (char_length(body) BETWEEN 1 AND 2000),
          CONSTRAINT chk_learner_home_insights_keys CHECK (
            (subject_id IS NULL OR char_length(subject_id) <= 128) AND (topic_id IS NULL OR char_length(topic_id) <= 128)
          )
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_learner_home_insights_user
        ON learner_home_insights (projection_version, user_id, insight_created_at DESC, insight_id);
    `;

    // L. LearnerHome Preparation scope cache (W4-O, docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O", PLATFORM_ARCHITECTURE
    // §R5.2, append-only). One row per learner at the projection VERSION: the Preparation the learner's tiles are scoped to,
    // exactly as the Preparation owner stated it (the W4-D baseline answer). It is written ONLY from the bootstrap's
    // own baseline resolution (refreshed on every bootstrap, never derived here) and read by the LearnerHome read model; no
    // row means "not resolved yet" and every tile is then served `warming`. Account deletion is covered by `fenceAndPurgeUser`.
    await tx`
      CREATE TABLE IF NOT EXISTS learner_home_preparations (
          projection_version INTEGER NOT NULL,
          user_id UUID NOT NULL,
          preparation_id UUID NOT NULL,
          resolved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (projection_version, user_id),
          CONSTRAINT chk_learner_home_preparations_version CHECK (projection_version >= 1)
      );
    `;

    // M. W4-T projection rebuild (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-T", PLATFORM_ARCHITECTURE §R10 / §J15,
    // append-only). Three substrate tables, no source vocabulary and no foreign key:
    //  - projection_pointer: ONE row per projection naming the version the read path and the runtime serve. No row means
    //    the projection's initial version (1). Switched in ONE transaction by a compare-and-set, so a cutover is never partial.
    //  - projection_rebuilds: the RebuildProjection workflow-state record (one per attempt): from / to version, state, the
    //    per-source progress (state, counts, watermark extremes, error code only) and the validation summary (counts only).
    //    At most ONE open rebuild per projection (the partial unique index); `to_version` is always `from_version + 1`.
    //  - projection_rebuild_learners: the per-learner, per-source outcome of the snapshot step (the resume point: a learner
    //    with a row is never fetched again for that source) and the source watermark it was attached at. Purged by user id.
    //    A FAILED learner (W4-T decision T2) carries its upper-snake failure code, its attempt count and the earliest instant
    //    it is retried (capped exponential backoff); the operator's explicit `accept-failures` turns it into SKIPPED_ACCEPTED.
    //  - idx_projection_checkpoints_roster: the rebuild roster's keyset walk (W4-T decision T6) — the distinct learners of
    //    one projection version in user order, off an index range instead of a full scan per batch.
    await tx`
      CREATE TABLE IF NOT EXISTS projection_pointer (
          projection_name TEXT PRIMARY KEY,
          active_version INTEGER NOT NULL,
          previous_version INTEGER,
          rebuild_id UUID,
          switched_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT chk_projection_pointer_active CHECK (active_version >= 1),
          CONSTRAINT chk_projection_pointer_previous CHECK (previous_version IS NULL OR previous_version >= 1)
      );
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS projection_rebuilds (
          rebuild_id UUID PRIMARY KEY,
          projection_name TEXT NOT NULL,
          from_version INTEGER NOT NULL,
          to_version INTEGER NOT NULL,
          state TEXT NOT NULL,
          source_progress JSONB NOT NULL DEFAULT '{}'::jsonb,
          validation JSONB,
          error_code TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          validated_at TIMESTAMPTZ,
          switched_at TIMESTAMPTZ,
          retired_at TIMESTAMPTZ,
          cancelled_at TIMESTAMPTZ,
          CONSTRAINT chk_projection_rebuilds_versions CHECK (from_version >= 1 AND to_version = from_version + 1),
          CONSTRAINT chk_projection_rebuilds_state CHECK (state IN ('SNAPSHOTTING', 'VALIDATING', 'PAUSED', 'SWITCHED', 'RETIRED', 'CANCELLED')),
          CONSTRAINT chk_projection_rebuilds_error CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9_]{0,63}$')
      );
    `;
    await tx`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_projection_rebuilds_open
        ON projection_rebuilds (projection_name) WHERE state IN ('SNAPSHOTTING', 'VALIDATING', 'PAUSED', 'SWITCHED');
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS projection_rebuild_learners (
          rebuild_id UUID NOT NULL,
          source_name TEXT NOT NULL,
          user_id UUID NOT NULL,
          outcome TEXT NOT NULL,
          watermark BIGINT,
          error_code TEXT,
          attempts INTEGER NOT NULL DEFAULT 1,
          next_attempt_at TIMESTAMPTZ,
          recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (rebuild_id, source_name, user_id),
          CONSTRAINT chk_projection_rebuild_learners_outcome CHECK (
            outcome IN ('ATTACHED', 'SKIPPED_INELIGIBLE', 'SKIPPED_NO_BASELINE', 'SKIPPED_FENCED', 'FAILED', 'SKIPPED_ACCEPTED')
          ),
          CONSTRAINT chk_projection_rebuild_learners_watermark CHECK (watermark IS NULL OR watermark >= 0),
          CONSTRAINT chk_projection_rebuild_learners_error CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
          CONSTRAINT chk_projection_rebuild_learners_failed CHECK ((outcome = 'FAILED') = (next_attempt_at IS NOT NULL) AND (outcome NOT IN ('FAILED', 'SKIPPED_ACCEPTED') OR error_code IS NOT NULL)),
          CONSTRAINT chk_projection_rebuild_learners_attempts CHECK (attempts >= 1)
      );
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_rebuild_learners_user
        ON projection_rebuild_learners (user_id);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_projection_checkpoints_roster
        ON projection_checkpoints (projection_name, projection_version, user_id) WHERE user_id IS NOT NULL;
    `;
  });
}

/**
 * W4-O — the tables the READ SERVER reads (the read model: checkpoints, the fence, the five source tables, the Preparation
 * scope; W4-T: the read pointer naming the served version). The server never migrates: it applies no DDL and takes no catalog
 * lock (the worker / `db:migrate` own the schema), it only checks that these tables exist before it reports ready.
 */
export const READ_SERVER_SCHEMA_TABLES: readonly string[] = [
  "projection_pointer",
  "projection_checkpoints",
  "projection_subject_fence",
  "learner_home_study_sessions",
  "learner_home_planner_days",
  "learner_home_planner_tasks",
  "learner_home_exams",
  "learner_home_exam_subject_results",
  "learner_home_review_items",
  "learner_home_insights",
  "learner_home_preparations",
];

/** Read-only catalog check (no DDL, no lock beyond a catalog read): the read-server tables that are still missing. */
export async function missingReadServerSchemaTables(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    SELECT t.name FROM jsonb_array_elements_text(${sql.json(READ_SERVER_SCHEMA_TABLES as never)}::jsonb) AS t(name)
    WHERE to_regclass(t.name) IS NULL
  `;
  return rows.map((r) => String(r.name));
}

/**
 * W4-T — the relations the rebuild CLI reads and writes: the read-server tables (the pointer and the read model it compares),
 * the checkpoint substrate it purges, its own workflow record and resume rows, and the roster index (the newest W4-T DDL, so
 * a store migrated before it is reported unmigrated too). The CLI never migrates (decision T8): like the read server it
 * runs next to the live worker, so it only checks these exist and refuses otherwise.
 */
export const REBUILD_SCHEMA_RELATIONS: readonly string[] = [
  ...READ_SERVER_SCHEMA_TABLES,
  "projection_gap_buffer",
  "projection_quarantine",
  "projection_rebuilds",
  "projection_rebuild_learners",
  "idx_projection_checkpoints_roster",
];

/** Read-only catalog check (no DDL, no lock beyond a catalog read): the rebuild relations that are still missing. */
export async function missingRebuildSchemaRelations(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    SELECT t.name FROM jsonb_array_elements_text(${sql.json(REBUILD_SCHEMA_RELATIONS as never)}::jsonb) AS t(name)
    WHERE to_regclass(t.name) IS NULL
  `;
  return rows.map((r) => String(r.name));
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
