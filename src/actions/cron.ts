import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { RlsTx } from "@/db/rls-client";
import { programDays, settings, srItems, studySessions, tasks, topics } from "@/db/schema";
import { decideTaskCarry, type TaskStatus, type TaskType } from "@/domain/carryover";
import { calculateMasteryScore } from "@/domain/mastery";
import { srStepToLevelScore, type SrItemStatus, type SrStep } from "@/domain/sr";
import { resnapshotDay } from "./daily-metrics";

/**
 * Bölüm 21.1 — Nightly Cron orkestrasyonu. RT2-07: cron her zaman
 * service-role `db` (RLS bypass, `db/client.ts`) kullanır, `withRlsDb`
 * KULLANMAZ; her yazımda `user_id` açıkça `ownerId` ile verilir.
 *
 * Her adım kendi `db.transaction()`'ında çalışır (RT2-06: "her adım kendi
 * başına idempotent" — bir adımın zaman aşımına uğraması diğer adımların
 * commit edilmiş sonuçlarını geri almaz) ve `runStepSafely` ile sarmalanır
 * (Bölüm 23.3: "bir adımın hatası diğerlerini durdurmaz").
 */

// resnapshotDay `RlsTx` bekler; `db/client.ts`'in `db.transaction()` ürettiği
// `tx` aynı şema ile kurulmuş yapısal olarak eşdeğer bir Drizzle transaction
// nesnesidir (RT2-07 yorum notu, rls-client.ts).
type CronTx = RlsTx;

function addDaysToDateString(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function getAppTodayStr(): Promise<string> {
  const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
  return today;
}

async function runStepSafely(stepName: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.error(`[cron:nightly] "${stepName}" adımı başarısız oldu:`, err);
  }
}

/**
 * Adım 1 — Devir (Bölüm 6.6/11.1, RT2-06): `closingDate` gününün hâlâ
 * `bekliyor` durumundaki görevleri `carryover.ts` (S1) ile değerlendirilir;
 * `carry` ise ertesi güne kopyalanır ve orijinal `devredildi` olur. Zaten
 * devredilmiş bir görev bu sorguya bir daha girmediğinden (status filtresi)
 * yinelenmiş koşu çift kopya üretmez.
 */
async function stepCarryOver(tx: CronTx, ownerId: string, closingDate: string): Promise<void> {
  const [day] = await tx
    .select({ id: programDays.id })
    .from(programDays)
    .where(and(eq(programDays.userId, ownerId), eq(programDays.date, closingDate)));
  if (!day) return;

  const nextDate = addDaysToDateString(closingDate, 1);
  const [nextDay] = await tx
    .select({ id: programDays.id })
    .from(programDays)
    .where(and(eq(programDays.userId, ownerId), eq(programDays.date, nextDate)));
  if (!nextDay) return;

  const pending = await tx
    .select({
      id: tasks.id,
      subjectId: tasks.subjectId,
      topicId: tasks.topicId,
      type: tasks.type,
      title: tasks.title,
      targetQuestions: tasks.targetQuestions,
      status: tasks.status,
      carryCount: tasks.carryCount,
      sortOrder: tasks.sortOrder,
    })
    .from(tasks)
    .where(
      and(eq(tasks.programDayId, day.id), eq(tasks.userId, ownerId), eq(tasks.status, "bekliyor")),
    );

  for (const task of pending) {
    let completedQuestions = 0;
    if (task.type === "soru_cozumu" && task.targetQuestions !== null) {
      const [{ sum }] = await tx.execute<{ sum: number }>(
        sql`select coalesce(sum(question_count), 0)::int as sum from study_sessions where task_id = ${task.id} and user_id = ${ownerId}`,
      );
      completedQuestions = sum;
    }

    const decision = decideTaskCarry({
      status: task.status as TaskStatus,
      type: task.type as TaskType,
      carryCount: task.carryCount,
      targetQuestions: task.targetQuestions,
      completedQuestions,
    });

    if (decision.action !== "carry") continue;

    await tx.insert(tasks).values({
      userId: ownerId,
      programDayId: nextDay.id,
      subjectId: task.subjectId,
      topicId: task.topicId,
      type: task.type,
      title: task.title,
      targetQuestions: decision.targetQuestions,
      status: "bekliyor",
      carriedFromTaskId: task.id,
      carryCount: task.carryCount + 1,
      sortOrder: task.sortOrder,
    });
    await tx.update(tasks).set({ status: "devredildi" }).where(eq(tasks.id, task.id));
  }
}

