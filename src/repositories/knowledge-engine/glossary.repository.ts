import type { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type { GlossaryEntry } from "@/domain/knowledge-engine/shared/entities";
import type { KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { KeTransaction } from "./transaction";

/**
 * `GlossaryRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: O(1) `(surface_term, scope, subject_context) → concept_id`
 * çözümlemesi (Glossary §5.1, §10.1.2); alias/canonical listeleme.
 *
 * ASLA yapmaz: anlamsal benzerlik/arama (Glossary §9 — "Names, not
 * meanings"; bu YASAKTIR).
 */
export interface GlossaryRepository {
  resolve(
    surfaceTerm: string,
    scope: string,
    subjectContext: KeSubject,
    tx?: KeTransaction,
  ): Promise<GlossaryEntry | null>;
  listByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly GlossaryEntry[]>;
  insert(entry: GlossaryEntry, tx?: KeTransaction): Promise<void>;
  /**
   * P2-E (Concept Merge) — kaybedene bağlı TÜM `glossary_entry` satırlarını
   * kazanana taşır (Content Spec §7.5). Tekillik kısıtı
   * `(surface_term, scope, subject_context)` üzerindedir — `concept_ref`
   * BU KISITIN parçası DEĞİLDİR, dolayısıyla repoint hiçbir mükerrer/
   * tekillik ihlali ÜRETEMEZ (kısıt zaten concept'ten bağımsız olarak
   * ihlal edilemez); basit UPDATE yeterlidir, dedup gerekmez.
   */
  repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void>;
}
