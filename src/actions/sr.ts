"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

const submitReviewSchema = z.object({
  srItemId: z.string().uuid("Geçersiz tekrar maddesi kimliği."),
  result: z.enum(["unuttum", "kismen", "hatirladim"], { error: "Geçersiz sonuç." }),
});

export interface SubmitReviewSummary {
  srItemId: string;
  stepBefore: number;
  stepAfter: number;
  statusAfter: "aktif" | "kalici";
  nextReviewDate: string;
}

/**
 * PROGRESS-CUTOVER-A: Spaced repetition review traffic routed through Standalone Progress API.
 * Uses verified JWT sub for actor identity.
 */
export async function submitReview(
  input: z.infer<typeof submitReviewSchema>,
): Promise<ActionResult<SubmitReviewSummary>> {
  const parsed = submitReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const summary = await progressServiceClient.submitReview(token, {
      srItemId: parsed.data.srItemId,
      result: parsed.data.result,
    });

    if (!summary) return { ok: false, error: "Tekrar servisine ulaşılamadı." };

    revalidatePath("/tekrarlar");
    revalidatePath("/gunluk");
    return { ok: true, data: summary };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Tekrar kaydedilemedi.", "submitReview") };
  }
}
