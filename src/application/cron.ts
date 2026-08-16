import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { RlsTx } from "@/db/rls-client";
import {
  insights,
  programDays,
  settings,
  srItems,
  studySessions,
  subjects,
  tasks,
  topics,
  userTopicProgress,
} from "@/db/schema";
import { decideTaskCarry, type TaskStatus, type TaskType } from "@/domain/carryover";
import {
  evaluateBehavioralRule,
  evaluateCarryBlockedRule,
  evaluateExamTrendRule,
  evaluateReviewBacklogRule,
  evaluateWeakTopicRule,
  evaluateWeightDeviationRule,
  getIsoWeekString,
  type InsightSignal,
  type ProgramPhase,
} from "@/domain/insight-rules";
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
 *
 * P1-A: `actions/cron.ts`'ten taşındı — davranış değişmedi. Route handler
 * (`app/api/cron/nightly/route.ts`) ve `app/(app)/layout.tsx` artık
 * doğrudan bu dosyayı import eder; `actions/cron.ts` adapter'ı kalkmıştır
 * (bu dosyanın kendisi zaten "use server"/Next.js içermiyordu — yalnızca
 * fiziksel konumu, katman kuralını netleştirmek için değişti).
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

async function runStepSafelyWithResult<T>(
  stepName: string,
  run: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    console.error(`[cron:nightly] "${stepName}" adımı başarısız oldu:`, err);
    return fallback;
  }
}

/**
 * Ders adı sözlüğü — içgörü metinleri için (adım 3 ve 5 arasında paylaşılan
 * salt-okunur veri). P1-B: `subjects` global katalog — kullanıcı filtresi
 * YOK, tüm dersler herkes için aynı.
 */
