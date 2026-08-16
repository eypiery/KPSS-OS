import { and, eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { srItems, wrongAnswers } from "@/db/schema";
import type { CreateWrongAnswerInput, UpdateWrongAnswerInput } from "./wrong-answers.schema";

export type { CreateWrongAnswerInput, UpdateWrongAnswerInput };

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı (bkz. study-sessions.ts'teki
 * aynı desen); entegrasyon testleri bunu doğrudan `withRlsDb` ile çağırır.
 * INSERT, `trg_wa_create_sr`'yi otomatik tetikler (Bölüm 11.3).
 *
 * P1-A: `actions/wrong-answers.ts`'teki `"use server"` adaptöründen
 * taşındı — davranış değişmedi.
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
