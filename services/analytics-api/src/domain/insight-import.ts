/**
 * @fileoverview importBackup — the typed refusal of an insight id that belongs to ANOTHER learner (W4-N,
 * docs/architecture/W4N_REMAINING_TILE_SOURCES.md §6).
 *
 * Before this rule the Analytics restore silently took such an insight over: an existing `insights` row with the same
 * id was overwritten and re-assigned to the importing learner (`user_id = EXCLUDED.user_id`). That rewrote another
 * learner's data and made their insight vanish from their source. The upsert now never changes an existing row's
 * owner (`… DO UPDATE … WHERE insights.user_id = EXCLUDED.user_id`): a conflicting row of another learner updates
 * nothing and the WHOLE import is rejected (409 CONFLICT, this typed detail code; the transaction rolls back, so
 * nothing changes and no sequence or outbox row is committed). Same rule as the Progress
 * `WRONG_ANSWER_OWNERSHIP_CONFLICT` / `REVIEW_ITEM_OWNERSHIP_CONFLICT` fixes of W4-N. The error carries no other
 * learner's data and echoes no identifier.
 */

import { ServiceError } from "@kpss/contracts";

/** The stable detail code of the refusal. */
export const INSIGHT_OWNERSHIP_CONFLICT_CODE = "INSIGHT_OWNERSHIP_CONFLICT" as const;

export function createInsightOwnershipConflictError(): ServiceError {
  const message = "İçe aktarma reddedildi: yedekteki bir içgörü kimliği başka bir kullanıcıya ait. Hiçbir veri değiştirilmedi.";
  return new ServiceError({
    code: "CONFLICT",
    statusCode: 409,
    message,
    details: [{ code: INSIGHT_OWNERSHIP_CONFLICT_CODE, message }],
  });
}
