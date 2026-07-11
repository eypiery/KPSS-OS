import type { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Concept,
  ConceptAlias,
  ConceptLifecycleEvent,
  ConceptRedirect,
} from "@/domain/knowledge-engine/shared/entities";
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
}
