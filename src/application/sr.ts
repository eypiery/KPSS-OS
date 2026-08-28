import { and, eq, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { srItems, srReviews } from "@/db/schema/legacy";
import { transitionSrItem, type ReviewResult, type SrStep } from "@/domain/sr";

export type SubmitReviewSummary = {
  stepAfter: SrStep;
  statusAfter: "aktif" | "kalici";
};

/**
 * Bölüm 6.7/20 — Tekrar akışında tek sonucu yazan use-case.
 *
 * P1-A: `actions/sr.ts`'teki `"use server"` adaptöründen taşındı —
 * davranış değişmedi.
 */
export async function submitReviewCore(
  tx: RlsTx,
  userId: string,
  data: { srItemId: string; result: ReviewResult },
): Promise<SubmitReviewSummary> {
  // P4-PERF-A: `app_today()` hiçbir kullanıcı verisine bağlı değil, `item`
  // sorgusundan bağımsız — sıralı yerine paralel çalıştırılır.
  const [[item], [{ today }]] = await Promise.all([
    tx
      .select({ currentStep: srItems.currentStep, lapseCount: srItems.lapseCount })
      .from(srItems)
      .where(
        and(eq(srItems.id, data.srItemId), eq(srItems.userId, userId), eq(srItems.status, "aktif")),
      ),
    tx.execute<{ today: string }>(sql`select app_today()::text as today`),
  ]);
  if (!item) throw new Error("Aktif tekrar maddesi bulunamadı.");

  const transition = transitionSrItem({
    currentStep: item.currentStep as SrStep,
    today,
    result: data.result,
  });

  await tx.insert(srReviews).values({
    userId,
    srItemId: data.srItemId,
    result: data.result,
    stepBefore: item.currentStep,
    stepAfter: transition.stepAfter,
  });

  await tx
    .update(srItems)
    .set({
      currentStep: transition.stepAfter,
      nextReviewDate: transition.nextReviewDate,
      status: transition.statusAfter,
      lapseCount: item.lapseCount + transition.lapseCountDelta,
    })
    .where(eq(srItems.id, data.srItemId));

  return { stepAfter: transition.stepAfter, statusAfter: transition.statusAfter };
}
