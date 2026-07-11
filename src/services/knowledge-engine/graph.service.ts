import type { BlockId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";

/**
 * `GraphService` — Technical Architecture §6.
 *
 * İş sorumluluğu: edge oluşturma/doğrulama orkestrasyonu; `requires`
 * üzerinden öğrenme yolu üretimi; fan-out numaralandırma; `prerequisite`
 * Projection Type'ının sorgu-anında hesaplanması (Block Types §5.15 —
 * bu görünüm ASLA materyalize edilmez).
 */
export type ProposeEdgeInput = Omit<Edge, "id">;

export interface EdgeRejected {
  readonly reason: "cycle_detected" | "unratified_edge_type" | "reserved_edge_type";
}

export interface GraphService {
  /** `M-01` acyclic requires ve `M-08` yalnızca ratifiye tip — domain katmanında denetlenir (Architecture §3.4: sınırlı geri-yol taraması) */
  proposeEdge(input: ProposeEdgeInput, actingAs: Role): Promise<{ ok: true; edge: Edge } | { ok: false; error: EdgeRejected }>;
  /** `requires` kenarlarını takip eden sıralı düğüm kimlikleri (Content Spec §6.1) */
  learningPath(fromId: string): Promise<readonly string[]>;
  /** `block_fact_ref(fact_node_id)` indeksi üzerinden fan-out (Content Spec §6.4, §19.6) */
  factFanOut(factNodeId: FactNodeId): Promise<readonly BlockId[]>;
  /** Projection — asla saklanmaz, `requires` kenarlarından sorgu anında hesaplanır (Block Types §5.15, PRJ-01/02) */
  prerequisitesOf(blockId: BlockId): Promise<readonly BlockId[]>;
}
