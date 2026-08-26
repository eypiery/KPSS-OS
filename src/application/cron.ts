import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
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
 * commit edilmiş sonuçlarını geri almaz) ve `runStepSafely`/`runStepSafely-
 * WithStatus`/`runStepSafelyCapture` ile sarmalanır (Bölüm 23.3: "bir
 * adımın hatası diğerlerini durdurmaz").
 *
 * P1-G — çok-kullanıcılı bounded/fair nightly closing. İki bağımsız akış:
 *   1) `closeSingleDay(ownerId, closingDate)` — devir/snapshot/mühür,
 *      GATED seal (carryoverOk && snapshotOk → seal; aksi halde
 *      `closed_at` NULL kalır ve iş kalemi doğal olarak yeniden seçilir).
 *      `getPendingWorkItems` ile fair/bounded şekilde backlog'tan seçilir.
 *   2) `refreshUserState(ownerId)` — hakimiyet (R9: yalnız dirty konular)
 *      + SR-borcu + içgörü; backlog'tan BAĞIMSIZ, `settings.user_id`
 *      SSoT'sinden TÜM aktif kullanıcılar için her invocation'da bir kez
 *      çağrılır (programı bitmiş kullanıcı da refresh almaya devam eder).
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

/**
 * P1-G — eski `runStepSafely`'nin (void/swallow) yerini aldı: critical
 * seal-gating bir adımın GERÇEKTEN başarılı olup olmadığını bilmek
 * zorundadır (`closed_at` bu bilgi olmadan mühürlenemez). Aynı yutma/
 * loglama davranışını korur, ek olarak başarı/başarısızlığı boolean olarak
 * yüzeye çıkarır.
 */
async function runStepSafelyWithStatus(stepName: string, run: () => Promise<void>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (err) {
    console.error(`[cron:nightly] "${stepName}" adımı başarısız oldu:`, err);
    return false;
  }
}

