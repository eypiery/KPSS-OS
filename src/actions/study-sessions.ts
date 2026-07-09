"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { studySessions, subjects, tasks, topics } from "@/db/schema";
import { resnapshotDay } from "./daily-metrics";

/**
 * Quick Log — Bölüm 6.2/20. `topicId` Zod'da zorunludur (Bölüm 10.6 notu:
 * "Konu (soru çözümünde Zod'da zorunlu)"). `correct+wrong+blank=questionCount`
 * DB'de zaten check kısıtıdır (study_sessions_sum_check); burada da erken
 * ve daha iyi bir hata mesajıyla doğrulanır.
 */
const quickLogFields = {
  subjectId: z.string().uuid("Geçersiz ders kimliği."),
  topicId: z.string().uuid("Geçersiz konu kimliği."),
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

const quickLogSchema = z.object(quickLogFields).refine(sumMatchesQuestionCount, sumMismatchIssue);

export type QuickLogInput = z.infer<typeof quickLogSchema>;

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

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
    .returning({ id: studySessions.id });

  if (data.taskId) {
    await reconcileTaskCompletion(tx, userId, data.taskId);
  }

  const [subject] = await tx
    .select({ name: subjects.name })
    .from(subjects)
    .where(eq(subjects.id, data.subjectId));
  const [topic] = await tx
    .select({ name: topics.name })
    .from(topics)
    .where(eq(topics.id, data.topicId));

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

/**
 * Bölüm 20 — Quick Log kaydı: Zod parse → transaction:
 *   a) study_sessions INSERT (date = app_today(), kolon default'u)
 *   b) bağlı task varsa SUM(question_count) hedefe ulaştıysa status='tamamlandi'
 * `daily_metrics` burada YENİDEN TÜRETİLMEZ — yalnızca düzeltme/silme akışı
 * bunu yapar (RT2-04); taze kayıt S2 nightly cron'unda snapshot'lanır.
 */
export async function createStudySession(
  input: QuickLogInput,
): Promise<ActionResult<StudySessionSummary>> {
  const parsed = quickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const summary = await withRlsDb(userId, (tx) => createStudySessionCore(tx, userId, parsed.data));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: summary };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Kayıt başarısız." };
  }
}

const updateQuickLogSchema = z
  .object({ ...quickLogFields, id: z.string().uuid("Geçersiz kayıt kimliği.") })
  .refine(sumMatchesQuestionCount, sumMismatchIssue);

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

  await resnapshotDay(tx, userId, existing.date);
}

/**
 * Düzelt — RT2-04: kayıt güncellenir, bağlı görevin tamamlanma durumu SUM
 * üzerinden yeniden değerlendirilir (aşağı da dönebilir), ve ilgili günün
 * `daily_metrics` snapshot'ı yeniden türetilip upsert edilir.
 */
export async function updateStudySession(
  input: UpdateQuickLogInput,
): Promise<ActionResult<null>> {
  const parsed = updateQuickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateStudySessionCore(tx, userId, parsed.data));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Güncelleme başarısız." };
  }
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

  await resnapshotDay(tx, userId, existing.date);
}

/**
 * Sil / Geri Al — RT2-04: gerçek DELETE (tek kullanıcı, soft-delete gerekmez,
 * Bölüm 8 ilke 4). "Geri Al" da bu action'ı çağırır (aynı kayıt id'siyle).
 */
export async function deleteStudySession(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, id));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Silme başarısız." };
  }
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
