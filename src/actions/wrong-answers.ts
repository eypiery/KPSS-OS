"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { srItems, wrongAnswers } from "@/db/schema";
import {
  createWrongAnswerSchema,
  updateWrongAnswerSchema,
  type CreateWrongAnswerInput,
  type UpdateWrongAnswerInput,
} from "./wrong-answers.schema";
import type { ActionResult } from "./study-sessions";

export type { CreateWrongAnswerInput, UpdateWrongAnswerInput };

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı (bkz. study-sessions.ts'teki
 * aynı desen); entegrasyon testleri bunu doğrudan `withRlsDb` ile çağırır.
 * INSERT, `trg_wa_create_sr`'yi otomatik tetikler (Bölüm 11.3).
 */
export async function createWrongAnswerCore(
  tx: RlsTx,
  userId: string,
  data: CreateWrongAnswerInput,
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(wrongAnswers)
    .values({
      userId,
      subjectId: data.subjectId,
      topicId: data.topicId,
      source: data.source ?? null,
      difficulty: data.difficulty,
      mistakeReason: data.mistakeReason,
      correctReasoning: data.correctReasoning,
      tags: data.tags,
    })
    .returning({ id: wrongAnswers.id });

  return { id: inserted.id };
}

export async function createWrongAnswer(
  input: CreateWrongAnswerInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => createWrongAnswerCore(tx, userId, parsed.data));

    revalidatePath("/yanlislar");
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Kayıt başarısız." };
  }
}

/**
 * Düzenleme — RT2-04: yalnızca kullanıcının düzenleyebileceği alanlar
 * güncellenir. `status`/`consecutive_correct` burada asla değişmez.
 */
export async function updateWrongAnswerCore(
  tx: RlsTx,
  userId: string,
  data: UpdateWrongAnswerInput,
): Promise<void> {
  const [existing] = await tx
    .select({ id: wrongAnswers.id })
    .from(wrongAnswers)
    .where(and(eq(wrongAnswers.id, data.id), eq(wrongAnswers.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx
    .update(wrongAnswers)
    .set({
      subjectId: data.subjectId,
      topicId: data.topicId,
      source: data.source ?? null,
      difficulty: data.difficulty,
      mistakeReason: data.mistakeReason,
      correctReasoning: data.correctReasoning,
      tags: data.tags,
    })
    .where(and(eq(wrongAnswers.id, data.id), eq(wrongAnswers.userId, userId)));
}

export async function updateWrongAnswer(
  input: UpdateWrongAnswerInput,
): Promise<ActionResult<null>> {
  const parsed = updateWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateWrongAnswerCore(tx, userId, parsed.data));

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Güncelleme başarısız." };
  }
}

/**
 * Sil — RT2-04: gerçek DELETE (Bölüm 8 ilke 4). `sr_items.wrong_answer_id`
 * FK'sinde `on delete cascade` tanımlı değildir (Bölüm 10.8) — bağlı SR
 * maddesi önce silinir (kendi `sr_reviews`'ı cascade ile gider), ardından
 * yanlış kaydı silinir; aksi halde FK ihlaliyle silme başarısız olur.
 */
export async function deleteWrongAnswerCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [existing] = await tx
    .select({ id: wrongAnswers.id })
    .from(wrongAnswers)
    .where(and(eq(wrongAnswers.id, id), eq(wrongAnswers.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx.delete(srItems).where(and(eq(srItems.wrongAnswerId, id), eq(srItems.userId, userId)));
  await tx.delete(wrongAnswers).where(and(eq(wrongAnswers.id, id), eq(wrongAnswers.userId, userId)));
}

export async function deleteWrongAnswer(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteWrongAnswerCore(tx, userId, id));

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Silme başarısız." };
  }
}
