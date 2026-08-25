import { and, eq, inArray, sql } from "drizzle-orm";
import { block, blockConcept, blockFactRef, blockLearningObjective, blockVersion } from "@/db/schema";
import { BlockId, ConceptId, FactNodeId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Block,
  BlockConcept,
  BlockFactRef,
  BlockLearningObjective,
  BlockVersion,
  SemanticVersion,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus, KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { BlockRepository } from "../block.repository";
import type { OwnershipTarget } from "../ownership";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type BlockRow = typeof block.$inferSelect;
type BlockVersionRow = typeof blockVersion.$inferSelect;
type BlockLearningObjectiveRow = typeof blockLearningObjective.$inferSelect;
type BlockConceptRow = typeof blockConcept.$inferSelect;
type BlockFactRefRow = typeof blockFactRef.$inferSelect;

function toDomain(row: BlockRow): Block {
  return {
    id: BlockId(row.id),
    type: row.type,
    plane: row.plane,
    subject: row.subject,
    status: row.status,
    scope: row.scope,
    latestPublishedVersion: row.latestPublishedVersion,
    supportsRef: row.supportsRef ? BlockId(row.supportsRef) : null,
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toVersionDomain(row: BlockVersionRow): BlockVersion {
  return {
    blockId: BlockId(row.blockId),
    version: row.version,
    body: row.body,
    createdAt: row.createdAt,
    createdBy: row.createdBy ? UserId(row.createdBy) : null,
  };
}

function toLearningObjectiveLinkDomain(row: BlockLearningObjectiveRow): BlockLearningObjective {
  return { blockId: BlockId(row.blockId), learningObjectiveId: LearningObjectiveId(row.learningObjectiveId) };
}

function toConceptLinkDomain(row: BlockConceptRow): BlockConcept {
  return { blockId: BlockId(row.blockId), conceptId: ConceptId(row.conceptId) };
}

function toFactRefLinkDomain(row: BlockFactRefRow): BlockFactRef {
  return { blockId: BlockId(row.blockId), factNodeId: FactNodeId(row.factNodeId), resolutionMode: row.resolutionMode };
}

/**
 * `DrizzleBlockRepository` — `BlockRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Bloğu doğrulamaz (Validation Engine'in
 * işidir, §8); yalnızca persistence.
 */
export class DrizzleBlockRepository implements BlockRepository {
  async findById(id: BlockId, tx?: KeTransaction): Promise<Block | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(block).where(eq(block.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  /** P2-C — koşullu durum güncellemesi (bkz. arayüz doc'u, `GovernanceRepository.updateRfcStage` ile aynı desen). */
  async updateStatusIfCurrent(
    id: BlockId,
    expectedStatus: KeStatus,
    newStatus: KeStatus,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(block)
      .set({ status: newStatus, updatedAt: new Date() })
      .where(and(eq(block.id, id), eq(block.status, expectedStatus)))
      .returning({ id: block.id });
    return updated.length > 0;
  }

  /**
   * P2-J.1 — bkz. arayüz doc'u. Alt sorgu `block.id`ye İLİŞKİSEL olarak
   * bağlanır ve AYNI UPDATE ifadesinin İÇİNDE çalışır — ayrı bir SELECT
   * YOKTUR, bu yüzden "hangi sürüm en son" seçimi ile CAS yazımı arasında
   * bir TOCTOU penceresi açılmaz (tek ifade = Postgres'te bölünemez).
   */
  async publishLatestVersionIfCurrent(id: BlockId, expectedStatus: KeStatus, tx?: KeTransaction): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(block)
      .set({
        status: "published",
        latestPublishedVersion: sql`(
          select ${blockVersion.version}
          from ${blockVersion}
          where ${blockVersion.blockId} = ${block.id}
          order by ${blockVersion.createdAt} desc
          limit 1
        )`,
        updatedAt: new Date(),
      })
      .where(and(eq(block.id, id), eq(block.status, expectedStatus)))
      .returning({ id: block.id });
    return updated.length > 0;
  }

  /**
   * P2-O — bkz. arayüz doc'u. `status='published'` VE pointer'ın TAM
   * `expectedCurrentPublishedVersion`e eşit olması AYNI CAS koşulunda
   * birlikte denetlenir — tek atomik UPDATE, `deprecated`e geçişle veya
   * eşzamanlı bir başka tanıtımla YARIŞMAYI güvenli kılar.
   */
  async promoteExactVersionIfCurrent(
    id: BlockId,
    candidateVersion: SemanticVersion,
    expectedCurrentPublishedVersion: SemanticVersion,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(block)
      .set({ latestPublishedVersion: candidateVersion, updatedAt: new Date() })
      .where(
        and(
          eq(block.id, id),
          eq(block.status, "published"),
          eq(block.latestPublishedVersion, expectedCurrentPublishedVersion),
        ),
      )
      .returning({ id: block.id });
    return updated.length > 0;
  }

  /** `block_type_idx` + `block_status_idx` (Sprint 1) tarafından desteklenir. */
  async findByTypeAndStatus(type: string, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(block)
      .where(and(eq(block.type, type), eq(block.status, status)));
    return rows.map(toDomain);
  }

  /** Bileşik `block_subject_status_idx(subject, status)` (Sprint 1) tarafından desteklenir. */
  async findBySubjectAndStatus(subject: KeSubject, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(block)
      .where(and(eq(block.subject, subject), eq(block.status, status)));
    return rows.map(toDomain);
  }

  async findVersion(id: BlockId, version: SemanticVersion, tx?: KeTransaction): Promise<BlockVersion | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(blockVersion)
      .where(and(eq(blockVersion.blockId, id), eq(blockVersion.version, version)))
      .limit(1);
    return rows[0] ? toVersionDomain(rows[0]) : null;
  }

  async listLearningObjectives(id: BlockId, tx?: KeTransaction): Promise<readonly BlockLearningObjective[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(blockLearningObjective)
      .where(eq(blockLearningObjective.blockId, id));
    return rows.map(toLearningObjectiveLinkDomain);
  }

  async listConcepts(id: BlockId, tx?: KeTransaction): Promise<readonly BlockConcept[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(blockConcept).where(eq(blockConcept.blockId, id));
    return rows.map(toConceptLinkDomain);
  }

  /** `block_fact_ref_fact_node_id_idx` yalnızca fan-out yönünde (fact_node_id) yardımcı olur; burada `block_id` ile sorgulanır (PK'nin ilk kolonu). */
  async listFactRefs(id: BlockId, tx?: KeTransaction): Promise<readonly BlockFactRef[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(blockFactRef).where(eq(blockFactRef.blockId, id));
    return rows.map(toFactRefLinkDomain);
  }

  async insert(entity: Block, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(block).values({
      id: entity.id,
      unitOwnerId: entity.unitOwnerId,
      domainOwnerId: entity.domainOwnerId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      type: entity.type,
      plane: entity.plane,
      subject: entity.subject,
      status: entity.status,
      scope: entity.scope,
      latestPublishedVersion: entity.latestPublishedVersion,
      supportsRef: entity.supportsRef,
    });
  }

  /**
   * Immutable — `block_version` satırları asla güncellenmez/silinmez
   * (Content Spec §9.3, §19.2); yalnızca INSERT. `created_by` write-once
   * sürümle birlikte yazılır (P2-D) — ayrı bir `updateAuthor` metodu
   * KASITLI OLARAK yok, sürüm immutable olduğundan yazarı da öyledir.
   */
  async insertVersion(version: BlockVersion, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(blockVersion).values({
      blockId: version.blockId,
      version: version.version,
      body: version.body,
      createdAt: version.createdAt,
      createdBy: version.createdBy,
    });
  }

  async linkLearningObjective(link: BlockLearningObjective, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .insert(blockLearningObjective)
      .values({ blockId: link.blockId, learningObjectiveId: link.learningObjectiveId });
  }

  async linkConcept(link: BlockConcept, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(blockConcept).values({ blockId: link.blockId, conceptId: link.conceptId });
  }

  async linkFactRef(link: BlockFactRef, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .insert(blockFactRef)
      .values({ blockId: link.blockId, factNodeId: link.factNodeId, resolutionMode: link.resolutionMode });
  }

  /** P2-E (Concept Merge) — bkz. arayüz doc'u (dedup gerekçesi orada). */
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    const winnerRows = await executor
      .select({ blockId: blockConcept.blockId })
      .from(blockConcept)
      .where(eq(blockConcept.conceptId, winningConceptId));
    const winnerBlockIds = winnerRows.map((r) => r.blockId);
    if (winnerBlockIds.length > 0) {
      await executor
        .delete(blockConcept)
        .where(and(eq(blockConcept.conceptId, losingConceptId), inArray(blockConcept.blockId, winnerBlockIds)));
    }
    await executor.update(blockConcept).set({ conceptId: winningConceptId }).where(eq(blockConcept.conceptId, losingConceptId));
  }

  /** P2-F — koşullu sahiplik devri (bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async transferOwnershipIfCurrent(
    id: BlockId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const condition =
      target === "unit"
        ? and(eq(block.id, id), eq(block.unitOwnerId, expectedFromOwnerId))
        : target === "domain"
          ? and(eq(block.id, id), eq(block.domainOwnerId, expectedFromOwnerId))
          : and(eq(block.id, id), eq(block.unitOwnerId, expectedFromOwnerId), eq(block.domainOwnerId, expectedFromOwnerId));
    const setClause =
      target === "unit"
        ? { unitOwnerId: toOwnerId, updatedAt: new Date() }
        : target === "domain"
          ? { domainOwnerId: toOwnerId, updatedAt: new Date() }
          : { unitOwnerId: toOwnerId, domainOwnerId: toOwnerId, updatedAt: new Date() };
    const updated = await executor.update(block).set(setClause).where(condition).returning({ id: block.id });
    return updated.length > 0;
  }
}