/** Adım 2 — `daily_metrics` upsert (Bölüm 8 ilke 1); mevcut `resnapshotDay` (S1) yeniden kullanılır. */
async function stepSnapshot(tx: CronTx, ownerId: string, closingDate: string): Promise<void> {
  await resnapshotDay(tx, ownerId, closingDate);
}

/**
 * Adım 3 — Hakimiyet (Bölüm 3.3, ağır adım): her konu için son-50-soru
 * doğruluğu (tam-satır birikimi — en yeni `study_sessions` kayıtları
 * eklenir, toplam `question_count` ≥ 50 olunca durulur), SR seviye puanı
 * (`sr.ts`) ve (henüz veri doğmadığı için hep `null` olan, S3'te
 * beslenecek) deneme bileşeniyle `mastery.ts` (S2-A) çağrılır.
 */
async function stepMastery(tx: CronTx, ownerId: string): Promise<void> {
  const userTopics = await tx.select({ id: topics.id }).from(topics).where(eq(topics.userId, ownerId));

  for (const topic of userTopics) {
    const sessions = await tx
      .select({ questionCount: studySessions.questionCount, correct: studySessions.correct })
      .from(studySessions)
      .where(and(eq(studySessions.topicId, topic.id), eq(studySessions.userId, ownerId)))
      .orderBy(desc(studySessions.date), desc(studySessions.createdAt));

    let accumulatedQuestions = 0;
    let accumulatedCorrect = 0;
    for (const row of sessions) {
      if (accumulatedQuestions >= 50) break;
      accumulatedQuestions += row.questionCount;
      accumulatedCorrect += row.correct ?? 0;
    }
    const last50AccuracyPct =
      accumulatedQuestions > 0 ? (100 * accumulatedCorrect) / accumulatedQuestions : 0;

    const [srItem] = await tx
      .select({ currentStep: srItems.currentStep, status: srItems.status })
      .from(srItems)
      .where(
        and(
          eq(srItems.topicId, topic.id),
          eq(srItems.userId, ownerId),
          eq(srItems.refType, "konu"),
        ),
      );
    const srLevelScore = srItem
      ? srStepToLevelScore(srItem.currentStep as SrStep, srItem.status as SrItemStatus)
      : 0;

    const { score, components } = calculateMasteryScore({
      last50AccuracyPct,
      srLevelScore,
      examNormPerf: null,
    });

    await tx
      .update(topics)
      .set({ masteryScore: score, masteryComponents: components })
      .where(eq(topics.id, topic.id));
  }
}

/**
 * Adım 4 — SR borcu + buffer bloğu (Bölüm 6.7, "borç geri-beslemesi"):
 * vadesi kesin geçmiş (`next_review_date < app_today()`) aktif madde sayısı
 * `settings.sr_debt_threshold`'u aşarsa, en yakın gelecekteki buffer güne
 * (zaten yoksa) bir "Tekrar Temizleme Bloğu" görevi atanır — idempotent.
 */
