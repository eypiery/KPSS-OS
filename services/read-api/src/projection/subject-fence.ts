/**
 * @fileoverview LOCAL user purge + anti-resurrection fence (W4-B).
 *
 * The L4 store holds durable, user-owned DERIVED state (checkpoints, buffered events,
 * quarantined events, and — in later slices — read-model rows). {@link fenceAndPurgeUser}
 * is the owned local primitive a later Account Lifecycle workflow will invoke. It does NOT
 * make this capability authoritative for anything, does NOT call Account Lifecycle and does
 * NOT orchestrate a deletion: it only guarantees that THIS derived store (a) holds nothing
 * more for the user and (b) cannot be made to recreate it by a late event.
 *
 * The fence row is NOT the canonical Account Lifecycle deletion tombstone and NOT an account
 * status. It means only: "this L4 capability must not recreate durable derived state for this
 * user until an explicit future canonical action says otherwise".
 *
 * RACE SAFETY. The purge takes the EXCLUSIVE per-user advisory guard; every apply / attach
 * takes the SHARED one before it looks at the fence. A purge therefore waits for in-flight
 * applies of that user, and every later apply sees the committed fence — a late event can
 * never slip a checkpoint or buffer row in behind the purge.
 */

import postgres from "postgres";
import { InvalidProjectionInputError } from "./errors.js";
import { isUuid, type L4Transaction } from "./model.js";
import { userGuardKey } from "./checkpoint-store.js";

/**
 * Every persistent L4 table of the capability, classified for the structural purge-inventory
 * test: a table that may hold user-associated data is either purged by `user_id` or is the
 * deliberately retained fence — a NEW table cannot silently escape purge coverage. W4-T: a
 * table that holds NO user data at all (no `user_id` column — pinned by the inventory test) is
 * `NO_USER_DATA`.
 */
export const L4_TABLE_INVENTORY = {
  projection_checkpoints: { category: "PURGED_BY_USER_ID", note: "per-stream checkpoint (carries the owning user_id)" },
  projection_gap_buffer: { category: "PURGED_BY_USER_ID", note: "buffered ordered events (bounded validated envelopes)" },
  projection_quarantine: {
    category: "PURGED_BY_USER_ID",
    note: "routable quarantine rows carry user_id + the validated envelope; unroutable rows carry NO user data and are not user-attributable",
  },
  learner_home_study_sessions: { category: "PURGED_BY_USER_ID", note: "LearnerHome study-session read-model rows (keyed by projection version + user)" },
  learner_home_planner_days: { category: "PURGED_BY_USER_ID", note: "LearnerHome planner program-day rows (keyed by projection version + user)" },
  learner_home_planner_tasks: { category: "PURGED_BY_USER_ID", note: "LearnerHome planner task rows (keyed by projection version + user)" },
  learner_home_exams: { category: "PURGED_BY_USER_ID", note: "LearnerHome practice-exam rows (keyed by projection version + user)" },
  learner_home_exam_subject_results: { category: "PURGED_BY_USER_ID", note: "LearnerHome exam subject-result rows (keyed by projection version + user)" },
  learner_home_review_items: { category: "PURGED_BY_USER_ID", note: "LearnerHome spaced-repetition review-item rows (keyed by projection version + user)" },
  learner_home_insights: { category: "PURGED_BY_USER_ID", note: "LearnerHome insight rows, display text included (keyed by projection version + user)" },
  learner_home_preparations: { category: "PURGED_BY_USER_ID", note: "LearnerHome owner-stated Preparation scope cache (keyed by projection version + user)" },
  projection_rebuild_learners: { category: "PURGED_BY_USER_ID", note: "W4-T rebuild resume point: per-learner, per-source snapshot outcome + watermark" },
  projection_rebuilds: { category: "NO_USER_DATA", note: "W4-T rebuild workflow-state record: versions, state, per-source counts / error codes only" },
  projection_pointer: { category: "NO_USER_DATA", note: "W4-T read pointer: the served version per projection" },
  projection_subject_fence: { category: "RETAINED_FENCE", note: "the local anti-resurrection fence itself — retained on purpose" },
} as const;

/** A caller-registered purger for user data a projection owns in this store (read-model rows). */
export type UserPurger = (tx: L4Transaction, userId: string) => Promise<void>;

export interface PurgeResult {
  /** True when this call created the fence (false when the user was already fenced). */
  readonly newlyFenced: boolean;
  readonly checkpointsDeleted: number;
  readonly bufferedEventsDeleted: number;
  readonly quarantineDeleted: number;
}

export interface PurgeOptions {
  readonly purgers?: readonly UserPurger[];
  /** Test seam: runs inside the transaction just before it commits. */
  readonly beforeCommit?: () => void | Promise<void>;
}

/**
 * In ONE L4 transaction: persist the local fence, delete the user's checkpoints, buffered
 * events and user-attributable quarantine rows, and run any registered projection purgers.
 * Idempotent — a repeat call finds nothing left to delete.
 */
export async function fenceAndPurgeUser(sql: postgres.Sql, userId: string, options: PurgeOptions = {}): Promise<PurgeResult> {
  if (!isUuid(userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  return sql.begin(async (tx) => {
    // EXCLUSIVE guard: waits for every in-flight apply/attach of this user (they hold it SHARED)
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${userGuardKey(userId)}::text, 0))`;

    const fenced = await tx`
      INSERT INTO projection_subject_fence (user_id) VALUES (${userId}::uuid)
      ON CONFLICT (user_id) DO NOTHING
      RETURNING user_id
    `;
    const buffered = await tx`DELETE FROM projection_gap_buffer WHERE user_id = ${userId}::uuid RETURNING sequence`;
    const quarantined = await tx`DELETE FROM projection_quarantine WHERE user_id = ${userId}::uuid RETURNING event_id`;
    const checkpoints = await tx`DELETE FROM projection_checkpoints WHERE user_id = ${userId}::uuid RETURNING source_stream`;
    await tx`DELETE FROM learner_home_study_sessions WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_planner_tasks WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_planner_days WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_exam_subject_results WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_exams WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_review_items WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_insights WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM learner_home_preparations WHERE user_id = ${userId}::uuid`;
    await tx`DELETE FROM projection_rebuild_learners WHERE user_id = ${userId}::uuid`;
    for (const purge of options.purgers ?? []) await purge(tx, userId);
    await options.beforeCommit?.();
    return {
      newlyFenced: fenced.length > 0,
      checkpointsDeleted: checkpoints.length,
      bufferedEventsDeleted: buffered.length,
      quarantineDeleted: quarantined.length,
    };
  });
}
