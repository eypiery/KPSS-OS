import type { BlockId, ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Block,
  BlockConcept,
  BlockFactRef,
  BlockLearningObjective,
  BlockVersion,
  SemanticVersion,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus, KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { OwnershipTarget } from "./ownership";
import type { KeTransaction } from "./transaction";

/**
 * `BlockRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: block + sürümler + join satırlarını (LO/concept/fact ref)
 * yükle/ekle; tipe/duruma/alana göre sorgula.
 *
 * ASLA yapmaz: bloğu doğrulamak (bu domain katmanının/Validation
 * Engine'in sorumluluğudur, §8).
 */
export interface BlockRepository {
  findById(id: BlockId, tx?: KeTransaction): Promise<Block | null>;
  /**
   * P2-C — koşullu durum güncellemesi (compare-and-swap): `WHERE id=...
   * AND status=expectedStatus`. Etkilenen satır sayısı 0 ise `false`
   * döner (`GovernanceRepository.updateRfcStage`, P2-B.1 ile aynı desen)
   * — `LifecycleService.transition`in gerektirdiği kalıcılık boşluğunu
   * kapatır (bkz. `common.ts` Full Red Team Finding 11).
   */
  updateStatusIfCurrent(id: BlockId, expectedStatus: KeStatus, newStatus: KeStatus, tx?: KeTransaction): Promise<boolean>;
  /**
   * P2-J — Architecture §3.4: "`latest_published_version` is a derived
   * pointer... updated in the same transaction as the publish." `status`u
   * `"published"`e ve `latest_published_version`i AYNI tek satırlı UPDATE'te
   * (yukarıdaki `updateStatusIfCurrent` ile AYNI CAS deseni: `WHERE id=...
   * AND status=expectedStatus`) birlikte yazar — tek atomik ifade zaten
   * "aynı işlem" gereğini karşılar, ayrı bir `db.transaction` sarmalayıcısı
   * GEREKMEZ. Çağıran (`LifecycleService`), yayınlanacak sürümü ÖNCEDEN
   * (`listVersions(...).at(-1)`) belirler ve buraya parametre olarak verir.
   */
  publishVersionIfCurrent(
    id: BlockId,
    expectedStatus: KeStatus,
    version: SemanticVersion,
    tx?: KeTransaction,
  ): Promise<boolean>;
  findByTypeAndStatus(type: string, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findBySubjectAndStatus(subject: KeSubject, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findVersion(id: BlockId, version: SemanticVersion, tx?: KeTransaction): Promise<BlockVersion | null>;
  /** P2-J — `createdAt` artan sırayla (Architecture §3.4 "latest" tanımı; `FactNodeRepository.listVersions` ile AYNI konvansiyon, P2-C). */
  listVersions(id: BlockId, tx?: KeTransaction): Promise<readonly BlockVersion[]>;
  listLearningObjectives(id: BlockId, tx?: KeTransaction): Promise<readonly BlockLearningObjective[]>;
  listConcepts(id: BlockId, tx?: KeTransaction): Promise<readonly BlockConcept[]>;
  listFactRefs(id: BlockId, tx?: KeTransaction): Promise<readonly BlockFactRef[]>;
  insert(block: Block, tx?: KeTransaction): Promise<void>;
  insertVersion(version: BlockVersion, tx?: KeTransaction): Promise<void>;
  linkLearningObjective(link: BlockLearningObjective, tx?: KeTransaction): Promise<void>;
  linkConcept(link: BlockConcept, tx?: KeTransaction): Promise<void>;
  linkFactRef(link: BlockFactRef, tx?: KeTransaction): Promise<void>;
  /**
   * P2-E (Concept Merge) — kaybedene bağlı TÜM `block_concept` satırlarını
   * kazanana taşır (Content Spec §7.5). `block_concept`in bileşik PK'si
   * `(block_id, concept_id)`dir — bir Block ZATEN hem kaybedene HEM
   * kazanana bağlıysa, kör bir UPDATE tekillik ihlaline yol açardı. Bu
   * yüzden: (1) kazananda ZATEN var olan `block_id`ler için kaybedenin
   * satırı SİLİNİR (ilişki mantıksal olarak zaten mevcuttur — dedup); (2)
   * kalan satırlar kazanana taşınır. Sonuç: her mantıksal (block, concept)
   * ilişkisi TAM OLARAK BİR KEZ var olur, mükerrer satır KALMAZ.
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
  /**
   * P2-F (Governance Ownership Transfer, Content Spec §18.5) — koşullu
   * sahiplik devri. Bkz. `ConceptRepository.transferOwnershipIfCurrent`
   * doc'u (aynı desen, aynı `OwnershipTarget` ayırt edicisi).
   */
  transferOwnershipIfCurrent(
    id: BlockId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean>;
}
