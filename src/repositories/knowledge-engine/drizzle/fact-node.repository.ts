import { and, asc, eq, isNull } from "drizzle-orm";
import { blockFactRef, factNode, factNodeVersion } from "@/db/schema";
import { BlockId, ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { FactNodeRepository } from "../fact-node.repository";
import type { OwnershipTarget } from "../ownership";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type FactNodeRow = typeof factNode.$inferSelect;
type FactNodeVersionRow = typeof factNodeVersion.$inferSelect;

function toDomain(row: FactNodeRow): FactNode {
  return {
    id: FactNodeId(row.id),
    conceptId: ConceptId(row.conceptId),
    volatilityTier: row.volatilityTier,
    latestPublishedVersion: row.latestPublishedVersion,
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toVersionDomain(row: FactNodeVersionRow): FactNodeVersion {
  return {
    factNodeId: FactNodeId(row.factNodeId),
    version: row.version,
    canonicalValue: row.canonicalValue,
    createdAt: row.createdAt,
  };
}

/**
 * `DrizzleFactNodeRepository` — `FactNodeRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Yalnızca persistence; kural/yetki/AI/
 * review/governance mantığı YOKTUR (Architecture §5).
 */
export class DrizzleFactNodeRepository implements FactNodeRepository {
  async findById(id: FactNodeId, tx?: KeTransaction): Promise<FactNode | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(factNode).where(eq(factNode.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly FactNode[]> {
    const executor = resolveExecutor(tx);
    // `fact_node_concept_id_idx` (Sprint 1) tarafından desteklenir.
    const rows = await executor.select().from(factNode).where(eq(factNode.conceptId, conceptId));
    return rows.map(toDomain);
  }

  async findVersion(id: FactNodeId, version: SemanticVersion, tx?: KeTransaction): Promise<FactNodeVersion | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(factNodeVersion)
      .where(and(eq(factNodeVersion.factNodeId, id), eq(factNodeVersion.version, version)))
      .limit(1);
    return rows[0] ? toVersionDomain(rows[0]) : null;
  }

  async listVersions(id: FactNodeId, tx?: KeTransaction): Promise<readonly FactNodeVersion[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(factNodeVersion)
      .where(eq(factNodeVersion.factNodeId, id))
      .orderBy(asc(factNodeVersion.createdAt));
    return rows.map(toVersionDomain);
  }

  /**
   * P2-C — arayüz dönüş tipi düzeltildi (bkz. `../fact-node.repository.ts`
   * doc'u): `block_fact_ref`i `fact_node_id` üzerinden ters yönde sorgular
   * — BU OLGUYA referans veren BLOK'ların ID'lerini döner. Şema değişikliği
   * gerekmedi (`block_fact_ref` Sprint 1'den beri var, `block_fact_ref_
   * fact_node_id_idx` tarafından desteklenir).
   */
  async dependentsOf(id: FactNodeId, tx?: KeTransaction): Promise<readonly BlockId[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .selectDistinct({ blockId: blockFactRef.blockId })
      .from(blockFactRef)
      .where(eq(blockFactRef.factNodeId, id));
    return rows.map((r) => BlockId(r.blockId));
  }

  async insert(entity: FactNode, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(factNode).values({
      id: entity.id,
      unitOwnerId: entity.unitOwnerId,
      domainOwnerId: entity.domainOwnerId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      conceptId: entity.conceptId,
      volatilityTier: entity.volatilityTier,
      latestPublishedVersion: entity.latestPublishedVersion,
    });
  }

  /** Immutable — `fact_node_version` satırları asla güncellenmez/silinmez (Content Spec §9.3, §19.2); yalnızca INSERT. */
  async insertVersion(version: FactNodeVersion, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(factNodeVersion).values({
      factNodeId: version.factNodeId,
      version: version.version,
      canonicalValue: version.canonicalValue,
      createdAt: version.createdAt,
    });
  }

  /** P2-E (Concept Merge) — bkz. arayüz doc'u. */
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.update(factNode).set({ conceptId: winningConceptId }).where(eq(factNode.conceptId, losingConceptId));
  }

  /** P2-F — koşullu sahiplik devri (bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async transferOwnershipIfCurrent(
    id: FactNodeId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const condition =
      target === "unit"
        ? and(eq(factNode.id, id), eq(factNode.unitOwnerId, expectedFromOwnerId))
        : target === "domain"
          ? and(eq(factNode.id, id), eq(factNode.domainOwnerId, expectedFromOwnerId))
          : and(
              eq(factNode.id, id),
              eq(factNode.unitOwnerId, expectedFromOwnerId),
              eq(factNode.domainOwnerId, expectedFromOwnerId),
            );
    const setClause =
      target === "unit"
        ? { unitOwnerId: toOwnerId, updatedAt: new Date() }
        : target === "domain"
          ? { domainOwnerId: toOwnerId, updatedAt: new Date() }
          : { unitOwnerId: toOwnerId, domainOwnerId: toOwnerId, updatedAt: new Date() };
    const updated = await executor.update(factNode).set(setClause).where(condition).returning({ id: factNode.id });
    return updated.length > 0;
  }

  /** P2-P — bkz. arayüz doc'u. `expectedCurrentPublishedVersion===null` için `IS NULL` (asla `= NULL` DEĞİL). */
  async promoteExactVersionIfCurrent(
    id: FactNodeId,
    candidateVersion: SemanticVersion,
    expectedCurrentPublishedVersion: SemanticVersion | null,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const pointerCondition =
      expectedCurrentPublishedVersion === null
        ? isNull(factNode.latestPublishedVersion)
        : eq(factNode.latestPublishedVersion, expectedCurrentPublishedVersion);
    const updated = await executor
      .update(factNode)
      .set({ latestPublishedVersion: candidateVersion, updatedAt: new Date() })
      .where(and(eq(factNode.id, id), pointerCondition))
      .returning({ id: factNode.id });
    return updated.length > 0;
  }
}
