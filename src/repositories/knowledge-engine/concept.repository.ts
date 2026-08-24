import type { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Concept,
  ConceptAlias,
  ConceptLifecycleEvent,
  ConceptRedirect,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { OwnershipTarget } from "./ownership";
import type { KeTransaction } from "./transaction";

/**
 * `ConceptRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: concept, alias, lifecycle event yükle/ekle; redirect
 * çözümleme (tek sıçrama, `M-09`).
 *
 * ASLA yapmaz: lifecycle operasyonunun (rename/merge/split/…) meşru olup
 * olmadığına karar vermek — bu `ConceptLifecycleService`'in (§6, Content
 * Spec §7.5) sorumluluğundadır.
 *
 * P2-C — `updateCanonicalNameIfCurrent`/`updateStatusIfCurrent` bu
 * sözleşmenin TAMAMLANMASIDIR (Sprint 3'ten kalan gerçek boşluk —
 * repository `canonical_name`/`lifecycle_status`ı güncelleyemiyordu, bkz.
 * `common.ts` Full Red Team Finding 11), yeni bir sorumluluk İCAT EDİLMEDİ.
 *
 * P2-C devam — `updateCanonicalNameIfCurrent` KOŞULLU hale getirildi
 * (`expectedCanonicalName` parametresi + `boolean` dönüşü, önceki
 * koşulsuz `updateCanonicalName`in yerine): iki eşzamanlı `rename` AYNI
 * `oldName` okumasına göre iki FARKLI yeni ada geçmeye çalışırsa, koşulsuz
 * bir UPDATE "son yazan kazanır" sessiz veri kaybı üretirdi (kaybeden
 * hiçbir zaman haberdar olmazdı). Koşullu yazım bunu `GovernanceRepository.
 * updateRfcStage`/`updateStatusIfCurrent` ile AYNI desenle kapatır.
 */
export interface ConceptRepository {
  findById(id: ConceptId, tx?: KeTransaction): Promise<Concept | null>;
  findByCanonicalName(canonicalName: string, tx?: KeTransaction): Promise<Concept | null>;
  listAliases(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly ConceptAlias[]>;
  listLifecycleEvents(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly ConceptLifecycleEvent[]>;
  /** Tek sıçrama derinliğinde çözümlenmiş redirect hedefi (Content Spec §7.5) */
  resolveRedirect(conceptId: ConceptId, tx?: KeTransaction): Promise<ConceptRedirect | null>;
  insert(concept: Concept, tx?: KeTransaction): Promise<void>;
  insertAlias(alias: ConceptAlias, tx?: KeTransaction): Promise<void>;
  appendLifecycleEvent(event: ConceptLifecycleEvent, tx?: KeTransaction): Promise<void>;
  upsertRedirect(redirect: ConceptRedirect, tx?: KeTransaction): Promise<void>;
  /**
   * Koşullu (compare-and-swap): `WHERE id=... AND canonical_name=expectedCanonicalName`.
   * Etkilenen satır sayısı 0 ise (başka bir yazar araya girmiş) `false`
   * döner — çağıran bunu bayat okuma olarak ele almalıdır (aynı desen:
   * `updateStatusIfCurrent`, `GovernanceRepository.updateRfcStage`).
   */
  updateCanonicalNameIfCurrent(
    id: ConceptId,
    expectedCanonicalName: string,
    newCanonicalName: string,
    tx?: KeTransaction,
  ): Promise<boolean>;
  /**
   * Koşullu (compare-and-swap): `WHERE id=... AND lifecycle_status=expectedStatus`.
   * Etkilenen satır sayısı 0 ise (başka bir yazar araya girmiş) `false`
   * döner — çağıran bunu bayat okuma olarak ele almalıdır (bkz.
   * `GovernanceRepository.updateRfcStage`, P2-B.1, aynı desen).
   */
  updateStatusIfCurrent(
    id: ConceptId,
    expectedStatus: KeStatus,
    newStatus: KeStatus,
    tx?: KeTransaction,
  ): Promise<boolean>;
  /**
   * P2-F (Governance Ownership Transfer, Content Spec §18.5) — koşullu
   * (compare-and-swap) sahiplik devri, `updateStatusIfCurrent` ile AYNI
   * desen. `target` HANGİ kolon(lar)ın (`unit_owner_id`/`domain_owner_id`/
   * HER İKİSİ) güncelleneceğini belirtir — bu KARAR çağıranındır
   * (`GovernanceService.transferOwnership`, `fromOwnerId`in GÜNCEL olarak
   * hangi kolona eşit olduğunu okuyarak hesaplar); bu metot yalnızca
   * VERİLEN hedefi `expectedFromOwnerId`e karşı koşullu uygular. Etkilenen
   * satır sayısı 0 ise (var olmayan entity VEYA beklenen sahip artık
   * güncel değil) `false` döner.
   */
  transferOwnershipIfCurrent(
    id: ConceptId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean>;
}
