"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { causalWriteOf } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

const declareRestDaySchema = z.object({ programDayId: z.string().uuid("Geçersiz gün kimliği.") });

/**
 * Bölüm 6.3/6.6, RT2-13/21 — Dinlenme günü ilanı (Must).
 *
 * PLANNER-CUTOVER-A: routed through the Standalone Planner API (Planner DB authority).
 */
export async function declareRestDay(
  input: z.infer<typeof declareRestDaySchema>,
): Promise<ActionResult<null>> {
  const parsed = declareRestDaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    const declared = await plannerServiceClient.declareRestDay(token, parsed.data.programDayId);
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(user.id, causalWriteOf(declared));

    revalidatePath("/program");
    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Dinlenme günü ilan edilemedi.", "declareRestDay");
  }
}
