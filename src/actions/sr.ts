"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { srItems, srReviews } from "@/db/schema";
import { transitionSrItem, type ReviewResult, type SrStep } from "@/domain/sr";
import type { ActionResult } from "./study-sessions";

const submitReviewSchema = z.object({
  srItemId: z.string().uuid(),
  result: z.enum(["unuttum", "kismen", "hatirladim"]),
});

export type SubmitReviewSummary = {
  stepAfter: SrStep;
  statusAfter: "aktif" | "kalici";
};

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı (bkz. study-sessions.ts /
 * program.ts'teki aynı desen); entegrasyon testleri bunu doğrudan
 * `withRlsDb` ile çağırır.
 */
export async function submitReviewCore(
  tx: RlsTx,
  userId: string,
  data: { srItemId: string; result: ReviewResult },
): Promise<SubmitReviewSummary> {
  const [item] = await tx
    .select({ currentStep: srItems.currentStep, lapseCount: srItems.lapseCount })
    .from(srItems)
    .where(
      and(eq(srItems.id, data.srItemId), eq(srItems.userId, userId), eq(srItems.status, "aktif")),
    );
  if (!item) throw new Error("Aktif tekrar maddesi bulunamadı.");

  const [{ today }] = await tx.execute<{ today: string }>(sql`select app_today()::text as today`);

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

/**
 * Bölüm 6.7/20 — Tekrar akışında tek sonucu yazar: geçişler yerelde
 * biriktirilip her karttan sonra tekil action ile yazılır (ritim ağa
 * kurban edilmez).
 */
export async function submitReview(
  input: z.infer<typeof submitReviewSchema>,
): Promise<ActionResult<SubmitReviewSummary>> {
  const parsed = submitReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    const summary = await withRlsDb(user.id, (tx) =>
      submitReviewCore(tx, user.id, parsed.data),
    );

    revalidatePath("/tekrarlar");
    revalidatePath("/gunluk");
    return { ok: true, data: summary };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Tekrar kaydedilemedi." };
  }
}
