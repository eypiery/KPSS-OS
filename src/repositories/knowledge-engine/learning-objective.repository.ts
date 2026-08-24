import type { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type { LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `LearningObjectiveRepository` — P2-E (Concept Merge).
 *
 * Sprint 0'ın 10 frozen repository'si arasında YOKTU (bkz.
 * `validation.service.ts`in "frozen repository setinde LearningObjectiveRepository
 * yok" notu) — bu, o boşluğun tamamı DEĞİL, KASITLI OLARAK yalnızca Concept
 * Merge'in gerçekten ihtiyaç duyduğu MİNİMAL kesitidir: kaybedene bağlı
 * `learning_objective` satırlarını kazanana taşımak (Content Spec §7.5) ve
 * bu taşımayı doğrulamak için concept bazında okuma. Bu dosya bir
 * Learning Objective ALT SİSTEMİ (CRUD, validation, vb.) İCAT ETMEZ —
 * yalnızca merge'in dört repoint hedefinden biridir (diğerleri: fact_node,
 * block_concept, glossary_entry).
 */
export interface LearningObjectiveRepository {
  findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly LearningObjective[]>;
  /**
   * Kaybedene bağlı TÜM `learning_objective` satırlarını kazanana taşır.
   * Basit UPDATE — `learning_objective.concept_id` üzerinde tekillik kısıtı
   * YOK (bir concept'e birden çok LO bağlı olması normaldir), dedup
   * gerekmez (bkz. `fact-node.repository.ts` ile aynı gerekçe).
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
}
