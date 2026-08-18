"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { declareRestDayCore } from "@/application/program";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

const declareRestDaySchema = z.object({ programDayId: z.string().uuid("Geçersiz gün kimliği.") });

/**
 * Bölüm 6.3/6.6, RT2-13/21 — Dinlenme günü ilanı (Must).
 *
 * P1-A: iş mantığı `@/application/program`'a taşındı — bu dosya artık
 * yalnızca adapter'dır.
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
    if (!user) throw new Error("Oturum bulunamadı.");

    await withRlsDb(user.id, (tx) => declareRestDayCore(tx, user.id, parsed.data.programDayId));

    revalidatePath("/program");
    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Dinlenme günü ilan edilemedi.", "declareRestDay") };
  }
}
