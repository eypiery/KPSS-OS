"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { examSubjectResults, examTopicResults, exams, tasks } from "@/db/schema";
import {
  createExamSchema,
  updateExamSchema,
  type CreateExamInput,
  type UpdateExamInput,
} from "./exams.schema";
import type { ActionResult } from "./study-sessions";

export type { CreateExamInput, UpdateExamInput };

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 6.9 — kayıt sonrası bugüne (`app_today()`) bir `deneme_analizi`
 * görevi eklenir (varsa bugünün program günü). Program günü yoksa (ör.
 * program başlamadan önce) sessizce atlanır — mevcut ekranlardaki
 * "gün yoksa no-op" deseniyle tutarlı.
 */
async function addDenemeAnaliziTask(tx: RlsTx, userId: string, examName: string) {
  const [day] = await tx.execute<{ id: string }>(
    sql`select id from program_days where user_id = ${userId} and date = app_today()`,
  );
  if (!day) return;

  const [{ maxSort }] = await tx.execute<{ maxSort: number }>(
    sql`select coalesce(max(sort_order), 0)::int as "maxSort" from tasks where program_day_id = ${day.id} and user_id = ${userId}`,
  );

  await tx.insert(tasks).values({
    userId,
    programDayId: day.id,
    type: "deneme_analizi",
    title: `${examName} — Analiz`,
    status: "bekliyor",
    sortOrder: maxSort + 1,
  });
}

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı (bkz. study-sessions.ts'teki
 * aynı desen); entegrasyon testleri bunu doğrudan `withRlsDb` ile çağırır.
 */
export async function createExamCore(
  tx: RlsTx,
  userId: string,
  data: CreateExamInput,
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(exams)
    .values({
      userId,
      ...(data.date ? { date: data.date } : {}),
      name: data.name,
      publisher: data.publisher ?? null,
      type: data.type,
      durationMin: data.durationMin ?? null,
      totalQuestions: data.totalQuestions,
      note: data.note ?? null,
    })
    .returning({ id: exams.id });

  await tx.insert(examSubjectResults).values(
    data.subjectResults.map((r) => ({
      userId,
      examId: inserted.id,
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
    })),
  );

  if (data.topicResults.length > 0) {
    await tx.insert(examTopicResults).values(
      data.topicResults.map((r) => ({
        userId,
        examId: inserted.id,
        topicId: r.topicId,
        correctCount: r.correctCount,
        wrongCount: r.wrongCount,
        blankCount: r.blankCount,
      })),
    );
  }

  await addDenemeAnaliziTask(tx, userId, data.name);

  return { id: inserted.id };
}

export async function createExam(input: CreateExamInput): Promise<ActionResult<{ id: string }>> {
  const parsed = createExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => createExamCore(tx, userId, parsed.data));

    revalidatePath("/denemeler");
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Kayıt başarısız." };
  }
}

/**
 * Düzenleme — RT2-04: alt satırlar (ders/konu sonuçları) silinip verilen
 * yeni set ile yeniden yazılır (küçük, sabit boyutlu bir set için en basit
 * doğru yaklaşım — kısmi diff hesaplamak gereksiz karmaşıklık katardı).
 */
export async function updateExamCore(
  tx: RlsTx,
  userId: string,
  data: UpdateExamInput,
): Promise<void> {
  const [existing] = await tx
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.id, data.id), eq(exams.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx
    .update(exams)
    .set({
      ...(data.date ? { date: data.date } : {}),
      name: data.name,
      publisher: data.publisher ?? null,
      type: data.type,
      durationMin: data.durationMin ?? null,
      totalQuestions: data.totalQuestions,
      note: data.note ?? null,
    })
    .where(and(eq(exams.id, data.id), eq(exams.userId, userId)));

  await tx.delete(examSubjectResults).where(eq(examSubjectResults.examId, data.id));
  await tx.insert(examSubjectResults).values(
    data.subjectResults.map((r) => ({
      userId,
      examId: data.id,
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
    })),
  );

  await tx.delete(examTopicResults).where(eq(examTopicResults.examId, data.id));
  if (data.topicResults.length > 0) {
    await tx.insert(examTopicResults).values(
      data.topicResults.map((r) => ({
        userId,
        examId: data.id,
        topicId: r.topicId,
        correctCount: r.correctCount,
        wrongCount: r.wrongCount,
        blankCount: r.blankCount,
      })),
    );
  }
}

export async function updateExam(input: UpdateExamInput): Promise<ActionResult<null>> {
  const parsed = updateExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateExamCore(tx, userId, parsed.data));

    revalidatePath("/denemeler");
    revalidatePath(`/denemeler/${parsed.data.id}/analiz`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Güncelleme başarısız." };
  }
}

/** Sil — RT2-04: gerçek DELETE; `exam_subject_results`/`exam_topic_results` `on delete cascade` ile gider (Bölüm 10.11/10.12). */
export async function deleteExamCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [existing] = await tx
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.id, id), eq(exams.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx.delete(exams).where(and(eq(exams.id, id), eq(exams.userId, userId)));
}

export async function deleteExam(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteExamCore(tx, userId, id));

    revalidatePath("/denemeler");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Silme başarısız." };
  }
}
