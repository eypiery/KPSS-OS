import { randomUUID } from "node:crypto";
import { BlockId, EdgeId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { wouldCreateRequiresCycle } from "@/domain/knowledge-engine/edges";
import type { EdgeRejected, GraphService, ProposeEdgeInput } from "../graph.service";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { PG_CHECK_VIOLATION, pgErrorCode } from "./errors";

/**
 * `DrizzleGraphService` — `GraphService`in (Sprint 0, frozen) gerçeklemesi.
 */
export class DrizzleGraphService implements GraphService {
  constructor(
    private readonly edgeRepo: EdgeRepository,
    private readonly logger: Logger,
  ) {}

  /**
   * `M-01` (döngüsüzlük) domain katmanında (`wouldCreateRequiresCycle`)
   * denetlenir. `M-08` (yalnızca ratifiye tip) Sprint 1'in DB CHECK
   * kısıtıyla (`edge_type_ratified_check`) zaten uygulanır — burada
   * yalnızca o kısıt ihlalini `EdgeRejected`e EŞLER (tekrar denetlemez,
   * "Zero New Rules"). DB, "rezerve" ile "ratifiye edilmemiş"i ayrı
   * sinyallemediğinden ikisi de `unratified_edge_type`e eşlenir (bkz.
   * teslim raporu §7 — kasıtlı, belgelenmiş basitleştirme).
   */
  async proposeEdge(
    input: ProposeEdgeInput,
    actingAs: Role,
  ): Promise<{ ok: true; edge: Edge } | { ok: false; error: EdgeRejected }> {
    if (input.edgeType === "requires") {
      const wouldCycle = await wouldCreateRequiresCycle(input.fromId, input.toId, async (nodeId) => {
        const edges = await this.edgeRepo.outgoing(nodeId, "requires");
        return edges.map((e) => ({ toId: e.toId }));
      });
      if (wouldCycle) {
        this.logger.warn("edge oluşturma reddedildi: döngü tespit edildi (M-01)", {
          fromId: input.fromId,
          toId: input.toId,
          actingAs,
        });
        return { ok: false, error: { reason: "cycle_detected" } };
      }
    }

    const entity: Edge = { ...input, id: EdgeId(randomUUID()) };
    try {
      await this.edgeRepo.insert(entity);
    } catch (error) {
      if (pgErrorCode(error) === PG_CHECK_VIOLATION) {
        this.logger.warn("edge oluşturma reddedildi: ratifiye olmayan tip (M-08)", {
          edgeType: input.edgeType,
          actingAs,
        });
        return { ok: false, error: { reason: "unratified_edge_type" } };
      }
      throw error;
    }

    this.logger.info("edge oluşturuldu", { edgeId: entity.id, edgeType: entity.edgeType, actingAs });
    return { ok: true, edge: entity };
  }

  /**
   * `requires` kenarlarını izleyen post-order DFS: önce önkoşullar,
   * en sonda `fromId`in kendisi (Content Spec §6.1). Graf M-01 ile
   * döngüsüz garanti edildiğinden `visited` yalnızca savunma amaçlıdır.
   */
  async learningPath(fromId: string): Promise<readonly string[]> {
    const visited = new Set<string>();
    const order: string[] = [];

    const visit = async (nodeId: string): Promise<void> => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);
      const prerequisites = await this.edgeRepo.outgoing(nodeId, "requires");
      for (const edge of prerequisites) {
        await visit(edge.toId);
      }
      order.push(nodeId);
    };

    await visit(fromId);
    return order;
  }

  /**
   * IMPLEMENTATION BLOCKED (kök neden Sprint 2'de raporlanmıştır —
   * `FactNodeRepository.dependentsOf` ile aynı köken): `block_fact_ref`i
   * `fact_node_id` üzerinden tersine (hangi BLOKLAR bu olguya referans
   * veriyor) sorgulayan hiçbir frozen repository metodu yok —
   * `BlockRepository.listFactRefs` yalnızca `block_id` yönünde çalışır.
   * Uydurma veri üretmek yerine açık hata fırlatır (bkz. teslim raporu §7).
   */
  async factFanOut(factNodeId: FactNodeId): Promise<readonly BlockId[]> {
    throw new Error(
      `GraphService.factFanOut(${factNodeId}): IMPLEMENTATION BLOCKED — hiçbir frozen repository ` +
        "metodu block_fact_ref'i fact_node_id yönünde sorgulamıyor (bkz. Sprint 2 ve Sprint 3 teslim raporları §7).",
    );
  }

  /** Projection — asla saklanmaz, sorgu anında `requires` kenarlarından hesaplanır (Block Types §5.15). */
  async prerequisitesOf(blockId: BlockId): Promise<readonly BlockId[]> {
    const edges = await this.edgeRepo.outgoing(blockId, "requires");
    return edges.map((e) => BlockId(e.toId));
  }
}
