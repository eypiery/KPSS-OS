import { and, eq, inArray } from "drizzle-orm";
import { edge } from "@/db/schema";
import { ConceptId, EdgeId } from "@/domain/knowledge-engine/shared/ids";
import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { EdgeRepository } from "../edge.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type EdgeRow = typeof edge.$inferSelect;

function toDomain(row: EdgeRow): Edge {
  return {
    id: EdgeId(row.id),
    fromId: row.fromId,
    toId: row.toId,
    edgeType: row.edgeType,
    taxonomyTier: row.taxonomyTier,
  };
}

/**
 * `DrizzleEdgeRepository` — `EdgeRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Döngüsüzlük (`M-01`) denetlemez —
 * domain katmanının sorumluluğudur (Architecture §3.4).
 */
export class DrizzleEdgeRepository implements EdgeRepository {
  async findById(id: string, tx?: KeTransaction): Promise<Edge | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(edge).where(eq(edge.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  /** `edge_from_id_edge_type_idx` (Sprint 1) tarafından desteklenir. */
  async outgoing(fromId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]> {
    const executor = resolveExecutor(tx);
    const condition = edgeType !== undefined ? and(eq(edge.fromId, fromId), eq(edge.edgeType, edgeType)) : eq(edge.fromId, fromId);
    const rows = await executor.select().from(edge).where(condition);
    return rows.map(toDomain);
  }

  /** `edge_to_id_edge_type_idx` (Sprint 1) tarafından desteklenir. */
  async incoming(toId: string, edgeType?: string, tx?: KeTransaction): Promise<readonly Edge[]> {
    const executor = resolveExecutor(tx);
    const condition = edgeType !== undefined ? and(eq(edge.toId, toId), eq(edge.edgeType, edgeType)) : eq(edge.toId, toId);
    const rows = await executor.select().from(edge).where(condition);
    return rows.map(toDomain);
  }

  async insert(entity: Edge, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(edge).values({
      id: entity.id,
      fromId: entity.fromId,
      toId: entity.toId,
      edgeType: entity.edgeType,
      taxonomyTier: entity.taxonomyTier,
    });
  }

  /** P2-E.2 (Concept Merge) — bkz. arayüz doc'u (dedup gerekçesi orada). */
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);

    // Outgoing yön (from_id = losing): winner'ın ZATEN sahip olduğu (to_id, edge_type)
    // çiftleriyle çakışan kaybeden satırları silinir (dedup), kalanlar taşınır.
    const winnerOutgoing = await executor.select({ toId: edge.toId, edgeType: edge.edgeType }).from(edge).where(eq(edge.fromId, winningConceptId));
    const winnerOutgoingKeys = new Set(winnerOutgoing.map((r) => `${r.toId}::${r.edgeType}`));
    const loserOutgoing = await executor.select({ id: edge.id, toId: edge.toId, edgeType: edge.edgeType }).from(edge).where(eq(edge.fromId, losingConceptId));
    const collidingOutgoingIds = loserOutgoing.filter((r) => winnerOutgoingKeys.has(`${r.toId}::${r.edgeType}`)).map((r) => r.id);
    if (collidingOutgoingIds.length > 0) {
      await executor.delete(edge).where(inArray(edge.id, collidingOutgoingIds));
    }
    await executor.update(edge).set({ fromId: winningConceptId }).where(eq(edge.fromId, losingConceptId));

    // Incoming yön (to_id = losing): AYNI dedup deseni, winner'ın (from_id, edge_type) çiftlerine karşı.
    const winnerIncoming = await executor.select({ fromId: edge.fromId, edgeType: edge.edgeType }).from(edge).where(eq(edge.toId, winningConceptId));
    const winnerIncomingKeys = new Set(winnerIncoming.map((r) => `${r.fromId}::${r.edgeType}`));
    const loserIncoming = await executor.select({ id: edge.id, fromId: edge.fromId, edgeType: edge.edgeType }).from(edge).where(eq(edge.toId, losingConceptId));
    const collidingIncomingIds = loserIncoming.filter((r) => winnerIncomingKeys.has(`${r.fromId}::${r.edgeType}`)).map((r) => r.id);
    if (collidingIncomingIds.length > 0) {
      await executor.delete(edge).where(inArray(edge.id, collidingIncomingIds));
    }
    await executor.update(edge).set({ toId: winningConceptId }).where(eq(edge.toId, losingConceptId));
  }
}
