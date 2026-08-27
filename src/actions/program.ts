"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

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
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) throw new Error("Oturum bulunamadı.");

    await plannerServiceClient.declareRestDay(token, parsed.data.programDayId);

    revalidatePath("/program");
    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Dinlenme günü ilan edilemedi.", "declareRestDay") };
  }
}
