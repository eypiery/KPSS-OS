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
   * P2-J.1 — P2-J'nin `publishVersionIfCurrent`inin YERİNE geçer. O metot,
   * "hangi sürüm en son" seçimini çağıranın (`LifecycleService`) ÖNCEDEN,
   * AYRI bir `listVersions(...).at(-1)` SELECT'iyle yapmasını gerektiriyordu
   * — bu, SEÇİM ile YAZMA arasında bir TOCTOU penceresi açıyordu: SEÇİM
   * tamamlandıktan ama UPDATE commit olmadan ÖNCE yeni bir `block_version`
   * eklenirse (`BlockService.createVersion` blok durumuna göre HİÇBİR
   * ŞEKİLDE kısıtlı DEĞİLDİR — Content Spec §9.3 zaten yayınlanmış içeriğe
   * yeni sürüm eklenmesini "her değişiklik yeni bir sürüm üretir" diyerek
   * AÇIKÇA normal sayar), pointer KALICI olarak bayat bir sürüme
   * kilitlenebilirdi — `published`dan geri dönüş YOKTUR (AP-26), bu yüzden
   * bu kendiliğinden asla düzelmez.
   *
   * Çözüm: "hangi sürüm en son" sorusunu ayrı bir SELECT'e değil, TEK UPDATE
   * ifadesinin kendi ilişkisel alt sorgusuna taşımak — Postgres bunu TEK,
   * bölünemez bir ifade olarak yürütür (Architecture §3.4/§13.3: pointer
   * "yalnızca yayın işleminin İÇİNDE yazılır"). CAS koruması AYNIDIR
   * (`WHERE id=... AND status=expectedStatus`); hiç sürüm yoksa alt sorgu
   * `NULL` döner (yeni bir kural İCAT EDİLMEDİ — P2-J'nin "sürümsüz yayın"
   * davranışı KORUNUR, ayrıca bir dal gerekmez).
   */
  publishLatestVersionIfCurrent(id: BlockId, expectedStatus: KeStatus, tx?: KeTransaction): Promise<boolean>;
  /**
   * P2-O — POST-yayın güncelleme tanıtımı (Content Spec §9.3: yayınlanmış
   * içeriğe yeni sürüm eklenmesi normaldir). `publishLatestVersionIfCurrent`in
   * (İLK yayın) YERİNE geçmez — o metot "hangi sürüm en son"u kendi seçer;
   * bu metot çağıranın (`BlockService.promoteUpdateVersion`) ZATEN
   * uygunluğunu doğruladığı TAM `candidateVersion`i alır, ASLA kendi
   * seçim yapmaz. CAS koşulu status='published' VE pointer'ın TAM
   * `expectedCurrentPublishedVersion`e eşit olmasını birlikte denetler —
   * tek atomik UPDATE ifadesi (P2-J.1 ile AYNI "tek ifade = bölünemez"
   * gerekçesi): (1) `status != 'published'` ise (henüz hiç yayınlanmamış,
   * ya da `deprecated`e geçmiş) CAS başarısız olur — bu, tanıtımın
   * `published -> deprecated` ile YARIŞMASINI güvenli kılar (deprecation
   * önce commit olursa tanıtım ASLA pointer'ı ilerletemez); (2) pointer
   * beklenenden FARKLIYSA (başka bir tanıtım zaten kazandı) CAS başarısız
   * olur. Durum HER İKİ durumda da `published` olarak KALIR — bu metot
   * `status`u ASLA değiştirmez.
   */
  promoteExactVersionIfCurrent(
    id: BlockId,
    candidateVersion: SemanticVersion,
    expectedCurrentPublishedVersion: SemanticVersion,
    tx?: KeTransaction,
  ): Promise<boolean>;
  findByTypeAndStatus(type: string, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findBySubjectAndStatus(subject: KeSubject, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findVersion(id: BlockId, version: SemanticVersion, tx?: KeTransaction): Promise<BlockVersion | null>;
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