async function stepSrDebtBuffer(tx: CronTx, ownerId: string): Promise<void> {
  const [settingsRow] = await tx
    .select({ srDebtThreshold: settings.srDebtThreshold })
    .from(settings)
    .where(eq(settings.userId, ownerId));
  const threshold = settingsRow?.srDebtThreshold ?? 15;

  const [{ overdue }] = await tx.execute<{ overdue: number }>(
    sql`select count(*)::int as overdue from sr_items where user_id = ${ownerId} and status = 'aktif' and next_review_date < app_today()`,
  );
  if (overdue <= threshold) return;

  const [bufferDay] = await tx.execute<{ id: string }>(
    sql`select id from program_days where user_id = ${ownerId} and is_buffer = true and date >= app_today() order by date asc limit 1`,
  );
  if (!bufferDay) return;

  const [existingBlock] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.programDayId, bufferDay.id),
        eq(tasks.userId, ownerId),
        eq(tasks.type, "tekrar"),
        eq(tasks.title, "Tekrar Temizleme Bloğu"),
      ),
    );
  if (existingBlock) return;

  const [{ maxSort }] = await tx.execute<{ maxSort: number }>(
    sql`select coalesce(max(sort_order), 0)::int as "maxSort" from tasks where program_day_id = ${bufferDay.id} and user_id = ${ownerId}`,
  );

  await tx.insert(tasks).values({
    userId: ownerId,
    programDayId: bufferDay.id,
    type: "tekrar",
    title: "Tekrar Temizleme Bloğu",
    status: "bekliyor",
    sortOrder: maxSort + 1,
  });
}

/** Adım 6 — Gün mühürleme; `closed_at is null` koşuluyla idempotent. */
async function stepSealDay(tx: CronTx, ownerId: string, closingDate: string): Promise<void> {
  await tx
    .update(programDays)
    .set({ closedAt: sql`now()` })
    .where(
      and(
        eq(programDays.userId, ownerId),
        eq(programDays.date, closingDate),
        isNull(programDays.closedAt),
      ),
    );
}

/**
 * Gerçek cron rotasının çağırdığı tam koşu: dünü (app_today()-1) kapatan
 * 6 adımın tamamı (adım 5 — içgörü — Implementation Plan'a göre S4'e kadar
 * iskelet olarak bilinçli biçimde boş bırakılır).
 */
export async function runFullNightlyClosing(ownerId: string): Promise<void> {
  const today = await getAppTodayStr();
  const yesterday = addDaysToDateString(today, -1);

  await runStepSafely("devir", () => db.transaction((tx) => stepCarryOver(tx, ownerId, yesterday)));
  await runStepSafely("snapshot", () => db.transaction((tx) => stepSnapshot(tx, ownerId, yesterday)));
  await runStepSafely("hakimiyet", () => db.transaction((tx) => stepMastery(tx, ownerId)));
  await runStepSafely("sr-borcu", () => db.transaction((tx) => stepSrDebtBuffer(tx, ownerId)));
  // 5) İçgörü — iskelet (Implementation Plan: "S4'te doldurulur"). Bilinçli olarak boş.
  await runStepSafely("mühür", () => db.transaction((tx) => stepSealDay(tx, ownerId, yesterday)));
}

/**
 * Telafi (Bölüm 6.2/21.1, RT2-02): her sabah ilk sayfa yüklemesinde "dün
 * kapandı mı?" kontrolü yapar; yalnızca hafif adımları (devir, snapshot,
 * mühür) çalıştırır — ağır hakimiyet/SR-borcu adımları telafi kritik-
 * yolunda değildir (Implementation Plan S2, "yalnızca hafif adımları").
 */
export async function closeYesterdayIfNeeded(ownerId: string): Promise<void> {
  const today = await getAppTodayStr();
  const yesterday = addDaysToDateString(today, -1);

  const [day] = await db
    .select({ closedAt: programDays.closedAt })
    .from(programDays)
    .where(and(eq(programDays.userId, ownerId), eq(programDays.date, yesterday)));
  if (!day || day.closedAt !== null) return;

  await runStepSafely("telafi-devir", () => db.transaction((tx) => stepCarryOver(tx, ownerId, yesterday)));
  await runStepSafely("telafi-snapshot", () =>
    db.transaction((tx) => stepSnapshot(tx, ownerId, yesterday)),
  );
  await runStepSafely("telafi-mühür", () => db.transaction((tx) => stepSealDay(tx, ownerId, yesterday)));
}
