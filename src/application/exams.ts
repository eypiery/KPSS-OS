import { and, eq, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { examSubjectResults, examTopicResults, exams, tasks } from "@/db/schema/legacy";
import type { CreateExamInput, UpdateExamInput } from "./exams.schema";

export type { CreateExamInput, UpdateExamInput };

/**
 * @deprecated LEGACY (EXAMS-CUTOVER / PLANNER-CUTOVER-A). Exam entry runs through
 * the Standalone Exams API and the `deneme_analizi` Planner task is appended via
 * the Planner API (see actions/exams.ts). These Core `*Core` functions are
 * rollback / integration-coverage debt, NOT reachable from a runtime entry.
 */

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
 *
 * P1-A: `actions/exams.ts`'teki `"use server"` adaptöründen taşındı —
 * davranış değişmedi.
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
  const [updated] = await tx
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
    .where(and(eq(exams.id, data.id), eq(exams.userId, userId)))
    .returning({ id: exams.id });
  if (!updated) throw new Error("Kayıt bulunamadı.");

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

/** Sil — RT2-04: gerçek DELETE; `exam_subject_results`/`exam_topic_results` `on delete cascade` ile gider (Bölüm 10.11/10.12). */
export async function deleteExamCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [deleted] = await tx
    .delete(exams)
    .where(and(eq(exams.id, id), eq(exams.userId, userId)))
    .returning({ id: exams.id });
  if (!deleted) throw new Error("Kayıt bulunamadı.");
}
