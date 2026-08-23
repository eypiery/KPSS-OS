import type { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Concept,
  ConceptAlias,
  ConceptLifecycleEvent,
  ConceptRedirect,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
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
 * P2-C — `updateCanonicalName`/`updateStatusIfCurrent` bu sözleşmenin
 * TAMAMLANMASIDIR (Sprint 3'ten kalan gerçek boşluk — repository
 * `canonical_name`/`lifecycle_status`ı güncelleyemiyordu, bkz. `common.ts`
 * Full Red Team Finding 11), yeni bir sorumluluk İCAT EDİLMEDİ.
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
  /** `canonical_name`i günceller, eski ad çağıran tarafından ayrıca `insertAlias` ile korunur (rename, Content Spec §7.5). */
  updateCanonicalName(id: ConceptId, newCanonicalName: string, tx?: KeTransaction): Promise<void>;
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
}
