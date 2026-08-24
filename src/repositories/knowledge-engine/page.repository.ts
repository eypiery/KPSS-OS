import type { PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Page, PageBlock, PageLearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { OwnershipTarget } from "./ownership";
import type { KeTransaction } from "./transaction";

/**
 * `PageRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: page + sıralı kompozisyonu yükle/ekle.
 *
 * ASLA yapmaz: pedagojik kompozisyon kararı vermek — bu `PageService`'in
 * sorumluluğudur (§6, Content Spec §10).
 */
export interface PageRepository {
  findById(id: PageId, tx?: KeTransaction): Promise<Page | null>;
  listBlocks(id: PageId, tx?: KeTransaction): Promise<readonly PageBlock[]>;
  listLearningObjectives(id: PageId, tx?: KeTransaction): Promise<readonly PageLearningObjective[]>;
  insert(page: Page, tx?: KeTransaction): Promise<void>;
  appendBlock(pageBlock: PageBlock, tx?: KeTransaction): Promise<void>;
  linkLearningObjective(link: PageLearningObjective, tx?: KeTransaction): Promise<void>;
  /**
   * P2-C — koşullu durum güncellemesi (compare-and-swap), `BlockRepository.
   * updateStatusIfCurrent`/`GovernanceRepository.updateRfcStage` ile aynı
   * desen — `LifecycleService.transition`in kalıcılık boşluğunu kapatır.
   */
  updateStatusIfCurrent(id: PageId, expectedStatus: KeStatus, newStatus: KeStatus, tx?: KeTransaction): Promise<boolean>;
  /**
   * P2-F (Governance Ownership Transfer, Content Spec §18.5) — koşullu
   * sahiplik devri. Bkz. `ConceptRepository.transferOwnershipIfCurrent`
   * doc'u (aynı desen, aynı `OwnershipTarget` ayırt edicisi).
   */
  transferOwnershipIfCurrent(
    id: PageId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean>;
}
