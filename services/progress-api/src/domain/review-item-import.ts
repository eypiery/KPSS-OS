/**
 * @fileoverview importBackup — the typed refusal of a review item (`sr_items`) id that belongs to ANOTHER learner
 * (W4-N, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1).
 *
 * Before W4-N the import's `sr_items` upsert silently moved such an item to the importing learner (`user_id =
 * EXCLUDED.user_id`). That rewrote another learner's data and made their item vanish from their source without any
 * event on their stream. The upsert now never changes an existing row's owner: a conflicting row of another learner
 * updates nothing and the WHOLE import is rejected (409 CONFLICT, this typed detail code; the transaction rolls back,
 * so nothing changes and no sequence or outbox row is committed). Same rule as the study-session owner immutability
 * of W4-A (`study-session-import.ts`). The error carries no other learner's data and echoes no identifier.
 *
 * The same owner immutability holds for WRONG ANSWERS (W4-N §6 D1): the import's `wrong_answers` upsert used to move
 * another learner's wrong answer to the importer, which left that learner's SR items linked to a wrong answer of the
 * importer (a cross-learner link a later delete / import of the importer would cascade through, wiping the other
 * learner's review items). A wrong-answer id of another learner, or an SR item linked to a wrong answer of another
 * learner, now rejects the WHOLE import with {@link WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE}.
 */

import { ServiceError } from "@kpss/contracts";

/** The stable detail code of the refusal. */
export const REVIEW_ITEM_OWNERSHIP_CONFLICT_CODE = "REVIEW_ITEM_OWNERSHIP_CONFLICT" as const;

export function createReviewItemOwnershipConflictError(): ServiceError {
  const message =
    "İçe aktarma reddedildi: yedekteki bir tekrar maddesi kimliği başka bir kullanıcıya ait. Hiçbir veri değiştirilmedi.";
  return new ServiceError({
    code: "CONFLICT",
    statusCode: 409,
    message,
    details: [{ code: REVIEW_ITEM_OWNERSHIP_CONFLICT_CODE, message }],
  });
}

/** The stable detail code of the wrong-answer refusal (an id or an SR-item link that belongs to another learner). */
export const WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE = "WRONG_ANSWER_OWNERSHIP_CONFLICT" as const;

export function createWrongAnswerOwnershipConflictError(): ServiceError {
  const message =
    "İçe aktarma reddedildi: yedekteki bir yanlış cevap kaydı başka bir kullanıcıya ait. Hiçbir veri değiştirilmedi.";
  return new ServiceError({
    code: "CONFLICT",
    statusCode: 409,
    message,
    details: [{ code: WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE, message }],
  });
}
