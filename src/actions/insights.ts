"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { archiveInsightCore, markInsightReadCore } from "@/application/insights";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

const insightIdSchema = z.object({ id: z.string().uuid("Geçersiz içgörü kimliği.") });

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/insights`'a taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
export async function markInsightRead(
  input: z.infer<typeof insightIdSchema>,
): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => markInsightReadCore(tx, userId, parsed.data.id));

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İşlem başarısız.", "markInsightRead") };
  }
}

export async function archiveInsight(
  input: z.infer<typeof insightIdSchema>,
): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => archiveInsightCore(tx, userId, parsed.data.id));

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İşlem başarısız.", "archiveInsight") };
  }
}
