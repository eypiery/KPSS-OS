import type { ReviewRecordId } from "@/domain/knowledge-engine/shared/ids";
import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `ReviewRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: değişmez (append-only) inceleme kayıtlarını ekle.
 *
 * ASLA yapmaz: sonuca karar vermek — bu `ReviewService`'in (§6, Review
 * Workflow) sorumluluğudur. Kayıtlar asla güncellenmez/silinmez
 * (Review §24.1).
 */
export interface ReviewRepository {
  findById(id: ReviewRecordId, tx?: KeTransaction): Promise<ReviewRecord | null>;
  listForContent(contentRef: string, tx?: KeTransaction): Promise<readonly ReviewRecord[]>;
  append(record: ReviewRecord, tx?: KeTransaction): Promise<void>;
}
