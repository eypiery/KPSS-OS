"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { setTopicCompletedCore } from "@/application/topics";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

const setTopicCompletedSchema = z.object({ topicId: z.string().uuid("Geçersiz konu kimliği.") });

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/topics`'e taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
export async function setTopicCompleted(
  input: z.infer<typeof setTopicCompletedSchema>,
): Promise<ActionResult<null>> {
  const parsed = setTopicCompletedSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, parsed.data.topicId));

    revalidatePath("/analiz/konular");
    revalidatePath(`/analiz/konular/${parsed.data.topicId}`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İşlem başarısız.", "setTopicCompleted") };
  }
}
