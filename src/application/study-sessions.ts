import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { CANONICAL_SUBJECT_KEYS, hasTopic } from "@kpss/curriculum";
import type { RlsTx } from "@/db/rls-client";
import { subjects, topics } from "@/db/schema";
import { studySessions, tasks } from "@/db/schema/legacy";
import { resnapshotDay } from "./daily-metrics";
import { legacyResnapshotInputProvider } from "./legacy-resnapshot-inputs";

/**
 * @deprecated LEGACY (PROGRESS-CUTOVER / PLANNER-CUTOVER-A). Study sessions are
 * written through the Standalone Progress API (see actions/study-sessions.ts).
 * The Core `*Core` functions here are rollback / integration-coverage debt and
 * are NOT reachable from a normal runtime entry.
 */

/**
 * Quick Log — Bölüm 6.2/20. `topicId` Zod'da zorunludur (Bölüm 10.6 notu:
 * "Konu (soru çözümünde Zod'da zorunlu)"). `correct+wrong+blank=questionCount`
 * DB'de zaten check kısıtıdır (study_sessions_sum_check); burada da erken
 * ve daha iyi bir hata mesajıyla doğrulanır.
 *
 * P1-A: `actions/study-sessions.ts`'teki `"use server"` adaptöründen
 * taşındı — davranış değişmedi.
 *
 * CURRICULUM-IDENTITY-NORMALIZE-A: `subjectId` / `topicId` are canonical
 * @kpss/curriculum string keys (`matematik`, `paragraf`), NOT Core `subjects.id`
 * / `topics.id` UUIDs. The Progress service stores exactly what it is given, so
 * the closed-set check is enforced here at the write boundary (and mirrored by
 * `study_sessions_subject_id_curriculum_key_check` in the Progress DB).
 */
const CANONICAL_SUBJECT_KEY_SET = new Set<string>(CANONICAL_SUBJECT_KEYS);

const quickLogFields = {
  subjectId: z.string().refine((v) => CANONICAL_SUBJECT_KEY_SET.has(v), "Geçersiz ders."),
  topicId: z.string().min(1, "Konu seçimi zorunlu."),
  taskId: z.string().uuid("Geçersiz görev kimliği.").nullable().optional(),
  questionCount: z.number("Soru sayısı sayı olmalı.").int("Soru sayısı tam sayı olmalı.").min(0, "Soru sayısı 0'dan küçük olamaz."),
  correct: z.number("Doğru sayısı sayı olmalı.").int("Doğru sayısı tam sayı olmalı.").min(0, "Doğru sayısı 0'dan küçük olamaz."),
  wrong: z.number("Yanlış sayısı sayı olmalı.").int("Yanlış sayısı tam sayı olmalı.").min(0, "Yanlış sayısı 0'dan küçük olamaz."),
  blank: z.number("Boş sayısı sayı olmalı.").int("Boş sayısı tam sayı olmalı.").min(0, "Boş sayısı 0'dan küçük olamaz."),
  durationMin: z
    .number("Süre sayı olmalı.")
    .int("Süre tam sayı olmalı.")
    .min(0, "Süre 0'dan küçük olamaz.")
    .nullable()
    .optional(),
  source: z.string().trim().max(200, "Kaynak en fazla 200 karakter olabilir.").nullable().optional(),
};

const sumMatchesQuestionCount = (data: { correct: number; wrong: number; blank: number; questionCount: number }) =>
  data.correct + data.wrong + data.blank === data.questionCount;
const sumMismatchIssue = {
  message: "Doğru + yanlış + boş, toplam soru sayısına eşit olmalı.",
  path: ["questionCount"] as PropertyKey[],
};

const topicBelongsToSubject = (data: { subjectId: string; topicId: string }) =>
  hasTopic(data.subjectId, data.topicId);
const topicMismatchIssue = {
  message: "Seçilen konu bu derse ait değil.",
  path: ["topicId"] as PropertyKey[],
};

export const quickLogSchema = z
  .object(quickLogFields)
  .refine(sumMatchesQuestionCount, sumMismatchIssue)
  .refine(topicBelongsToSubject, topicMismatchIssue);

export type QuickLogInput = z.infer<typeof quickLogSchema>;

export type StudySessionSummary = {
  id: string;
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  taskId: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
};

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı, `withRlsDb` transaction'ı
 * içinde çalışır. Hem gerçek server action hem de entegrasyon testleri
 * (gerçek HTTP/cookie bağlamı olmadan) bunu doğrudan çağırabilir.
 */
