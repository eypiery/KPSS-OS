import { randomUUID } from "node:crypto";
import { BlockId, EdgeId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { wouldCreateRequiresCycle } from "@/domain/knowledge-engine/edges";
import type { EdgeRejected, GraphService, ProposeEdgeInput } from "../graph.service";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { withKeSavepoint } from "@/repositories/knowledge-engine/drizzle/executor";
import { PG_CHECK_VIOLATION, pgErrorCode } from "./errors";
import { runKeAuthoringOp } from "@/application/ke-authoring-facts";

/**
 * `DrizzleGraphService` — `GraphService`in (Sprint 0, frozen) gerçeklemesi.
 */
export class DrizzleGraphService implements GraphService {
  constructor(
    private readonly edgeRepo: EdgeRepository,
    private readonly factNodeRepo: FactNodeRepository,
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
    // W5-D1: `edge.propose` — the M-01 cycle read, the insert and the fact in one transaction. A rejected edge (cycle,
    // unratified type rolled back to its savepoint) wrote nothing and emits no fact.
    return runKeAuthoringOp({ op: "edge.propose", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      const result = await this.proposeEdgeInOp(input, actingAs);
      if (result.ok) fact.touch("edge", { id: result.edge.id });
      return result;
    });
  }

  private async proposeEdgeInOp(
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
      // W5-D1a (T3): CHECK ihlali aşağıda YUTULUP `EdgeRejected`e eşlenir.
      // Ambient bir KE transaction altında (runKeOp) başarısız INSERT bütün
      // transaction'ı iptal ederdi (25P02); savepoint ihlali yalnızca bu
      // INSERT'e sınırlar. Ambient yoksa doğrudan çalışır (davranış aynı).
      await withKeSavepoint(() => this.edgeRepo.insert(entity));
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
   * P2-C — `FactNodeRepository.dependentsOf`in düzeltilmiş dönüş tipi
   * (`BlockId[]`, bkz. `fact-node.repository.ts` doc'u) üzerinden gerçek
   * fan-out. `BlockRepository.listFactRefs` hâlâ yalnızca `block_id`
   * yönünde çalışır — bu metod ONU değiştirmez, `fact_node_id` yönündeki
   * ters sorguyu `FactNodeRepository`nin kendi (artık doğru tipli) metodundan alır.
   */
  async factFanOut(factNodeId: FactNodeId): Promise<readonly BlockId[]> {
    return this.factNodeRepo.dependentsOf(factNodeId);
  }

  /** Projection — asla saklanmaz, sorgu anında `requires` kenarlarından hesaplanır (Block Types §5.15). */
  async prerequisitesOf(blockId: BlockId): Promise<readonly BlockId[]> {
    const edges = await this.edgeRepo.outgoing(blockId, "requires");
    return edges.map((e) => BlockId(e.toId));
  }
}
