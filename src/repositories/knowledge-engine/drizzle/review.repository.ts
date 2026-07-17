import { asc, eq } from "drizzle-orm";
import { reviewRecord } from "@/db/schema";
import { ReviewRecordId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { ReviewRepository } from "../review.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type ReviewRecordRow = typeof reviewRecord.$inferSelect;

function toDomain(row: ReviewRecordRow): ReviewRecord {
  return {
    id: ReviewRecordId(row.id),
    contentRef: row.contentRef,
    contentVersion: row.contentVersion,
    reviewerId: UserId(row.reviewerId),
    outcome: row.outcome,
    violatedCodes: row.violatedCodes,
    ruleVersions: row.ruleVersions,
    createdAt: row.createdAt,
  };
}

/**
 * `DrizzleReviewRepository` — `ReviewRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Sonuca karar vermez (`ReviewService`'in
 * işidir); kayıtlar asla güncellenmez/silinmez (Review §24.1) — bu sınıfta
 * `update`/`delete` metodu kasıtlı olarak YOKTUR.
 */
export class DrizzleReviewRepository implements ReviewRepository {
  async findById(id: ReviewRecordId, tx?: KeTransaction): Promise<ReviewRecord | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(reviewRecord).where(eq(reviewRecord.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async listForContent(contentRef: string, tx?: KeTransaction): Promise<readonly ReviewRecord[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(reviewRecord)
      .where(eq(reviewRecord.contentRef, contentRef))
      .orderBy(asc(reviewRecord.createdAt));
    return rows.map(toDomain);
  }

  /** Append-only (Review §24.1). */
  async append(record: ReviewRecord, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(reviewRecord).values({
      id: record.id,
      contentRef: record.contentRef,
      contentVersion: record.contentVersion,
      reviewerId: record.reviewerId,
      outcome: record.outcome,
      violatedCodes: [...record.violatedCodes],
      ruleVersions: record.ruleVersions,
      createdAt: record.createdAt,
    });
  }
}