/** `runStepSafelyWithStatus` + değer — `refreshUserState`'in `stepMastery` sonucunu (signals/evaluatedTopicIds) hem güvenli hem gözlemlenebilir almak için. */
async function runStepSafelyCapture<T>(
  stepName: string,
  run: () => Promise<T>,
  fallback: T,
): Promise<{ ok: boolean; value: T }> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    console.error(`[cron:nightly] "${stepName}" adımı başarısız oldu:`, err);
    return { ok: false, value: fallback };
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

  // P4-PERF-A: eskiden `soru_cozumu` tipli her pending task için AYRI bir
  // `sum(question_count)` sorgusu çalışıyordu (N+1). Artık ilgili task
  // id'lerinin tamamı için TEK, `group by task_id` sorgusu — sonuç bir
  // Map'e toplanıp döngü içinde saf bellek okuması olarak kullanılır.
  const soruCozumuTaskIds = pending
    .filter((task) => task.type === "soru_cozumu" && task.targetQuestions !== null)
    .map((task) => task.id);
  const completedByTaskId = new Map<string, number>();
  if (soruCozumuTaskIds.length > 0) {
    // `sql` template array interpolation binds as a positional tuple
    // ($1, $2, ...), not a `uuid[]` — invalid on the right side of `= any()`
    // (Postgres 42809). `inArray` generates a proper parameterized
    // `IN (...)` predicate instead, keeping this a single grouped query.
    const sums = await tx
      .select({
        taskId: studySessions.taskId,
        sum: sql<number>`coalesce(sum(${studySessions.questionCount}), 0)::int`,
      })
      .from(studySessions)
      .where(and(inArray(studySessions.taskId, soruCozumuTaskIds), eq(studySessions.userId, ownerId)))
      .groupBy(studySessions.taskId);
    for (const row of sums) {
      if (row.taskId) completedByTaskId.set(row.taskId, row.sum);
    }
  }

  const carriedTaskIds: string[] = [];
  const carriedInserts: (typeof tasks.$inferInsert)[] = [];
  for (const task of pending) {
    const completedQuestions = completedByTaskId.get(task.id) ?? 0;

    const decision = decideTaskCarry({
      status: task.status as TaskStatus,
      type: task.type as TaskType,
      carryCount: task.carryCount,
      targetQuestions: task.targetQuestions,
      completedQuestions,
    });

    if (decision.action !== "carry") continue;

    carriedTaskIds.push(task.id);
    carriedInserts.push({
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
  }

  // P4-PERF-A: N ayrı INSERT+UPDATE çifti yerine tek toplu INSERT + tek
  // `inArray` UPDATE (program.ts'teki aynı devredilmiş-görev-taşıma
  // deseniyle tutarlı).
  if (carriedInserts.length > 0) {
    await tx.insert(tasks).values(carriedInserts);
    await tx.update(tasks).set({ status: "devredildi" }).where(inArray(tasks.id, carriedTaskIds));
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
 * P1-G (R9): kullanıcının TÜM `study_sessions` geçmişi artık ÇEKİLMEZ —
 * yalnızca `topicIds` (bu gecenin dirty-topic adayları) ile sınırlanır.
 * Birikim algoritmasının kendisi (sıra/durma koşulu, per-topic last-50)
 * DEĞİŞMEDİ — yalnızca ağ round-trip'i candidate kümesine daraltıldı.
 */
async function computeLast50AccuracyBatch(
  tx: CronTx,
  ownerId: string,
  topicIds: string[],
): Promise<Map<string, { accumulatedQuestions: number; last50AccuracyPct: number }>> {
  if (topicIds.length === 0) return new Map();

  const sessions = await tx
    .select({
      topicId: studySessions.topicId,
      questionCount: studySessions.questionCount,
      correct: studySessions.correct,
    })
    .from(studySessions)
    .where(and(eq(studySessions.userId, ownerId), inArray(studySessions.topicId, topicIds)))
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

/** `getDirtyTopicIds`'in döndürdüğü, her dirty konu için CAS yazımına yetecek gözlem. */
type DirtyTopicCandidate = { rowExists: boolean; observedVersion: number | null };

/**
 * P1-G Exit Gate #2 (concurrency hardening) — dirty tespiti artık İKİ
 * BASİT, birbirini dışlayan kaynağa dayanıyor; eski timestamp-karşılaştırmalı
 * versiyon (`study_sessions.updated_at > mastery_calculated_at` vb.) TAMAMEN
 * kaldırıldı — iki farklı transaction'ın DB saatini karşılaştırmak, uzun
 * süren bir input transaction'ı için yanlış sonuç üretebiliyordu (kanıtlanan
 * correctness açığı, final rapor "Why Timestamp Watermark Is Insufficient").
 *
 *   A) Satır VAR, `mastery_calculated_at IS NULL` → dirty. Bu artık HER
 *      input-mutasyonu (0028'in `invalidate_topic_mastery()` trigger'ları:
 *      study_sessions/sr_items INSERT/UPDATE/DELETE) tarafından GARANTİ
 *      edilen tek sinyal — `mastery_input_version` de birlikte döner (CAS
 *      yazımı için).
 *   B) Satır YOK ama mastery girdisi (study_sessions veya aktif "konu"
 *      sr_items) VAR → dirty, `observedVersion=null` (INSERT...ON CONFLICT
 *      DO NOTHING yazımı için — bkz. `stepMastery`). Bu dal 0028 sonrası
 *      yalnızca TARİHİ (migration öncesi) veya trigger'ın henüz hiç
 *      tetiklenmediği (yeni fonksiyonun UYGULANMASINDAN önceki) satırları
 *      kapsar; GELECEKTEKİ her input mutasyonu artık trigger'lar aracılığıyla
 *      satırı zaten yaratacağından bu dal yapısal olarak küçülür.
 *
 * `topics`/`study_sessions`/`sr_items` üzerinde ağır bir okuma YAPILMAZ —
 * kullanıcının kendi (küçük, index'li) girdi kümesiyle sınırlı.
 */
async function getDirtyTopicIds(tx: CronTx, ownerId: string): Promise<Map<string, DirtyTopicCandidate>> {
  const rows = await tx.execute<{ topicId: string; rowExists: boolean; observedVersion: number | null }>(sql`
    select topic_id as "topicId", true as "rowExists", mastery_input_version as "observedVersion"
    from user_topic_progress
    where user_id = ${ownerId} and mastery_calculated_at is null

    union all

    select t.topic_id as "topicId", false as "rowExists", null as "observedVersion"
    from (
      select topic_id from study_sessions where user_id = ${ownerId} and topic_id is not null
      union
      select topic_id from sr_items where user_id = ${ownerId} and ref_type = 'konu' and topic_id is not null
    ) t
    left join user_topic_progress utp on utp.user_id = ${ownerId} and utp.topic_id = t.topic_id
    where utp.topic_id is null
  `);
  return new Map(rows.map((r) => [r.topicId, { rowExists: r.rowExists, observedVersion: r.observedVersion }]));
}

/**
 * Adım 3 — Hakimiyet (Bölüm 3.3, P1-G'de "dirty-first" — bkz.
 * `getDirtyTopicIds`): önce HANGİ konuların gerçekten yeniden hesaplanması
 * gerektiği belirlenir, ancak SONRA (Bölüm 15 "N+1 query üretme" kısıtı
 * korunarak) o adaylar için son-50-soru doğruluğu, SR seviye puanı
 * (`sr.ts`) ve (henüz veri doğmadığı için hep `null` olan, S3'te
 * beslenecek) deneme bileşeniyle `mastery.ts` (S2-A) çağrılır. Dirty aday
 * yoksa (fresh/durgun kullanıcı) fonksiyon hiçbir `topics`/`study_sessions`/
 * `sr_items` satırı okumadan hızlı no-op döner.
 *
 * R1 (zayıf konu) sinyali yalnız BU GECE değerlendirilen (dirty) konular
 * için üretilir — `evaluatedTopicIds` `stepInsights`'a aktarılır ki
 * reconcile adımı, değerlendirilmemiş bir konunun hâlâ geçerli olabilecek
 * aktif R1 içgörüsünü yanlışlıkla "cozuldu" yapmasın (audit bulgusu).
 *
 * P1-G Exit Gate #2 — yazım artık optimistic-concurrency (CAS) korumalı,
 * İKİ AYRI batch statement'a bölünür (final rapor "Existing-Row CAS"/
 * "No-Row CAS"):
 *   - Satırı ZATEN VAR olan konular: `ON CONFLICT DO UPDATE ... WHERE
 *     mastery_input_version = <okunan değer>` — arada bir invalidation
 *     olduysa (NULL→NULL dahil, versiyon HER ZAMAN artar) stale yazım
 *     0-satır olur, `mastery_input_version`'ın KENDİSİ asla değiştirilmez
 *     (yalnızca input mutasyonları artırır).
 *   - Satırı YOK olan konular: `ON CONFLICT DO NOTHING` — araya bir
 *     invalidation trigger'ı girip satırı ÖNCEDEN yarattıysa (dirty/NULL
 *     durumda), mastery'nin stale yazımı sessizce atlanır, satır dirty
 *     kalır.
 * `mastery_calculated_at` artık DB-taraflı `transaction_timestamp()` (JS
 * `new Date()` DEĞİL) — ama bu yalnızca metadata, dirty-correctness
 * `mastery_input_version`'a dayanıyor (final rapor "DB Watermark'ın Yeni
 * Rolü").
 */
/** Yalnızca testler için — `processWorkItems`'ın `closeFn` enjeksiyonuyla aynı desen (bkz. cron-work-items.test.ts). Production'da her zaman `undefined`, davranışı değiştirmez. */
export type StepMasteryHooks = { afterReads?: () => Promise<void> };

async function stepMastery(
  tx: CronTx,
  ownerId: string,
  isoWeek: string,
  subjectNameById: Map<string, string>,
  hooks?: StepMasteryHooks,
): Promise<{ signals: InsightSignal[]; evaluatedTopicIds: Set<string> }> {
  const dirtyTopics = await getDirtyTopicIds(tx, ownerId);
  if (dirtyTopics.size === 0) {
    return { signals: [], evaluatedTopicIds: new Set() };
  }
  const topicIdList = [...dirtyTopics.keys()];
  const evaluatedTopicIds = new Set(topicIdList);

  const candidateTopics = await tx
    .select({ id: topics.id, name: topics.name, subjectId: topics.subjectId })
    .from(topics)
    .where(inArray(topics.id, topicIdList));

  // Konu-başına sorgu yerine (N+1) iki toplu sorgu, candidate kümesine
  // daraltılmış: tüm ilgili study_sessions (yukarıda) ve tüm ilgili "konu"
  // sr_items'lar (aşağıda) — Bölüm 15. Mastery HESAPLAMASI mevcut
  // semantiğini korur: TÜM statüler okunur (yalnız dirty-SIGNAL sorgusu,
  // getDirtyTopicIds, status-bağımsızdır — ayrı kaygı, bkz. o fonksiyonun
  // dosya başı notu).
  const activeKonuSrItems = await tx
    .select({ topicId: srItems.topicId, currentStep: srItems.currentStep, status: srItems.status })
    .from(srItems)
    .where(
      and(eq(srItems.userId, ownerId), eq(srItems.refType, "konu"), inArray(srItems.topicId, topicIdList)),
    );
  const srItemByTopic = new Map(activeKonuSrItems.map((s) => [s.topicId as string, s]));

  const accuracyByTopic = await computeLast50AccuracyBatch(tx, ownerId, topicIdList);

  // DB-taraflı watermark (JS `new Date()` DEĞİL) — yalnızca metadata,
  // dirty/CAS correctness'ı `mastery_input_version`'a dayanıyor (yukarıdaki
  // fonksiyon yorumu). `tx.execute()` ham `sql` sorgusu postgres.js'in
  // otomatik `timestamptz` tip ayrıştırmasından GEÇMEYEBİLİR (bir Drizzle
  // kolonunun kendi `mapFromDriverValue`'sü yok) — canlıda ampirik olarak
  // doğrulandı: `watermark` string olarak geliyor, `new Date()`'e sarmadan
  // Drizzle'ın `PgTimestamp.mapToDriverValue`'suna geçirilince
  // "value.toISOString is not a function" ile patlıyordu.
  const [{ watermark: watermarkRaw }] = await tx.execute<{ watermark: string }>(
    sql`select transaction_timestamp() as watermark`,
  );
  const watermark = new Date(watermarkRaw);

  // Testler için deterministik race-zorlama noktası — okumalar TAMAMEN
  // bitti, yazımlar HENÜZ başlamadı. Production'da `hooks` hiç geçilmez.
  await hooks?.afterReads?.();

  const r1Signals: InsightSignal[] = [];
  const existingRows: (typeof userTopicProgress.$inferInsert)[] = [];
  const newRows: (typeof userTopicProgress.$inferInsert)[] = [];

  for (const topic of candidateTopics) {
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

    const candidate = dirtyTopics.get(topic.id);
    // `isCompleted` BİLEREK `values`/`set`e dahil edilmez — bu upsert
    // yalnızca hakimiyet alanlarının sahibidir; tamamlanma durumu yalnızca
    // `setTopicCompletedCore`'un (application/topics.ts) sorumluluğundadır
    // (o da simetrik olarak `masteryCalculatedAt`'a hiç dokunmaz).
    const row = {
      userId: ownerId,
      topicId: topic.id,
      masteryScore: score,
      masteryComponents: components,
      masteryCalculatedAt: watermark,
      // `rowExists` durumunda: SET listesine HİÇ dahil edilmeyen bu alan
      // yalnızca `excluded.mastery_input_version` üzerinden CAS koşulunda
      // okunur (aşağıdaki `setWhere`) — gerçek stored değeri asla değiştirmez.
      // `rowExists=false` durumunda: taze satırın başlangıç versiyonu (0) —
      // bir invalidation trigger'ı araya girip satırı ÖNCEDEN yarattıysa
      // (version=1, dirty), `onConflictDoNothing` bu yazımı zaten atlar.
      masteryInputVersion: candidate?.rowExists ? (candidate.observedVersion ?? 0) : 0,
    };
    if (candidate?.rowExists) {
      existingRows.push(row);
    } else {
      newRows.push(row);
    }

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

  if (existingRows.length > 0) {
    await tx
      .insert(userTopicProgress)
      .values(existingRows)
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: {
          masteryScore: sql`excluded.mastery_score`,
          masteryComponents: sql`excluded.mastery_components`,
          masteryCalculatedAt: sql`excluded.mastery_calculated_at`,
        },
        setWhere: sql`${userTopicProgress.masteryInputVersion} = excluded.mastery_input_version`,
      });
  }
  if (newRows.length > 0) {
    await tx
      .insert(userTopicProgress)
      .values(newRows)
      .onConflictDoNothing({ target: [userTopicProgress.userId, userTopicProgress.topicId] });
  }

  return { signals: r1Signals, evaluatedTopicIds };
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

  // P1-G Exit Gate #2 — check+insert deseni tek başına duplicate "Tekrar
  // Temizleme Bloğu" riski taşıyordu (mevcut tek koruma, `tasks_initial_
  // uniqueness`, provisioning için var — stepSrDebtBuffer'a yalnız tesadüfi/
  // zamana-bağlı koruma sağlıyordu, final rapor "SR Debt Duplicate Fix").
  // Bu fonksiyonun TAMAMI zaten TEK `db.transaction()` içinde (closeSingleDay/
  // refreshUserState'in 6-transaction'a yayılan advisory-lock sorunundan
  // FARKLI, xact-scope burada tam güvenli) — kilit commit/rollback'te
  // otomatik serbest kalır.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${"sr-debt-buffer:" + ownerId + ":" + bufferDay.id}, 0))`,
  );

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
 *      `dedupe_key`'i olmayanları `cozuldu` yap ("koşul kalkınca çözülür")
 *      — R9 İSTİSNASI: R1 yalnızca `evaluatedTopicIds` (bu gece dirty
 *      sayılıp gerçekten değerlendirilen konular) içinse bu kurala tabidir;
 *      değerlendirilmeyen bir konunun aktif R1'i "artık tetiklenmiyor"
 *      sayılıp yanlışlıkla çözülmez — geçen değerlendirmesi hâlâ geçerli
 *      kabul edilir (audit bulgusu, P1-G).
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
  evaluatedTopicIds: Set<string>,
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
    .select({ id: insights.id, dedupeKey: insights.dedupeKey, ruleKey: insights.ruleKey, topicId: insights.topicId })
    .from(insights)
    .where(and(eq(insights.userId, ownerId), eq(insights.status, "aktif")));
  const triggeredDedupeKeys = new Set(signals.map((s) => s.dedupeKey));

  // P4-PERF-A: N ayrı koşullu UPDATE yerine, önce çözülecek id'ler biriktirilir,
  // sonra TEK `inArray` UPDATE ile yazılır.
  const idsToResolve: string[] = [];
  for (const active of activeInsights) {
    // R9 istisnası (yukarıdaki dosya başı notu) — R1 yalnızca bu gece
    // gerçekten değerlendirilen (dirty) bir konuya aitse reconcile'a tabi.
    if (active.ruleKey === "R1" && active.topicId && !evaluatedTopicIds.has(active.topicId)) continue;

    if (!triggeredDedupeKeys.has(active.dedupeKey)) {
      idsToResolve.push(active.id);
    }
  }
  if (idsToResolve.length > 0) {
    await tx.update(insights).set({ status: "cozuldu" }).where(inArray(insights.id, idsToResolve));
  }

  // `onConflictDoNothing` (unique(user_id, dedupe_key)) tek sorguda hem
  // varlık kontrolü hem ekleme yapar: check-then-insert'teki TOCTOU
  // penceresini (iki eşzamanlı cron koşusu aynı anda tetiklenirse) ortadan
  // kaldırır ve gereksiz ikinci round-trip'i düşürür. P4-PERF-A: N ayrı
  // INSERT yerine tek çok-satırlı INSERT — `onConflictDoNothing` semantiği
  // (her satır kendi başına dedupe edilir) çok-satırlı INSERT'te de aynen korunur.
  if (signals.length > 0) {
    await tx
      .insert(insights)
      .values(
        signals.map((signal) => ({
          userId: ownerId,
          type: signal.type,
          severity: signal.severity,
          title: signal.title,
          body: signal.body,
          subjectId: signal.subjectId,
          topicId: signal.topicId,
          ruleKey: signal.ruleKey,
          dedupeKey: signal.dedupeKey,
        })),
      )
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

export type CloseDayResult = { status: "closed" | "not_closed" };

/**
 * P1-G — tek bir kapanış gününün TÜM "critical" adımları (devir, snapshot,
 * mühür), GATED seal ile. Correctness audit'in kanıtladığı gibi: `resnapshot
 * Day` (snapshot) `closingDate`'in kendi devir çıkışından (carryover-out)
 * BAĞIMSIZDIR (tasks_total/tasks_completed/tasks_carried hiçbiri closingDate'in
 * KENDİ devrinden etkilenmez — `tasks_carried` yalnız İÇERİ giren devirleri
 * sayar) — bu yüzden carryover FAIL olsa bile snapshot yine denenir. Ama
 * SADECE ikisi de (`carryoverOk && snapshotOk`) başarılıysa mühür basılır;
 * aksi halde `closed_at` NULL kalır ve `getPendingWorkItems` bu work item'ı
 * bir sonraki invocation'da doğal olarak yeniden seçer.
 *
 * Her adım kendi `db.transaction()`'ında kalır (RT2-06 step-izolasyonu
 * korunur — outer transaction YOK). Her adımın kendi idempotency guard'ı
 * (status filtresi / `closed_at is null` / `onConflictDoUpdate`) retry'ı
 * güvenli kılar: daha önce başarıyla commit olmuş bir adım ikinci
 * çağrıldığında no-op'tur.
 */
/**
 * Saf gating kararı (izole, DB'siz unit-test edilebilir) — `closeSingleDay`
 * bunu kullanır. Carryover/snapshot ikisi de OK değilse seal hiç
 * DENENMEZ (`sealOk` bu durumda anlamsızdır, `false` verilebilir).
 */
export function decideCloseDayStatus(
  carryOverOk: boolean,
  snapshotOk: boolean,
  sealOk: boolean,
): CloseDayResult["status"] {
  if (!carryOverOk || !snapshotOk) return "not_closed";
  return sealOk ? "closed" : "not_closed";
}

export async function closeSingleDay(ownerId: string, closingDate: string): Promise<CloseDayResult> {
  const carryOverOk = await runStepSafelyWithStatus("devir", () =>
    db.transaction((tx) => stepCarryOver(tx, ownerId, closingDate)),
  );
  const snapshotOk = await runStepSafelyWithStatus("snapshot", () =>
    db.transaction((tx) => stepSnapshot(tx, ownerId, closingDate)),
  );

  if (!carryOverOk || !snapshotOk) {
    return { status: decideCloseDayStatus(carryOverOk, snapshotOk, false) };
  }

  const sealOk = await runStepSafelyWithStatus("mühür", () =>
    db.transaction((tx) => stepSealDay(tx, ownerId, closingDate)),
  );
  return { status: decideCloseDayStatus(carryOverOk, snapshotOk, sealOk) };
}

/**
 * P1-G — hakimiyet (R9 dirty-set) + SR-borcu + içgörü. Backlog/work-item
 * durumundan BAĞIMSIZ: `today`/`isoWeek` bağlamında çalışır, `closingDate`
 * almaz. Kullanıcı başına invocation'da YALNIZCA BİR KEZ çağrılmalıdır
 * (backlog günü başına değil) — hem maliyeti sınırlar hem de
 * `stepSnapshot`'ın aksine bu 3 adımın `closingDate`'e değil `today`'e
 * bağlı olması nedeniyle günü tekrarlamanın hiçbir anlamı yoktur.
 *
 * Çağıran (`processRefreshCandidates`/`runFullNightlyClosing`) bu
 * fonksiyonu backlog'tan BAĞIMSIZ, bounded/fair scheduler'ın seçtiği
 * kullanıcılar için çağırır — programı bitmiş (artık pending closeSingleDay
 * work item'ı kalmamış) bir kullanıcı da refresh almaya devam etmelidir
 * (audit bulgusu — orijinal tek-kullanıcı cron bunu backlog'tan bağımsız
 * her gece koşulsuz yapıyordu).
 *
 * P1-G Exit Gate #3 — dönüş tipine `refreshDate` eklendi: bu, fonksiyonun
 * EN BAŞINDA okuduğu `app_today()` değeridir. Çağıran, başarı işaretini
 * (`settings.last_refresh_date`) YAZARKEN kendi ayrı bir `app_today()`
 * çağrısı YAPMAMALI — hesaplama D gününe aitken, yazım anında Europe/
 * Istanbul gece yarısı geçmişse (`app_today()` artık D+1) success marker'ın
 * yanlışlıkla D+1 olarak damgalanması riskini yapısal olarak eler (final
 * audit "Date-Boundary Preflight").
 */
export async function refreshUserState(
  ownerId: string,
  hooks?: StepMasteryHooks,
): Promise<{ ok: boolean; refreshDate: string }> {
  const today = await getAppTodayStr();
  const isoWeek = getIsoWeekString(new Date(`${today}T00:00:00Z`));
  const subjectNameById = await getSubjectNameMap();

  const masteryResult = await runStepSafelyCapture(
    "hakimiyet",
    () => db.transaction((tx) => stepMastery(tx, ownerId, isoWeek, subjectNameById, hooks)),
    { signals: [] as InsightSignal[], evaluatedTopicIds: new Set<string>() },
  );

  const srDebtOk = await runStepSafelyWithStatus("sr-borcu", () =>
    db.transaction((tx) => stepSrDebtBuffer(tx, ownerId)),
  );

  const insightsOk = await runStepSafelyWithStatus("icgoru", () =>
    db.transaction((tx) =>
      stepInsights(
        tx,
        ownerId,
        today,
        subjectNameById,
        masteryResult.value.signals,
        masteryResult.value.evaluatedTopicIds,
      ),
    ),
  );

  return { ok: masteryResult.ok && srDebtOk && insightsOk, refreshDate: today };
}

/**
 * P1-G — backlog fair/bounded scheduler. Work item = (user_id, closing
 * date). `rn <= perUserLimit` + `order by rn asc, closing_date asc`:
 * ÖNCE her kullanıcının EN ESKİ (rn=1) günü, SONRA ikinci günler — tek bir
 * ağır-backlog kullanıcı toplam batch bütçesini tüketip diğer kullanıcıları
 * aç bırakamaz (fairness). `perUserLimit=2` ile backlog yakınsaması: gecede
 * +1 yeni overdue gün, -2 kapanan gün → net -1/gece (P1-G correctness
 * audit'te kanıtlanan matematik).
 */
export type PendingWorkItem = { userId: string; closingDate: string };

export const PER_USER_CATCHUP_LIMIT = 2;

export async function getPendingWorkItems(
  perUserLimit: number,
  totalLimit: number,
): Promise<PendingWorkItem[]> {
  const rows = await db.execute<{ userId: string; closingDate: string }>(sql`
    with pending as (
      select user_id, date::text as closing_date,
        row_number() over (partition by user_id order by date asc) as rn
      from program_days
      where date < app_today() and closed_at is null
    )
    select user_id as "userId", closing_date as "closingDate"
    from pending
    where rn <= ${perUserLimit}
    order by rn asc, closing_date asc
    limit ${totalLimit}
  `);
  return rows;
}

export type WorkItemBatchResult = { closed: number; failed: number; skippedDependency: number };

/**
 * P1-G Faz 9 — work-item batch'ini sıralı işler; aynı kullanıcının bir
 * work item'ı `"not_closed"` dönerse (ör. carryover/snapshot fail), o
 * kullanıcının SONRAKİ (daha ileri tarihli) work item'ları bu invocation'da
 * ÇALIŞTIRILMAZ (`skippedDependency` — hiç denenmediği için `failed`
 * SAYILMAZ; audit'in kanıtladığı gibi D kapanmadan D+1'i işlemek D+1'in
 * devir muhasebesini kalıcı olarak bozabilir). Diğer kullanıcılar
 * etkilenmeden işlenmeye devam eder.
 *
 * `closeFn` parametresi test edilebilirlik için — varsayılan gerçek
 * `closeSingleDay`; testler saf, DB'siz bir stub enjekte edebilir.
 */
export async function processWorkItems(
  workItems: PendingWorkItem[],
  closeFn: (userId: string, closingDate: string) => Promise<CloseDayResult> = closeSingleDay,
): Promise<WorkItemBatchResult> {
  let closed = 0;
  let failed = 0;
  let skippedDependency = 0;
  const blockedUsers = new Set<string>();

  for (const item of workItems) {
    if (blockedUsers.has(item.userId)) {
      skippedDependency++;
      continue;
    }

    const result = await closeFn(item.userId, item.closingDate);
    if (result.status === "closed") {
      closed++;
    } else {
      failed++;
      blockedUsers.add(item.userId);
    }
  }

  return { closed, failed, skippedDependency };
}

/**
 * P1-G Exit Gate #3 — "Refresh Fan-Out Scaling". İki turluk read-only
 * design/correction audit'in sonucu (bkz. memory). Eski `getActiveUserIds()`
 * (`SELECT DISTINCT user_id FROM settings`, WHERE/LIMIT/ORDER YOK) N
 * arttıkça `maxDuration=60`'ı aşma riski taşıyordu (Phase1_Multiuser_
 * Migration_Plan.md Risk Register R3 — zaten "Orta, gecikme değil veri
 * kaybı" olarak kabul edilmiş bir risk) VE fairness'i olmayan bir sırayla
 * (Postgres'in DISTINCT için seçtiği index-scan sırası) çalışıyordu — bir
 * gün bounded hale getirilirse starvation üretirdi.
 *
 * Eligibility (WHERE — audit "Dirty User Must Be Eligible Same Day"):
 *   mastery_dirty (user_topic_progress.mastery_calculated_at IS NULL)
 *   OR sr_due (sr_items.status='aktif' AND next_review_date < app_today() —
 *     STRICT `<`, `stepSrDebtBuffer`/R4 ile birebir aynı operatör)
 *   OR daily_floor_due (last_refresh_date IS NULL OR < app_today())
 * Dirty/due, günlük floor'dan BAĞIMSIZDIR — bugün başarıyla refresh edilmiş
 * bir kullanıcı AYNI GÜN yeniden dirty olursa yine eligible'dır.
 *
 * Priority (reserved quota — audit "Priority-vs-Floor Starvation"):
 *   `priority_selected` (mastery_dirty OR sr_due) EN FAZLA `priorityLimit`
 *   satır alır — M kronik-dirty/failing kullanıcı `totalLimit`'i (hatta
 *   `priorityLimit`'i) aşsa bile, `remaining` (TÜM eligible − priority_
 *   selected, yalnız floor-only DEĞİL) HER ZAMAN en az `totalLimit −
 *   priorityLimit` kapasite alır — floor-only kullanıcıların sonsuza kadar
 *   aç kalması matematiksel olarak İMKANSIZ hale gelir.
 *
 * Fairness: `last_refresh_attempt_at ASC NULLS FIRST, user_id ASC` — HER
 * seçim sonrası (başarı/başarısızlık FARK ETMEKSİZİN) ilerler, bu yüzden
 * kronik-failing bir kullanıcı bir kez attempt edildikten sonra rotasyonun
 * arkasına geçer (bkz. `markRefreshAttempt`) — ayrı bir backoff/attempt-
 * count kolonu gerekmez (final audit "Failure Retry Without Backoff Column").
 *
 * Tek CTE, tek round-trip — N+1 YOK.
 */
export type RefreshCandidateLimits = { priorityLimit: number; totalLimit: number };

export async function getRefreshCandidates(limits: RefreshCandidateLimits): Promise<string[]> {
  const rows = await db.execute<{ userId: string }>(sql`
    with priority as (
      select user_id from user_topic_progress where mastery_calculated_at is null
      union
      select user_id from sr_items where status = 'aktif' and next_review_date < app_today()
    ),
    priority_selected as (
      select s.user_id, s.last_refresh_attempt_at
      from settings s
      join priority p on p.user_id = s.user_id
      order by s.last_refresh_attempt_at asc nulls first, s.user_id asc
      -- LEAST(priorityLimit, totalLimit): self-defending kontrat — çağıran
      -- priorityLimit > totalLimit geçse bile (ör. testlerde priority
      -- havuzunu bilerek geniş tutmak için) tek başına toplam sonucu
      -- totalLimit'in üzerine çıkaramaz (final implementation turu, canlı
      -- test'te yakalanan gerçek bug — bkz. final rapor).
      limit least(${limits.priorityLimit}::int, ${limits.totalLimit}::int)
    ),
    remaining as (
      select s.user_id
      from settings s
      where s.user_id not in (select user_id from priority_selected)
        and (
          exists (select 1 from priority p2 where p2.user_id = s.user_id)
          or s.last_refresh_date is null
          or s.last_refresh_date < app_today()
        )
      order by s.last_refresh_attempt_at asc nulls first, s.user_id asc
      limit greatest(${limits.totalLimit} - (select count(*)::int from priority_selected), 0)
    )
    select user_id as "userId" from priority_selected
    union all
    select user_id as "userId" from remaining
  `);
  return rows.map((r) => r.userId);
}

/**
 * Seçim SONRASI, `refreshUserState` BAŞLAMADAN ÖNCE, kendi ayrı/durable
 * statement'ı olarak yazılır (final audit "Attempt Write") — `refreshUserState`
 * sürerken process çökerse (serverless timeout) bu satır zaten commit
 * edilmiş olur: kullanıcı fairness rotasyonunda arkaya geçer (tekrar
 * tekelleşemez) ama `last_refresh_date` ilerlemediğinden eligible kalır —
 * kasıtlı, veri kaybı değil sınırlı gecikme (Risk Register R3 ile tutarlı).
 */
export async function markRefreshAttempt(userId: string): Promise<void> {
  await db.execute(sql`update settings set last_refresh_attempt_at = now() where user_id = ${userId}`);
}

/**
 * YALNIZCA `refreshUserState(...).ok === true` olduğunda çağrılır — `date`,
 * `refreshUserState`'in KENDİ döndürdüğü `refreshDate`'dir (route/cron'un
 * ayrı bir `app_today()` çağrısı DEĞİL — final audit "Date-Boundary
 * Preflight"). Failure yolunda bu fonksiyona HİÇ çağrı yapılmaz — başarı
 * state'i bir failure tarafından asla silinmez/gerilemez (write-path
 * izolasyonuyla kanıtlanır, CAS gerekmez — final audit "Concurrent
 * Invocation Safety").
 */
export async function markRefreshSuccess(userId: string, date: string): Promise<void> {
  await db.execute(sql`update settings set last_refresh_date = ${date} where user_id = ${userId}`);
}

/** Operasyonel ayar sabitleri — correctness'a bağlı DEĞİL (bkz. `TOTAL_BATCH_LIMIT` emsali). Canlı, non-destructive mikro-benchmark'tan (disposable Auth users, final audit "Benchmark Preflight" — clean/mastery-dirty/SR-due p50 1.2-1.9sn, p95 1.9sn, n=6) türetildi; muhafazakâr başlangıç, canlı trafikten gözlemlenip ayarlanmalı. */
export const REFRESH_BATCH_LIMIT = 25;
/** `REFRESH_BATCH_LIMIT`'in küçük bir alt kümesi (< toplam) — reserved quota, floor-only kullanıcıların starvation'ını YAPISAL olarak imkânsız kılar (final audit "Priority-vs-Floor Starvation"). */
export const REFRESH_PRIORITY_LIMIT = 15;
/**
 * `vitest.config.ts`'in kendi yorumunda zaten belgelenen gözlemlenen en
 * kötü tekil round-trip sıçraması (~15sn) + güvenlik payı — `maxDuration=60`
 * saniyenin TAMAMI tüketilmez (final audit "Time Budget"). Route'un EN
 * BAŞINDAN (`routeStartMs`) itibaren ölçülür, refresh loop'unun kendi
 * başlangıcından DEĞİL — close-backlog işleminin (workItems) ne kadar
 * bütçe tükettiği otomatik olarak hesaba katılır.
 */
export const REFRESH_SOFT_DEADLINE_MS = 45_000;

export type RefreshBatchResult = { attempted: number; succeeded: number; failed: number; skippedDeadline: number };

/** Yalnızca testler için — `processWorkItems`'ın `closeFn` enjeksiyonuyla aynı desen. Production'da `route.ts` HİÇBİRİNİ geçmez, gerçek sabitler kullanılır. */
export type ProcessRefreshUserIdsOptions = {
  softDeadlineMs?: number;
  hooks?: StepMasteryHooks;
};

/**
 * P1-G Exit Gate #3 (final hardening turu) — bounded/fair refresh batch'inin
 * asıl işleyicisi, VERİLEN `userIds` listesi üzerinde çalışır — global
 * kullanıcı keşfi (`getRefreshCandidates`) içermez. Bu ayrım BİLİNÇLİ bir
 * testability sınırıdır (final rapor "Structural Isolation Fix"): önceki
 * turda, yazan (attempt/refresh/success) testler global, scope'suz
 * `getRefreshCandidates`'i limit boyutlandırma/timing numaralarıyla
 * "güvenli" kılmaya çalıştı — canlı DB'de GERÇEK kullanıcı sayısı arttıkça
 * bu YAPISAL olarak kırılgan bir yaklaşımdı (kanıtlanan incident, final
 * rapor "Test Isolation Root Cause"). Artık: yazan testler SADECE bu
 * fonksiyonu, isimlendirilmiş disposable fixture id'leriyle çağırır —
 * `getRefreshCandidates`'e HİÇ dokunmadıklarından gerçek/rastgele bir
 * kullanıcıyı seçmeleri YAPISAL olarak İMKANSIZDIR (bir DI/allowlist
 * parametresine güvenmek yerine).
 *
 * Soft-deadline kontrolü HER YENİ kullanıcıya başlamadan ÖNCE yapılır —
 * aşılmışsa o kullanıcının (ve varsa geri kalanların) `attempt_at`'ına HİÇ
 * DOKUNULMAZ (final audit "Selected But Not Attempted" — bir sonraki
 * invocation'da hâlâ en eski/en öncelikli aday olarak kalırlar). Zaman
 * monoton olduğundan (final hardening turu "Process Loop Cleanup") deadline
 * bir kez aşıldığında SONRAKİ hiçbir aday başlayamaz — döngü erken kırılır,
 * kalan hepsi tek seferde `skippedDeadline`'a eklenir (gereksiz iterasyon/
 * `Date.now()` çağrısı yok, sonuç ÖNCEKİ per-iteration `continue` deseniyle
 * birebir aynı).
 */
export async function processRefreshUserIds(
  userIds: string[],
  routeStartMs: number,
  options?: ProcessRefreshUserIdsOptions,
): Promise<RefreshBatchResult> {
  const softDeadlineMs = options?.softDeadlineMs ?? REFRESH_SOFT_DEADLINE_MS;

  let attempted = 0;
  let succeeded = 0;
  let failed = 0;
  let skippedDeadline = 0;

  for (let i = 0; i < userIds.length; i++) {
    if (Date.now() - routeStartMs >= softDeadlineMs) {
      skippedDeadline += userIds.length - i;
      break;
    }

    const userId = userIds[i];
    await markRefreshAttempt(userId);
    attempted++;

    const { ok, refreshDate } = await refreshUserState(userId, options?.hooks);
    if (ok) {
      await markRefreshSuccess(userId, refreshDate);
      succeeded++;
    } else {
      failed++;
    }
  }

  return { attempted, succeeded, failed, skippedDeadline };
}

export type ProcessRefreshCandidatesOptions = ProcessRefreshUserIdsOptions & {
  limits?: RefreshCandidateLimits;
};

/**
 * P1-G Exit Gate #3 — route'un çağırdığı TEK production giriş noktası;
 * route SQL içermez (audit "Implementation Structure"). İnce bir sarmalayıcı:
 * global adayları keşfeder, gerçek işi `processRefreshUserIds`'e devreder.
 * Testler bu fonksiyonu DEĞİL, `processRefreshUserIds`'i doğrudan
 * çağırmalıdır (bkz. yukarıdaki yorum) — bu fonksiyon yalnızca route.ts'in
 * gerçek production davranışını (ve `getRefreshCandidates`'in KENDİSİNİN
 * doğru çalıştığını, READ-ONLY testlerle) doğrulamak için var.
 */
export async function processRefreshCandidates(
  routeStartMs: number,
  options?: ProcessRefreshCandidatesOptions,
): Promise<RefreshBatchResult> {
  const limits = options?.limits ?? { priorityLimit: REFRESH_PRIORITY_LIMIT, totalLimit: REFRESH_BATCH_LIMIT };
  const candidates = await getRefreshCandidates(limits);
  return processRefreshUserIds(candidates, routeStartMs, options);
}

export type NightlyRunStatus = "empty" | "partial" | "complete";

/**
 * P1-G Exit Gate #3 (final hardening turu) — `route.ts`'in yanıt `status`
 * kararı, `decideCloseDayStatus` ile AYNI ilke gereği saf/DB'siz tutulur
 * (izole, deterministik unit-test edilebilir — bkz. `cron-work-items.test.ts`
 * emsali). Önceki hata (final rapor "Deadline Status Fix"): `selected===0 &&
 * attempted===0` TEK BAŞINA "empty" saymak, soft-deadline'ın adayları hiç
 * BAŞLATAMADAN atladığı (`skippedDeadline>0`) durumu yanlışlıkla "empty"
 * (hiç iş yok) olarak raporluyordu — oysa GERÇEK refresh işi vardı, yalnızca
 * zaman bütçesi yetmedi. "empty" artık yalnızca ÜÇÜ birden sıfırsa doğrudur.
 */
export function decideNightlyRunStatus(input: {
  selected: number;
  closeFailed: number;
  attempted: number;
  refreshFailed: number;
  skippedDeadline: number;
}): NightlyRunStatus {
  const { selected, closeFailed, attempted, refreshFailed, skippedDeadline } = input;
  if (selected === 0 && attempted === 0 && skippedDeadline === 0) return "empty";
  if (closeFailed > 0 || refreshFailed > 0 || skippedDeadline > 0) return "partial";
  return "complete";
}

/**
 * Geriye uyumlu tam koşu: tek bir `closingDate`'i (varsayılan: dün,
 * `app_today()-1`) kapatır + kullanıcının refresh'ini çalıştırır. Tek-
 * kullanıcılı/tek-work-item çağıranlar (mevcut testler, eski davranış)
 * için birebir aynı dış görünüm — `closeSingleDay` artık GATED seal
 * kullanır (P1-G correctness fix), ama normal (backlog'suz) durumda bu
 * gözlemlenebilir farka yol açmaz.
 */
export async function runFullNightlyClosing(ownerId: string, closingDate?: string): Promise<void> {
  const today = await getAppTodayStr();
  const targetClosingDate = closingDate ?? addDaysToDateString(today, -1);

  await closeSingleDay(ownerId, targetClosingDate);
  await refreshUserState(ownerId);
}

/**
 * Telafi (Bölüm 6.2/21.1, RT2-02): her sabah ilk sayfa yüklemesinde "dün
 * kapandı mı?" kontrolü yapar; yalnızca hafif adımları (devir, snapshot,
 * mühür — `closeSingleDay` reuse edilir, aynı GATED seal fix'i geçerlidir)
 * çalıştırır; ağır hakimiyet/SR-borcu/içgörü adımları (`refreshUserState`)
 * telafi kritik-yolunda DEĞİLDİR (Implementation Plan S2, "yalnızca hafif
 * adımları").
 */
export async function closeYesterdayIfNeeded(ownerId: string): Promise<void> {
  const today = await getAppTodayStr();
  const yesterday = addDaysToDateString(today, -1);

  const [day] = await db
    .select({ closedAt: programDays.closedAt })
    .from(programDays)
    .where(and(eq(programDays.userId, ownerId), eq(programDays.date, yesterday)));
  if (!day || day.closedAt !== null) return;

  await closeSingleDay(ownerId, yesterday);
}