async function getSubjectNameMap(): Promise<Map<string, string>> {
  const rows = await db.select({ id: subjects.id, name: subjects.name }).from(subjects);
  return new Map(rows.map((s) => [s.id, s.name]));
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
 * Son-50-soru doğruluğu (tam-satır birikimi — en yeni `study_sessions`
 * kayıtları eklenir, toplam `question_count` ≥ 50 olunca durulur). Hem
 * hakimiyet adımı (3) hem de içgörü adımının R1 kuralı (5) tarafından
 * paylaşılır — aynı biriktirme mantığı iki kez yazılmaz (DRY).
 *
 * P1-B: `topics` global katalog olduğundan `stepMastery` artık kataloğun
 * TAMAMI (bugün 104 konu) için bu hesabı yapıyor — konu başına ayrı sorgu
 * (N+1) her kullanıcı için ~104 ekstra round-trip demek olurdu. Bunun
 * yerine kullanıcının TÜM `study_sessions`'ı TEK sorguda çekilir ve
 * `topic_id`ye göre bellekte gruplanır; her konunun birikim mantığı
 * (sıra/durma koşulu) BİREBİR AYNI kalır — yalnızca ağ round-trip'i
 * batch'lenir (Bölüm 15 "N+1 query üretme" kısıtı).
 */
async function computeLast50AccuracyBatch(
  tx: CronTx,
  ownerId: string,
): Promise<Map<string, { accumulatedQuestions: number; last50AccuracyPct: number }>> {
  const sessions = await tx
    .select({
      topicId: studySessions.topicId,
      questionCount: studySessions.questionCount,
      correct: studySessions.correct,
    })
    .from(studySessions)
    .where(eq(studySessions.userId, ownerId))
    .orderBy(desc(studySessions.date), desc(studySessions.createdAt));

  const sessionsByTopic = new Map<string, { questionCount: number; correct: number }[]>();
  for (const row of sessions) {
    if (!row.topicId) continue;
    const list = sessionsByTopic.get(row.topicId) ?? [];
    list.push({ questionCount: row.questionCount, correct: row.correct ?? 0 });
    sessionsByTopic.set(row.topicId, list);
  }

  const result = new Map<string, { accumulatedQuestions: number; last50AccuracyPct: number }>();
  for (const [topicId, rows] of sessionsByTopic) {
    let accumulatedQuestions = 0;
    let accumulatedCorrect = 0;
    for (const row of rows) {
      if (accumulatedQuestions >= 50) break;
      accumulatedQuestions += row.questionCount;
      accumulatedCorrect += row.correct;
    }
    const last50AccuracyPct =
      accumulatedQuestions > 0 ? (100 * accumulatedCorrect) / accumulatedQuestions : 0;
    result.set(topicId, { accumulatedQuestions, last50AccuracyPct });
  }
  return result;
}

/**
 * Adım 3 — Hakimiyet (Bölüm 3.3, ağır adım): her konu için son-50-soru
 * doğruluğu, SR seviye puanı (`sr.ts`) ve (henüz veri doğmadığı için hep
 * `null` olan, S3'te beslenecek) deneme bileşeniyle `mastery.ts` (S2-A)
 * çağrılır.
 *
 * R1 (zayıf konu) sinyali **aynı döngüde** hesaplanıp döndürülür (adım 5'e
 * aktarılır) — `computeLast50Accuracy` konu başına zaten bir ağ round-trip'i
 * gerektirdiğinden, adım 5'in aynı veriyi ikinci bir konu döngüsüyle yeniden
 * sorgulaması performans açısından gereksizdir (S4-A). Bu, adımların DB'ye
 * yazma izolasyonunu bozmaz — her adım hâlâ kendi transaction'ında yazar;
 * yalnızca zaten okunmuş salt-okunur bir değer bellek içinde taşınır.
 */
async function stepMastery(
  tx: CronTx,
  ownerId: string,
  isoWeek: string,
  subjectNameById: Map<string, string>,
): Promise<InsightSignal[]> {
  // P1-B: `topics` global katalog — kullanıcı filtresi YOK, her kullanıcı
  // kataloğun TAMAMI için hakimiyet hesaplar (çoğu konu için henüz veri
  // yoksa last50AccuracyPct=0/srLevelScore=0 üretir, bu da mastery=0 —
  // Bölüm 3.3 formülünün zaten doğal olarak ele aldığı "veri yok" durumu).
  const allTopics = await tx.select({ id: topics.id, name: topics.name, subjectId: topics.subjectId }).from(topics);

  // Konu-başına sorgu yerine (N+1) iki toplu sorgu: tüm study_sessions
  // (yukarıda) ve tüm aktif "konu" sr_items'lar (aşağıda) — Bölüm 15.
  const activeKonuSrItems = await tx
    .select({ topicId: srItems.topicId, currentStep: srItems.currentStep, status: srItems.status })
    .from(srItems)
    .where(and(eq(srItems.userId, ownerId), eq(srItems.refType, "konu")));
  const srItemByTopic = new Map(activeKonuSrItems.map((s) => [s.topicId as string, s]));

  const accuracyByTopic = await computeLast50AccuracyBatch(tx, ownerId);

  const r1Signals: InsightSignal[] = [];

  for (const topic of allTopics) {
    const { accumulatedQuestions, last50AccuracyPct } = accuracyByTopic.get(topic.id) ?? {
      accumulatedQuestions: 0,
      last50AccuracyPct: 0,
    };

    const srItem = srItemByTopic.get(topic.id);
    const srLevelScore = srItem
      ? srStepToLevelScore(srItem.currentStep as SrStep, srItem.status as SrItemStatus)
      : 0;

    const { score, components } = calculateMasteryScore({
      last50AccuracyPct,
      srLevelScore,
      examNormPerf: null,
    });

    // `isCompleted` BİLEREK `set`e dahil edilmez — bu upsert yalnızca
    // hakimiyet alanlarının sahibidir; tamamlanma durumu yalnızca
    // `setTopicCompletedCore`'un (application/topics.ts) sorumluluğundadır.
    // Satır yoksa (lazy-create) INSERT edilir, `isCompleted` şema
    // varsayılanı (false) ile kalır.
    await tx
      .insert(userTopicProgress)
      .values({ userId: ownerId, topicId: topic.id, masteryScore: score, masteryComponents: components })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: { masteryScore: score, masteryComponents: components },
      });

    const r1Signal = evaluateWeakTopicRule({
      subjectId: topic.subjectId,
      subjectName: subjectNameById.get(topic.subjectId) ?? "Ders",
      topicId: topic.id,
      topicName: topic.name,
      accumulatedQuestions,
      last50AccuracyPct,
      isoWeek,
    });
    if (r1Signal) r1Signals.push(r1Signal);
  }

  return r1Signals;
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

