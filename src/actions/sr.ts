"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { submitReviewCore, type SubmitReviewSummary } from "@/application/sr";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

const submitReviewSchema = z.object({
  srItemId: z.string().uuid("Geçersiz tekrar maddesi kimliği."),
  result: z.enum(["unuttum", "kismen", "hatirladim"], { error: "Geçersiz sonuç." }),
});

export type { SubmitReviewSummary };

/**
 * Bölüm 6.7/20 — Tekrar akışında tek sonucu yazar: geçişler yerelde
 * biriktirilip her karttan sonra tekil action ile yazılır (ritim ağa
 * kurban edilmez).
 *
 * P1-A: iş mantığı `@/application/sr`'a taşındı — bu dosya artık yalnızca
 * adapter'dır.
 */
export async function submitReview(
  input: z.infer<typeof submitReviewSchema>,
): Promise<ActionResult<SubmitReviewSummary>> {
  const parsed = submitReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const user = await getAuthenticatedUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    const summary = await withRlsDb(user.id, (tx) =>
      submitReviewCore(tx, user.id, parsed.data),
    );

    revalidatePath("/tekrarlar");
    revalidatePath("/gunluk");
    return { ok: true, data: summary };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Tekrar kaydedilemedi.", "submitReview") };
  }
}
