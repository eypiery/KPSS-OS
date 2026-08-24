import { and, asc, eq } from "drizzle-orm";
import { page, pageBlock, pageLearningObjective } from "@/db/schema";
import { BlockId, LearningObjectiveId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Page, PageBlock, PageLearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { PageRepository } from "../page.repository";
import type { OwnershipTarget } from "../ownership";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type PageRow = typeof page.$inferSelect;
type PageBlockRow = typeof pageBlock.$inferSelect;
type PageLearningObjectiveRow = typeof pageLearningObjective.$inferSelect;

function toDomain(row: PageRow): Page {
  return {
    id: PageId(row.id),
    status: row.status,
    scope: row.scope,
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toBlockDomain(row: PageBlockRow): PageBlock {
  return {
    pageId: PageId(row.pageId),
    blockId: BlockId(row.blockId),
    blockVersion: row.blockVersion,
    position: row.position,
    resolutionMode: row.resolutionMode,
  };
}

function toLearningObjectiveLinkDomain(row: PageLearningObjectiveRow): PageLearningObjective {
  return { pageId: PageId(row.pageId), learningObjectiveId: LearningObjectiveId(row.learningObjectiveId) };
}

/**
 * `DrizzlePageRepository` — `PageRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Pedagojik kompozisyon kararı vermez
 * (`PageService`'in işidir, Content Spec §10).
 */
export class DrizzlePageRepository implements PageRepository {
  async findById(id: PageId, tx?: KeTransaction): Promise<Page | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(page).where(eq(page.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  /** P2-C — koşullu durum güncellemesi (bkz. arayüz doc'u, `GovernanceRepository.updateRfcStage` ile aynı desen). */
  async updateStatusIfCurrent(
    id: PageId,
    expectedStatus: KeStatus,
    newStatus: KeStatus,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(page)
      .set({ status: newStatus, updatedAt: new Date() })
      .where(and(eq(page.id, id), eq(page.status, expectedStatus)))
      .returning({ id: page.id });
    return updated.length > 0;
  }

  /** PK `(page_id, position)` üzerinden, kompozisyon sırasına göre sıralı (Content Spec §10.1). */
  async listBlocks(id: PageId, tx?: KeTransaction): Promise<readonly PageBlock[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(pageBlock)
      .where(eq(pageBlock.pageId, id))
      .orderBy(asc(pageBlock.position));
    return rows.map(toBlockDomain);
  }

  async listLearningObjectives(id: PageId, tx?: KeTransaction): Promise<readonly PageLearningObjective[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(pageLearningObjective)
      .where(eq(pageLearningObjective.pageId, id));
    return rows.map(toLearningObjectiveLinkDomain);
  }

  async insert(entity: Page, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(page).values({
      id: entity.id,
      unitOwnerId: entity.unitOwnerId,
      domainOwnerId: entity.domainOwnerId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      status: entity.status,
      scope: entity.scope,
    });
  }

  async appendBlock(pageBlockEntry: PageBlock, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(pageBlock).values({
      pageId: pageBlockEntry.pageId,
      blockId: pageBlockEntry.blockId,
      blockVersion: pageBlockEntry.blockVersion,
      position: pageBlockEntry.position,
      resolutionMode: pageBlockEntry.resolutionMode,
    });
  }

  async linkLearningObjective(link: PageLearningObjective, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .insert(pageLearningObjective)
      .values({ pageId: link.pageId, learningObjectiveId: link.learningObjectiveId });
  }

  /** P2-F — koşullu sahiplik devri (bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async transferOwnershipIfCurrent(
    id: PageId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const condition =
      target === "unit"
        ? and(eq(page.id, id), eq(page.unitOwnerId, expectedFromOwnerId))
        : target === "domain"
          ? and(eq(page.id, id), eq(page.domainOwnerId, expectedFromOwnerId))
          : and(eq(page.id, id), eq(page.unitOwnerId, expectedFromOwnerId), eq(page.domainOwnerId, expectedFromOwnerId));
    const setClause =
      target === "unit"
        ? { unitOwnerId: toOwnerId, updatedAt: new Date() }
        : target === "domain"
          ? { domainOwnerId: toOwnerId, updatedAt: new Date() }
          : { unitOwnerId: toOwnerId, domainOwnerId: toOwnerId, updatedAt: new Date() };
    const updated = await executor.update(page).set(setClause).where(condition).returning({ id: page.id });
    return updated.length > 0;
  }
}
