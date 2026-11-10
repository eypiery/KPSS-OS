/**
 * @fileoverview W4-K — which learners are waiting for their historical baseline.
 *
 * A SNAPSHOT_REQUIRED stream starts WARMING at its first event and buffers until a snapshot is attached. Those checkpoint
 * rows are therefore the exact, self-maintaining work list of the bootstrap sweep: a learner leaves it the moment the
 * W4-J orchestrator attaches the baseline (the store flips the row out of WARMING in the same transaction).
 *
 * The caller passes the learners it is currently backing off as `excludeUserIds`, so a block of permanently failing
 * learners at the head of the list can never hide the ones behind it.
 */

import type postgres from "postgres";
import { isUuid, type ProjectionIdentity } from "../projection/model.js";

export const MAX_WARMING_BATCH = 500;
/** Upper bound on the exclusion list (the runner's backoff set); a larger set is a caller bug. */
export const MAX_WARMING_EXCLUSIONS = 50_000;

export interface WarmingLearnersQuery {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly limit: number;
  /** Learners to skip (e.g. backing off). */
  readonly excludeUserIds?: readonly string[];
}

/** Learners whose stream for `sourceName` is still WARMING without a baseline, oldest-waiting first. */
export async function listWarmingLearners(sql: postgres.Sql, q: WarmingLearnersQuery): Promise<string[]> {
  if (!Number.isSafeInteger(q.limit) || q.limit < 1 || q.limit > MAX_WARMING_BATCH) {
    throw new RangeError(`limit must be an integer from 1 to ${MAX_WARMING_BATCH}`);
  }
  const exclude = (q.excludeUserIds ?? []).filter(isUuid).map((u) => u.toLowerCase());
  if (exclude.length > MAX_WARMING_EXCLUSIONS) throw new RangeError(`at most ${MAX_WARMING_EXCLUSIONS} exclusions`);
  const rows = await sql`
    SELECT user_id
    FROM projection_checkpoints
    WHERE projection_name = ${q.projection.name}
      AND projection_version = ${q.projection.version}
      AND source_name = ${q.sourceName}
      AND stream_state = 'WARMING'
      AND baseline_attached = false
      AND user_id IS NOT NULL
      AND user_id::text NOT IN (SELECT jsonb_array_elements_text(${sql.json(exclude as never)}::jsonb))
    ORDER BY updated_at, source_stream
    LIMIT ${q.limit}
  `;
  return rows.map((r) => String(r.user_id).toLowerCase()).filter(isUuid);
}
