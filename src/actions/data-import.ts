"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
  programDays,
  settings,
  srItems,
  srReviews,
  studySessions,
  subjects,
  tasks,
  topics,
  wrongAnswers,
} from "@/db/schema";
import type { ActionResult } from "./study-sessions";
import type { ExportedData } from "./data-export";

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * `exportDataJson`'ın ürettiği zarfın gevşek şekil doğrulaması — her alanın
 * bir dizi olması yeterlidir; satır-içi alan doğrulaması DB'nin kendi
 * kısıtlarına (check/FK/unique) bırakılır, tüm import tek transaction'da
 * çalıştığından geçersiz bir satır transaction'ı bütünüyle geri alır.
 */
const importSchema = z.object({
  settings: z.array(z.record(z.string(), z.unknown())),
  subjects: z.array(z.record(z.string(), z.unknown())),
  topics: z.array(z.record(z.string(), z.unknown())),
  programDays: z.array(z.record(z.string(), z.unknown())),
  tasks: z.array(z.record(z.string(), z.unknown())),
  studySessions: z.array(z.record(z.string(), z.unknown())),
  exams: z.array(z.record(z.string(), z.unknown())),
  examSubjectResults: z.array(z.record(z.string(), z.unknown())),
  examTopicResults: z.array(z.record(z.string(), z.unknown())),
  wrongAnswers: z.array(z.record(z.string(), z.unknown())),
  srItems: z.array(z.record(z.string(), z.unknown())),
  srReviews: z.array(z.record(z.string(), z.unknown())),
  insights: z.array(z.record(z.string(), z.unknown())),
  dailyMetrics: z.array(z.record(z.string(), z.unknown())),
});

/**
 * Bölüm 6.13/21.2 (RT2-01) — JSON içe aktarım. Kullanıcı onaylı güvenlik
 * kararı: yalnızca **tamamen boş** bir hesaba (14 tablonun tamamında sıfır
 * satır) izin verilir; mevcut gerçek çalışma verisi üzerine asla yazılmaz
 * veya silinmez. Bu, "restore to fresh project" senaryosuna karşılık gelir
 * (Implementation Plan S4, "JSON export→import round-trip veri bütünlüğü").
 *
 * FK-güvenli ekleme sırası: settings → subjects → topics → program_days →
 * tasks (öz-referans `carried_from_task_id` iki geçişte) → study_sessions →
 * exams → exam_subject_results (generated `net` hariç) → exam_topic_results
 * → wrong_answers → sr_items → sr_reviews → insights → daily_metrics.
 * Her satırda `user_id` JSON'daki değere değil, oturumdaki kimliğe zorlanır
 * (RLS `with check` bunu ayrıca garanti eder — savunma derinliği).
 */
async function isAccountEmpty(tx: RlsTx, userId: string): Promise<boolean> {
  const checks = await Promise.all([
    tx.select({ id: settings.id }).from(settings).where(eq(settings.userId, userId)).limit(1),
    tx.select({ id: subjects.id }).from(subjects).where(eq(subjects.userId, userId)).limit(1),
    tx.select({ id: topics.id }).from(topics).where(eq(topics.userId, userId)).limit(1),
    tx.select({ id: programDays.id }).from(programDays).where(eq(programDays.userId, userId)).limit(1),
    tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId)).limit(1),
    tx.select({ id: studySessions.id }).from(studySessions).where(eq(studySessions.userId, userId)).limit(1),
    tx.select({ id: exams.id }).from(exams).where(eq(exams.userId, userId)).limit(1),
    tx
      .select({ id: examSubjectResults.id })
      .from(examSubjectResults)
      .where(eq(examSubjectResults.userId, userId))
      .limit(1),
    tx
      .select({ id: examTopicResults.id })
      .from(examTopicResults)
      .where(eq(examTopicResults.userId, userId))
      .limit(1),
    tx.select({ id: wrongAnswers.id }).from(wrongAnswers).where(eq(wrongAnswers.userId, userId)).limit(1),
    tx.select({ id: srItems.id }).from(srItems).where(eq(srItems.userId, userId)).limit(1),
    tx.select({ id: srReviews.id }).from(srReviews).where(eq(srReviews.userId, userId)).limit(1),
    tx.select({ id: insights.id }).from(insights).where(eq(insights.userId, userId)).limit(1),
    tx.select({ id: dailyMetrics.id }).from(dailyMetrics).where(eq(dailyMetrics.userId, userId)).limit(1),
  ]);
  return checks.every((rows) => rows.length === 0);
}

