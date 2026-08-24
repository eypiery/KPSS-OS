import { eq } from "drizzle-orm";
import { learningObjective } from "@/db/schema";
import { ConceptId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { LearningObjectiveRepository } from "../learning-objective.repository";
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
}
