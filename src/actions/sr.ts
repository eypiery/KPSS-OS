"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { causalWriteOf } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import type { ActionResult } from "./study-sessions";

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
    return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    const summary = await progressServiceClient.submitReview(token, {
      srItemId: parsed.data.srItemId,
      result: parsed.data.result,
    });

    if (!summary) return { ok: false, error: "Tekrar servisine ulaşılamadı." };
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(user.id, causalWriteOf(summary));

    revalidatePath("/tekrarlar");
    revalidatePath("/gunluk");
    // The causal position stays on the server: the client receives exactly the review summary.
    return {
      ok: true,
      data: {
        srItemId: summary.srItemId,
        stepBefore: summary.stepBefore,
        stepAfter: summary.stepAfter,
        statusAfter: summary.statusAfter,
        nextReviewDate: summary.nextReviewDate,
      },
    };
  } catch (err) {
    return toActionResultError(err, "Tekrar kaydedilemedi.", "submitReview");
  }
}
