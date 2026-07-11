import type { ConceptId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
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
 */
export interface FactNodeRepository {
  findById(id: FactNodeId, tx?: KeTransaction): Promise<FactNode | null>;
  findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly FactNode[]>;
  findVersion(id: FactNodeId, version: SemanticVersion, tx?: KeTransaction): Promise<FactNodeVersion | null>;
  listVersions(id: FactNodeId, tx?: KeTransaction): Promise<readonly FactNodeVersion[]>;
  /** `block_fact_ref(fact_node_id)` indeksi üzerinden fan-out (Content Spec §6.4, §19.6) */
  dependentsOf(id: FactNodeId, tx?: KeTransaction): Promise<readonly FactNodeId[]>;
  insert(factNode: FactNode, tx?: KeTransaction): Promise<void>;
  insertVersion(version: FactNodeVersion, tx?: KeTransaction): Promise<void>;
}
