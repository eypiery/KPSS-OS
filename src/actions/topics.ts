"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { topics } from "@/db/schema";
import type { ActionResult } from "./study-sessions";

const setTopicCompletedSchema = z.object({ topicId: z.string().uuid() });

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 6.5, RT2-09 — konu tamamlama aksiyonu: `is_completed` false→true.
 * `trg_topic_create_sr` (S2-A) bunu otomatik tetikleyip bir "konu" SR
 * maddesi açar (aktif madde zaten varsa idempotent, tekrar oluşturmaz) —
 * burada yeni kod gerekmez, yalnızca sütunu değiştirir.
 */
export async function setTopicCompletedCore(
  tx: RlsTx,
  userId: string,
  topicId: string,
): Promise<void> {
  const [existing] = await tx
    .select({ id: topics.id })
    .from(topics)
    .where(and(eq(topics.id, topicId), eq(topics.userId, userId)));
  if (!existing) throw new Error("Konu bulunamadı.");

  await tx
    .update(topics)
    .set({ isCompleted: true })
    .where(and(eq(topics.id, topicId), eq(topics.userId, userId)));
}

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
    return { ok: false, error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}