/**
 * Adım 5 — İçgörü (Bölüm 22, R1–R8; R6 hariç — bkz. `domain/insight-rules.ts`
 * dosya başı notu; R7 asla 'kritik' üretmez — aynı yerde gerekçeli). Her
 * kural saf bir değerlendiricidir (`domain/insight-rules.ts`); bu fonksiyon
 * yalnızca veriyi toplar, kuralları çağırır ve sonucu `insights` tablosuyla
 * uzlaştırır (orkestrasyon):
 *   1) O anki tetiklenen sinyal kümesini hesapla (R1 adım 3'ten hazır gelir;
 *      R2,R3,R4,R5,R7,R8 burada hesaplanır).
 *   2) Aktif (`status='aktif'`) içgörülerden, artık tetiklenen kümede
 *      `dedupe_key`'i olmayanları `cozuldu` yap ("koşul kalkınca çözülür").
 *   3) Tetiklenen her sinyal için, aynı `dedupe_key`'e sahip herhangi bir
 *      satır (hangi durumda olursa olsun) yoksa yeni `insights` satırı ekle
 *      (`unique(user_id, dedupe_key)` — RT2 tekrar-üretim engeli).
 */
async function stepInsights(
  tx: CronTx,
  ownerId: string,
  todayStr: string,
  subjectNameById: Map<string, string>,
  r1Signals: InsightSignal[],
): Promise<void> {
  const isoWeek = getIsoWeekString(new Date(`${todayStr}T00:00:00Z`));
  const signals: InsightSignal[] = [...r1Signals];

  // R2/R3 — derste son 3 genel_deneme neti ardışık düşüş/yükseliş.
  const examNetRows = await tx.execute<{ subjectId: string; net: number; examId: string }>(sql`
    select esr.subject_id as "subjectId", esr.net::float as "net", e.id as "examId"
    from exam_subject_results esr
    join exams e on e.id = esr.exam_id
    where esr.user_id = ${ownerId} and e.type = 'genel_deneme'
    order by e.date desc, e.created_at desc
  `);
  const examNetsBySubject = new Map<string, { net: number; examId: string }[]>();
  for (const row of examNetRows) {
    const list = examNetsBySubject.get(row.subjectId) ?? [];
    list.push({ net: row.net, examId: row.examId });
    examNetsBySubject.set(row.subjectId, list);
  }
  for (const [subjectId, rows] of examNetsBySubject) {
    if (rows.length < 3) continue;
    const latestThree = rows.slice(0, 3); // en yeniden en eskiye
    const chronological = [...latestThree].reverse().map((r) => r.net); // eskiden yeniye
    const signal = evaluateExamTrendRule({
      subjectId,
      subjectName: subjectNameById.get(subjectId) ?? "Ders",
      lastThreeNetsChronological: chronological,
      latestExamId: latestThree[0].examId,
    });
    if (signal) signals.push(signal);
  }

  // R4 — tekrar birikimi (vadesi geçmiş aktif SR maddesi > 10, Bölüm 22 sabit eşiği).
  const [{ overdue }] = await tx.execute<{ overdue: number }>(
    sql`select count(*)::int as overdue from sr_items where user_id = ${ownerId} and status = 'aktif' and next_review_date < app_today()`,
  );
  const r4Signal = evaluateReviewBacklogRule({ overdueCount: overdue, isoWeek });
  if (r4Signal) signals.push(r4Signal);

  // R5 — davranışsal (son 14 gün yanlışlarında tek neden ≥ %50, min 8).
  const reasonRows = await tx.execute<{ subjectId: string; reason: string; count: number }>(sql`
    select subject_id as "subjectId", mistake_reason as "reason", count(*)::int as "count"
    from wrong_answers
    where user_id = ${ownerId} and created_at >= (app_today() - 14)::timestamptz
    group by subject_id, mistake_reason
  `);
  const reasonCountsBySubject = new Map<string, Record<string, number>>();
  for (const row of reasonRows) {
    const counts = reasonCountsBySubject.get(row.subjectId) ?? {};
    counts[row.reason] = row.count;
    reasonCountsBySubject.set(row.subjectId, counts);
  }
  for (const [subjectId, reasonCounts] of reasonCountsBySubject) {
    const signal = evaluateBehavioralRule({
      subjectId,
      subjectName: subjectNameById.get(subjectId) ?? "Ders",
      reasonCounts,
      isoWeek,
    });
    if (signal) signals.push(signal);
  }

  // R7 — ağırlık sapması (kümülatif plan hedefi vs çalışma payı, faz-farkında; Bölüm 3.1/6.4/RT2-08).
  const [todayDay] = await tx
    .select({ phase: programDays.phase })
    .from(programDays)
    .where(and(eq(programDays.userId, ownerId), eq(programDays.date, todayStr)));
  if (todayDay) {
    const cumulativeTargetRows = await tx.execute<{ subjectId: string; target: number }>(sql`
      select t.subject_id as "subjectId", coalesce(sum(t.target_questions), 0)::int as "target"
      from tasks t
      join program_days p on p.id = t.program_day_id
      where t.user_id = ${ownerId} and t.type = 'soru_cozumu' and p.date <= ${todayStr}
      group by t.subject_id
    `);
    const actualRows = await tx.execute<{ subjectId: string; total: number }>(sql`
      select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "total"
      from study_sessions where user_id = ${ownerId} group by subject_id
    `);
    const totalTarget = cumulativeTargetRows.reduce((sum, r) => sum + r.target, 0);
    const totalActual = actualRows.reduce((sum, r) => sum + r.total, 0);

    if (totalTarget > 0 && totalActual > 0) {
      const targetBySubject = new Map(cumulativeTargetRows.map((r) => [r.subjectId, r.target]));
      const actualBySubject = new Map(actualRows.map((r) => [r.subjectId, r.total]));
      const subjectIds = new Set([...targetBySubject.keys(), ...actualBySubject.keys()]);

      for (const subjectId of subjectIds) {
        const target = targetBySubject.get(subjectId) ?? 0;
        const actual = actualBySubject.get(subjectId) ?? 0;
        const signal = evaluateWeightDeviationRule({
          subjectId,
          subjectName: subjectNameById.get(subjectId) ?? "Ders",
          cumulativeTargetSharePct: (100 * target) / totalTarget,
          actualSharePct: (100 * actual) / totalActual,
          phase: todayDay.phase as ProgramPhase,
          isoWeek,
        });
        if (signal) signals.push(signal);
      }
    }
  }

  // R8 — devir tıkanması (görev carry_count>=2 iken hâlâ bekliyor — decideTaskCarry'nin 'carry_blocked' kararı).
  const blockedCandidates = await tx
    .select({
      id: tasks.id,
      title: tasks.title,
      subjectId: tasks.subjectId,
      topicId: tasks.topicId,
      type: tasks.type,
      targetQuestions: tasks.targetQuestions,
      carryCount: tasks.carryCount,
    })
    .from(tasks)
    .where(and(eq(tasks.userId, ownerId), eq(tasks.status, "bekliyor"), sql`${tasks.carryCount} >= 2`));

  for (const task of blockedCandidates) {
    let completedQuestions = 0;
    if (task.type === "soru_cozumu" && task.targetQuestions !== null) {
      const [{ sum }] = await tx.execute<{ sum: number }>(
        sql`select coalesce(sum(question_count), 0)::int as sum from study_sessions where task_id = ${task.id} and user_id = ${ownerId}`,
      );
      completedQuestions = sum;
    }

    const decision = decideTaskCarry({
      status: "bekliyor",
      type: task.type as TaskType,
      carryCount: task.carryCount,
      targetQuestions: task.targetQuestions,
      completedQuestions,
    });

    if (decision.action === "carry_blocked") {
      signals.push(
        evaluateCarryBlockedRule({
          taskId: task.id,
          taskTitle: task.title,
          subjectId: task.subjectId,
          topicId: task.topicId,
        }),
      );
    }
  }

  // Uzlaştırma: koşul kalkınca çözülür, yeni sinyal için (dedupe ile) ekle.
  const activeInsights = await tx
    .select({ id: insights.id, dedupeKey: insights.dedupeKey })
    .from(insights)
    .where(and(eq(insights.userId, ownerId), eq(insights.status, "aktif")));
  const triggeredDedupeKeys = new Set(signals.map((s) => s.dedupeKey));

  for (const active of activeInsights) {
    if (!triggeredDedupeKeys.has(active.dedupeKey)) {
      await tx.update(insights).set({ status: "cozuldu" }).where(eq(insights.id, active.id));
    }
  }

  // `onConflictDoNothing` (unique(user_id, dedupe_key)) tek sorguda hem
  // varlık kontrolü hem ekleme yapar: check-then-insert'teki TOCTOU
  // penceresini (iki eşzamanlı cron koşusu aynı anda tetiklenirse) ortadan
  // kaldırır ve gereksiz ikinci round-trip'i düşürür.
  for (const signal of signals) {
    await tx
      .insert(insights)
      .values({
        userId: ownerId,
        type: signal.type,
        severity: signal.severity,
        title: signal.title,
        body: signal.body,
        subjectId: signal.subjectId,
        topicId: signal.topicId,
        ruleKey: signal.ruleKey,
        dedupeKey: signal.dedupeKey,
      })
      .onConflictDoNothing({ target: [insights.userId, insights.dedupeKey] });
  }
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
 * 6 adımın tamamı. Adım 5 (içgörü) S4-A'da doldurulmuştur ve "bugün"
 * (`today`) bağlamında çalışır (R7'nin kümülatif plan hedefi ve tüm
 * `isoWeek` dedupe anahtarları "bugüne kadar" ölçülür — Bölüm 3.1/6.4).
 */
export async function runFullNightlyClosing(ownerId: string): Promise<void> {
  const today = await getAppTodayStr();
  const yesterday = addDaysToDateString(today, -1);
  const isoWeek = getIsoWeekString(new Date(`${today}T00:00:00Z`));
  const subjectNameById = await getSubjectNameMap();

  await runStepSafely("devir", () => db.transaction((tx) => stepCarryOver(tx, ownerId, yesterday)));
  await runStepSafely("snapshot", () => db.transaction((tx) => stepSnapshot(tx, ownerId, yesterday)));
  const r1Signals = await runStepSafelyWithResult(
    "hakimiyet",
    () => db.transaction((tx) => stepMastery(tx, ownerId, isoWeek, subjectNameById)),
    [] as InsightSignal[],
  );
  await runStepSafely("sr-borcu", () => db.transaction((tx) => stepSrDebtBuffer(tx, ownerId)));
  await runStepSafely("icgoru", () =>
    db.transaction((tx) => stepInsights(tx, ownerId, today, subjectNameById, r1Signals)),
  );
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
