import { and, eq } from "drizzle-orm";
import { learningObjective } from "@/db/schema";
import { ConceptId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { LearningObjectiveRepository } from "../learning-objective.repository";
import type { OwnershipTarget } from "../ownership";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type LearningObjectiveRow = typeof learningObjective.$inferSelect;

function toDomain(row: LearningObjectiveRow): LearningObjective {
  return {
    id: LearningObjectiveId(row.id),
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    actionVerb: row.actionVerb,
    conceptId: ConceptId(row.conceptId),
    condition: row.condition,
    criterion: row.criterion,
  };
}

/**
 * `DrizzleLearningObjectiveRepository` — `LearningObjectiveRepository`in
 * (P2-E, minimal) Drizzle/PostgreSQL gerçeklemesi. Yalnızca persistence.
 */
export class DrizzleLearningObjectiveRepository implements LearningObjectiveRepository {
  async findById(id: LearningObjectiveId, tx?: KeTransaction): Promise<LearningObjective | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(learningObjective).where(eq(learningObjective.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly LearningObjective[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(learningObjective).where(eq(learningObjective.conceptId, conceptId));
    return rows.map(toDomain);
  }

  /** P2-E (Concept Merge) — bkz. arayüz doc'u. */
  async repointConcept(losingConceptId: ConceptId, winningConceptId: ConceptId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .update(learningObjective)
      .set({ conceptId: winningConceptId })
      .where(eq(learningObjective.conceptId, losingConceptId));
  }

  /** P2-F — koşullu sahiplik devri (bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async transferOwnershipIfCurrent(
    id: LearningObjectiveId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const condition =
      target === "unit"
        ? and(eq(learningObjective.id, id), eq(learningObjective.unitOwnerId, expectedFromOwnerId))
        : target === "domain"
          ? and(eq(learningObjective.id, id), eq(learningObjective.domainOwnerId, expectedFromOwnerId))
          : and(
              eq(learningObjective.id, id),
              eq(learningObjective.unitOwnerId, expectedFromOwnerId),
              eq(learningObjective.domainOwnerId, expectedFromOwnerId),
            );
    const setClause =
      target === "unit"
        ? { unitOwnerId: toOwnerId, updatedAt: new Date() }
        : target === "domain"
          ? { domainOwnerId: toOwnerId, updatedAt: new Date() }
          : { unitOwnerId: toOwnerId, domainOwnerId: toOwnerId, updatedAt: new Date() };
    const updated = await executor
      .update(learningObjective)
      .set(setClause)
      .where(condition)
      .returning({ id: learningObjective.id });
    return updated.length > 0;
  }
}