export async function createStudySessionCore(
  tx: RlsTx,
  userId: string,
  data: QuickLogInput,
): Promise<StudySessionSummary> {
  const [inserted] = await tx
    .insert(studySessions)
    .values({
      userId,
      subjectId: data.subjectId,
      topicId: data.topicId,
      taskId: data.taskId ?? null,
      questionCount: data.questionCount,
      correct: data.correct,
      wrong: data.wrong,
      blank: data.blank,
      durationMin: data.durationMin ?? null,
      source: data.source ?? null,
    })
    .returning({ id: studySessions.id, date: studySessions.date });

  if (data.taskId) {
    await reconcileTaskCompletion(tx, userId, data.taskId);
  }

  // P1-G Exit Gate #2 — önceden yalnızca düzeltme/silme akışı resnapshot
  // ediyordu (bkz. dosya-üstü yorum); bu, gece yarısı/`app_today()` geçiş
  // penceresinde cron'un stepSnapshot'ıyla yarışırsa, yeni kaydın günün
  // `daily_metrics` toplamına hiç girmeden kalıcı olarak eksik kalabildiği
  // kanıtlanmış bir açıktı (final rapor "Snapshot Stale-Writer Timeline").
  // `resnapshotDay` kendi per-user/date xact advisory lock'unu alır — bu
  // artık üçüncü katılımcı (create/update/delete hepsi) aynı protokole dahil.
  await resnapshotDay(tx, userId, inserted.date, legacyResnapshotInputProvider(tx));

  // P4-PERF-A: iki bağımsız salt-okunur lookup — sıralı yerine paralel.
  const [[subject], [topic]] = await Promise.all([
    tx.select({ name: subjects.name }).from(subjects).where(eq(subjects.id, data.subjectId)),
    tx.select({ name: topics.name }).from(topics).where(eq(topics.id, data.topicId)),
  ]);

  return {
    id: inserted.id,
    subjectId: data.subjectId,
    subjectName: subject?.name ?? "",
    topicId: data.topicId,
    topicName: topic?.name ?? "",
    taskId: data.taskId ?? null,
    questionCount: data.questionCount,
    correct: data.correct,
    wrong: data.wrong,
    blank: data.blank,
  };
}

const updateQuickLogSchema = z
  .object({ ...quickLogFields, id: z.string().uuid("Geçersiz kayıt kimliği.") })
  .refine(sumMatchesQuestionCount, sumMismatchIssue)
  .refine(topicBelongsToSubject, topicMismatchIssue);

export { updateQuickLogSchema };

export type UpdateQuickLogInput = z.infer<typeof updateQuickLogSchema>;

export async function updateStudySessionCore(
  tx: RlsTx,
  userId: string,
  data: UpdateQuickLogInput,
): Promise<void> {
  const [existing] = await tx
    .select({ date: studySessions.date, taskId: studySessions.taskId })
    .from(studySessions)
    .where(and(eq(studySessions.id, data.id), eq(studySessions.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx
    .update(studySessions)
    .set({
      subjectId: data.subjectId,
      topicId: data.topicId,
      taskId: data.taskId ?? null,
      questionCount: data.questionCount,
      correct: data.correct,
      wrong: data.wrong,
      blank: data.blank,
      durationMin: data.durationMin ?? null,
      source: data.source ?? null,
    })
    .where(and(eq(studySessions.id, data.id), eq(studySessions.userId, userId)));

  for (const taskId of new Set([existing.taskId, data.taskId].filter(Boolean) as string[])) {
    await reconcileTaskCompletion(tx, userId, taskId);
  }

  await resnapshotDay(tx, userId, existing.date, legacyResnapshotInputProvider(tx));
}

export async function deleteStudySessionCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [existing] = await tx
    .select({ date: studySessions.date, taskId: studySessions.taskId })
    .from(studySessions)
    .where(and(eq(studySessions.id, id), eq(studySessions.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx.delete(studySessions).where(and(eq(studySessions.id, id), eq(studySessions.userId, userId)));

  if (existing.taskId) {
    await reconcileTaskCompletion(tx, userId, existing.taskId);
  }

  await resnapshotDay(tx, userId, existing.date, legacyResnapshotInputProvider(tx));
}

/**
 * `completed_questions` kolonu yoktur — SUM'dan türetilir (RT2-05). Düzeltme/
 * silme SUM'u aşağı çekebileceğinden, tamamlanmış bir `soru_cozumu` görevi
 * artık hedefi karşılamıyorsa `bekliyor`ya döner (trg_task_completed_at
 * `completed_at`ı null'lar); karşılıyorsa `tamamlandi` olur. Birden fazla
 * kısmi kayıt SUM'a birlikte katkı yapar — çift-sayım yoktur (RT2-05).
 */
async function reconcileTaskCompletion(tx: RlsTx, userId: string, taskId: string) {
  const [task] = await tx
    .select({ type: tasks.type, status: tasks.status, targetQuestions: tasks.targetQuestions })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
  if (!task || task.type !== "soru_cozumu" || task.targetQuestions === null) return;

  const [{ sum }] = await tx.execute<{ sum: number }>(
    sql`select coalesce(sum(question_count), 0)::int as sum from study_sessions where task_id = ${taskId} and user_id = ${userId}`,
  );

  const shouldBeCompleted = sum >= task.targetQuestions;
  if (shouldBeCompleted && task.status !== "tamamlandi") {
    await tx.update(tasks).set({ status: "tamamlandi" }).where(eq(tasks.id, taskId));
  } else if (!shouldBeCompleted && task.status === "tamamlandi") {
    await tx.update(tasks).set({ status: "bekliyor" }).where(eq(tasks.id, taskId));
  }
}
