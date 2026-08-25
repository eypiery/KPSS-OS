import type { BlockId, ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { OwnershipTarget } from "./ownership";
import type { KeTransaction } from "./transaction";

/**
 * `FactNodeRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: fact node + sürümlerini yükle/ekle; fan-out sorguları
 * (`byConceptId`, `dependentsOf`).
 *
 * ASLA yapmaz: bir olgunun değişip değişemeyeceğine karar vermek — bu
 * `FactNodeService` (§6) ve doğrulama katmanının (`M-06`, `M-07`)
 * sorumluluğundadır. Bu arayüz yalnızca persistence sözleşmesidir, kural
 * içermez.
 *
 * P2-C — `dependentsOf`in dönüş tipi `Promise<readonly BlockId[]>` olarak
 * DÜZELTİLDİ (Sprint 0/2 arayüz kusuru, bkz. teslim raporu §7): Fact
 * Node'lar birbirine ASLA `block_fact_ref` ile bağlanmaz — bu indeks
 * yalnızca BU OLGUYA referans veren BLOK'ları döndürür. Eski `FactNodeId[]`
 * imzası, doğru veriyi yanlış tipe zorlamadan asla dolduruLAMAZDI (hatalı
 * etiketleme uydurmak yerine önceden `throw` ediyordu); yeni Category-A
 * kanıtı: `block_fact_ref` tablosu ZATEN VAR (şema değişikliği YOK), bu
 * yalnızca arayüzü kendi belgesiyle/gerçek semantiğiyle uyumlu hale getirir.
 */
export interface FactNodeRepository {
  findById(id: FactNodeId, tx?: KeTransaction): Promise<FactNode | null>;
  findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly FactNode[]>;
  findVersion(id: FactNodeId, version: SemanticVersion, tx?: KeTransaction): Promise<FactNodeVersion | null>;
  listVersions(id: FactNodeId, tx?: KeTransaction): Promise<readonly FactNodeVersion[]>;
  /** `block_fact_ref(fact_node_id)` indeksi üzerinden fan-out — BU OLGUYA referans veren blokların ID'leri (Content Spec §6.4, §19.6) */
  dependentsOf(id: FactNodeId, tx?: KeTransaction): Promise<readonly BlockId[]>;
  insert(factNode: FactNode, tx?: KeTransaction): Promise<void>;
  insertVersion(version: FactNodeVersion, tx?: KeTransaction): Promise<void>;
  /**
   * P2-E (Concept Merge) — kaybedene bağlı TÜM fact_node'ları kazanana
   * taşır (Content Spec §7.5: "kaybedene bağlı tüm referanslar kazanan
   * ID'ye taşınır"). Basit UPDATE — `fact_node.concept_id` üzerinde
   * tekillik kısıtı YOK (bir concept'e birden çok fact_node bağlı olması
   * normaldir), bu yüzden mükerrer/dedup denetimi gerekmez (bkz.
   * `block.repository.ts`teki `block_concept` ile karşılaştır — o
   * bileşik PK nedeniyle dedup gerektirir, bu gerektirmez).
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
  /**
   * P2-F (Governance Ownership Transfer, Content Spec §18.5) — koşullu
   * sahiplik devri. Bkz. `ConceptRepository.transferOwnershipIfCurrent`
   * doc'u (aynı desen, aynı `OwnershipTarget` ayırt edicisi).
   */
  transferOwnershipIfCurrent(
    id: FactNodeId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean>;
  /**
   * P2-P — `fact_node.latest_published_version`i TEK atomik CAS UPDATE ile
   * TAM `candidateVersion`e ilerletir. `BlockRepository.
   * promoteExactVersionIfCurrent`in (P2-O) AYNI deseni — ASLA "en son
   * oluşturulan"ı kendiliğinden SEÇMEZ, çağıran TAM adayı belirtir — ama
   * FactNode'un `status` kolonu YOKTUR (Content Spec §4.5: FactNode'un
   * yaşam döngüsü Block'unkiyle SİMETRİK DEĞİLDİR); CAS yalnızca
   * `id` + pointer eşleşmesini denetler.
   *
   * `expectedCurrentPublishedVersion: SemanticVersion | null` — FactNode
   * `null` pointer'la BAŞLAR (hiç yayınlanmamış). İLK yayın için çağıran
   * `null` geçer; CAS `latest_published_version IS NULL` denetler (SQL
   * `= NULL` ASLA eşleşmez — gerçeklemede `IS NULL` kullanılmalıdır).
   * Sonraki yayınlar için çağıran GERÇEK mevcut sürümü geçer.
   */
  promoteExactVersionIfCurrent(
    id: FactNodeId,
    candidateVersion: SemanticVersion,
    expectedCurrentPublishedVersion: SemanticVersion | null,
    tx?: KeTransaction,
  ): Promise<boolean>;
}