export async function importDataJsonCore(
  tx: RlsTx,
  userId: string,
  data: ExportedData,
): Promise<void> {
  const empty = await isAccountEmpty(tx, userId);
  if (!empty) {
    throw new Error(
      "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut veri korunmak üzere reddedildi.",
    );
  }

  const withOwner = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => ({ ...r, userId }));

  if (data.settings.length > 0) await tx.insert(settings).values(withOwner(data.settings));
  if (data.subjects.length > 0) await tx.insert(subjects).values(withOwner(data.subjects));
  if (data.topics.length > 0) await tx.insert(topics).values(withOwner(data.topics));
  if (data.programDays.length > 0) await tx.insert(programDays).values(withOwner(data.programDays));

  if (data.tasks.length > 0) {
    // Öz-referans (carried_from_task_id) — önce null ile ekle, sonra
    // ikinci geçişte gerçek değerleri yaz (ekleme sırasına bağımlı kalmaz).
    const tasksWithoutSelfRef = withOwner(data.tasks).map((t) => ({ ...t, carriedFromTaskId: null }));
    await tx.insert(tasks).values(tasksWithoutSelfRef);

    for (const original of data.tasks) {
      if (original.carriedFromTaskId) {
        await tx
          .update(tasks)
          .set({ carriedFromTaskId: original.carriedFromTaskId as string })
          .where(eq(tasks.id, original.id as string));
      }
    }
  }

  if (data.studySessions.length > 0) await tx.insert(studySessions).values(withOwner(data.studySessions));
  if (data.exams.length > 0) await tx.insert(exams).values(withOwner(data.exams));

  if (data.examSubjectResults.length > 0) {
    // `net` GENERATED ALWAYS kolonudur — INSERT'e asla verilmez (Bölüm 10.11).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `net` bilinçli olarak atılıyor
    const rows = withOwner(data.examSubjectResults).map(({ net, ...rest }) => rest);
    await tx.insert(examSubjectResults).values(rows);
  }

  if (data.examTopicResults.length > 0)
    await tx.insert(examTopicResults).values(withOwner(data.examTopicResults));

  if (data.wrongAnswers.length > 0) {
    await tx.insert(wrongAnswers).values(withOwner(data.wrongAnswers));
    // `trg_wa_create_sr` (Bölüm 11.3) az önceki INSERT'te her yanlış için
    // otomatik TAZE bir "yanlis" sr_items satırı açtı (adım 1, kalıcı
    // aşama/gecikme geçmişi olmadan). Bunlar, birazdan aşağıda eklenecek
    // olan gerçek dışa-aktarılmış sr_items satırlarıyla `unique(wrong_
    // answer_id)` kısıtında çakışır; sadakat için önce silinir.
    const importedWrongAnswerIds = data.wrongAnswers.map((r) => r.id as string);
    for (const waId of importedWrongAnswerIds) {
      await tx.delete(srItems).where(eq(srItems.wrongAnswerId, waId));
    }
  }

  if (data.srItems.length > 0) await tx.insert(srItems).values(withOwner(data.srItems));

  if (data.srReviews.length > 0) {
    await tx.insert(srReviews).values(withOwner(data.srReviews));
    // `trg_wa_resolve` (Bölüm 11.3) her sr_reviews INSERT'inde ilgili
    // "yanlis" kaydının `consecutive_correct`/`status`unu yeniden hesaplar.
    // Orijinal sıralama/yarış koşulları tam olarak yeniden üretilemeyeceğinden
    // (bkz. export sorgusundaki `orderBy(reviewedAt)`), dışa aktarılan kesin
    // değerler burada otoriter olarak geri yazılır (sadakat garantisi).
    for (const wa of data.wrongAnswers) {
      await tx
        .update(wrongAnswers)
        .set({
          status: wa.status as "acik" | "cozuldu",
          consecutiveCorrect: wa.consecutiveCorrect as number,
        })
        .where(eq(wrongAnswers.id, wa.id as string));
    }
  }

  if (data.insights.length > 0) await tx.insert(insights).values(withOwner(data.insights));
  if (data.dailyMetrics.length > 0) await tx.insert(dailyMetrics).values(withOwner(data.dailyMetrics));
}

export async function importDataJson(input: unknown): Promise<ActionResult<null>> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz JSON yapısı." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => importDataJsonCore(tx, userId, parsed.data as unknown as ExportedData));

    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "İçe aktarım başarısız." };
  }
}
