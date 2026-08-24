import type { ConceptId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { OwnershipTarget } from "./ownership";
import type { KeTransaction } from "./transaction";

/**
 * `LearningObjectiveRepository` — P2-E (Concept Merge), P2-F (Ownership
 * Transfer).
 *
 * Sprint 0'ın 10 frozen repository'si arasında YOKTU (bkz.
 * `validation.service.ts`in "frozen repository setinde LearningObjectiveRepository
 * yok" notu) — bu, o boşluğun tamamı DEĞİL, KASITLI OLARAK yalnızca gerçek
 * ihtiyaçların ihtiyaç duyduğu MİNİMAL kesittir: P2-E'de kaybedene bağlı
 * `learning_objective` satırlarını kazanana taşımak (Content Spec §7.5),
 * P2-F'te `learning_objective`in KENDİ sahiplik kolonlarını (Content Spec
 * §18.5) devretmek. `findById` P2-F için eklendi (merge'in ihtiyaç
 * duymadığı, ama Governance'ın "devredilecek TAM olarak hangi entity"yi
 * okuması için gereken minimal metot). Bu dosya bir Learning Objective ALT
 * SİSTEMİ (CRUD, validation, vb.) İCAT ETMEZ.
 */
export interface LearningObjectiveRepository {
  findById(id: LearningObjectiveId, tx?: KeTransaction): Promise<LearningObjective | null>;
  findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly LearningObjective[]>;
  /**
   * Kaybedene bağlı TÜM `learning_objective` satırlarını kazanana taşır.
   * Basit UPDATE — `learning_objective.concept_id` üzerinde tekillik kısıtı
   * YOK (bir concept'e birden çok LO bağlı olması normaldir), dedup
   * gerekmez (bkz. `fact-node.repository.ts` ile aynı gerekçe).
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
  /**
   * P2-F (Governance Ownership Transfer, Content Spec §18.5) — koşullu
   * sahiplik devri. Bkz. `ConceptRepository.transferOwnershipIfCurrent`
   * doc'u (aynı desen, aynı `OwnershipTarget` ayırt edicisi).
   */
  transferOwnershipIfCurrent(
    id: LearningObjectiveId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean>;
}
