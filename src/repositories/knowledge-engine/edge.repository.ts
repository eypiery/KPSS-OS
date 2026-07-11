import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `EdgeRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: edge ekle/oku; öğrenme yolu ve fan-out için adjacency
 * sorguları (`edge(from_id, edge_type)`, `edge(to_id, edge_type)` —
 * Architecture §13.2).
 *
 * ASLA yapmaz: döngüsüzlük denetimi (`M-01`) — bu domain katmanının
 * sorumluluğudur (Architecture §3.4: sınırlı geri-yol taraması).
 */
export interface EdgeRepository {
  findById(id: string, tx?: KeTransaction): Promise<Edge | null>;
  outgoing(fromId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]>;
  incoming(toId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]>;
  insert(edge: Edge, tx?: KeTransaction): Promise<void>;
}
