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

/**
 * P1-G (R9) — "dirty topic" tespiti: `topics` kataloğunun TAMAMI yerine
 * yalnızca gerçekten mastery-girdisi DEĞİŞMİŞ konuların id'lerini döndürür.
 * Dirty semantics (P1-G correctness audit'te kanıtlandı):
 *   A) `user_topic_progress` satırı yok ama mastery girdisi (study_sessions
 *      veya aktif "konu" sr_items) varsa → dirty (hiç hesaplanmamış).
 *   B) satır var ama `mastery_calculated_at IS NULL` → dirty (hiç
 *      hesaplanmamış YA DA `trg_ss_invalidate_mastery` ile geçersiz
 *      kılınmış — study_sessions silme boşluğu, migration 0025).
 *   C) `study_sessions.updated_at > mastery_calculated_at` → dirty.
 *   D) "konu" `sr_items.updated_at > mastery_calculated_at` → dirty.
 *      Status'ten BAĞIMSIZ (aktif→kalici/donduruldu geçişi de mastery
 *      girdisini değiştirir — audit'in "KRİTİK SR DETAYI" bulgusu). Bu,
 *      mastery HESAPLAMASININ kendisinden (aşağıda, tüm statüleri okuyan
 *      `activeKonuSrItems`) farklı bir sorgu — yalnızca "değişti mi?"
 *      sinyali için status filtresi YOK.
 *
 * `topics`/`study_sessions`/`sr_items` üzerinde `topic_id`ye göre ağır bir
 * okuma YAPILMAZ — yalnızca kullanıcının kendi (küçük, index'li) girdi
 * kümesi taranır; maliyet kullanıcının GÜNLÜK aktivite genişliğiyle
 * sınırlıdır, 104'lük kataloğun boyutuyla DEĞİL.
 */
async function getDirtyTopicIds(tx: CronTx, ownerId: string): Promise<Set<string>> {
  const rows = await tx.execute<{ topicId: string }>(sql`
    select distinct topic_id as "topicId" from (
      -- Kaynak 1: ŞU AN bir girdisi (study_sessions veya "konu" sr_items)
      -- olan konular arasında yeni/değişmiş olanlar (Rule A/B/C/D).
      select t.topic_id
      from (
        select topic_id from study_sessions where user_id = ${ownerId} and topic_id is not null
        union
        select topic_id from sr_items where user_id = ${ownerId} and ref_type = 'konu' and topic_id is not null
      ) t
      left join user_topic_progress utp
        on utp.user_id = ${ownerId} and utp.topic_id = t.topic_id
      where
        utp.topic_id is null
        or utp.mastery_calculated_at is null
        or exists (
          select 1 from study_sessions ss
          where ss.user_id = ${ownerId} and ss.topic_id = t.topic_id
            and ss.updated_at > utp.mastery_calculated_at
        )
        or exists (
          select 1 from sr_items si
          where si.user_id = ${ownerId} and si.topic_id = t.topic_id and si.ref_type = 'konu'
            and si.updated_at > utp.mastery_calculated_at
        )

      union

      -- Kaynak 2: mastery_calculated_at IS NULL olarak İŞARETLENMİŞ
      -- (trg_ss_invalidate_mastery, migration 0025) ama ARTIK HİÇBİR
      -- girdisi kalmamış konular — Kaynak 1'in taban kümesi (t) yalnızca
      -- ŞU AN girdisi olan konuları tarar, bu yüzden "tek girdisi silinmiş"
      -- konu Kaynak 1'den tamamen düşer. Bu ikinci dal onu bağımsız
      -- yakalar (progress = 0 skora doğru yeniden hesaplanır — audit'in
      -- "silme boşluğu" bulgusu, P1-G).
      select topic_id from user_topic_progress
      where user_id = ${ownerId} and mastery_calculated_at is null
    ) dirty
  `);
  return new Set(rows.map((r) => r.topicId));
}

/**
 * Adım 3 — Hakimiyet (Bölüm 3.3, P1-G'de artık "dirty-first" — bkz.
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
 * Sonuçlar TEK bir batch upsert ile yazılır (R9 — konu başına ayrı
 * round-trip yerine); her satır kendi `mastery_calculated_at`ını (bu
 * koşunun `now()`'ı) alır.
 */
async function stepMastery(
  tx: CronTx,
  ownerId: string,
  isoWeek: string,
  subjectNameById: Map<string, string>,
): Promise<{ signals: InsightSignal[]; evaluatedTopicIds: Set<string> }> {
  const dirtyTopicIds = await getDirtyTopicIds(tx, ownerId);
  if (dirtyTopicIds.size === 0) {
    return { signals: [], evaluatedTopicIds: dirtyTopicIds };
  }
  const topicIdList = [...dirtyTopicIds];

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

  const calculatedAt = new Date();
  const r1Signals: InsightSignal[] = [];
  const rows: (typeof userTopicProgress.$inferInsert)[] = [];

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

    // `isCompleted` BİLEREK `values`/`set`e dahil edilmez — bu upsert
    // yalnızca hakimiyet alanlarının sahibidir; tamamlanma durumu yalnızca
    // `setTopicCompletedCore`'un (application/topics.ts) sorumluluğundadır
    // (o da simetrik olarak `masteryCalculatedAt`'a hiç dokunmaz).
    rows.push({
      userId: ownerId,
      topicId: topic.id,
      masteryScore: score,
      masteryComponents: components,
      masteryCalculatedAt: calculatedAt,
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

  await tx
    .insert(userTopicProgress)
    .values(rows)
    .onConflictDoUpdate({
      target: [userTopicProgress.userId, userTopicProgress.topicId],
      set: {
        masteryScore: sql`excluded.mastery_score`,
        masteryComponents: sql`excluded.mastery_components`,
        masteryCalculatedAt: sql`excluded.mastery_calculated_at`,
      },
    });

  return { signals: r1Signals, evaluatedTopicIds: dirtyTopicIds };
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

  for (const active of activeInsights) {
    // R9 istisnası (yukarıdaki dosya başı notu) — R1 yalnızca bu gece
    // gerçekten değerlendirilen (dirty) bir konuya aitse reconcile'a tabi.
    if (active.ruleKey === "R1" && active.topicId && !evaluatedTopicIds.has(active.topicId)) continue;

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
 * Çağıran (route/`runFullNightlyClosing`) bu fonksiyonu backlog'tan
 * BAĞIMSIZ, `getActiveUserIds()`'in döndürdüğü TÜM kullanıcılar için
 * çağırmalıdır — programı bitmiş (artık pending closeSingleDay work item'ı
 * kalmamış) bir kullanıcı da refresh almaya devam etmelidir (audit
 * bulgusu — orijinal tek-kullanıcı cron bunu backlog'tan bağımsız her gece
 * koşulsuz yapıyordu).
 */
export async function refreshUserState(ownerId: string): Promise<{ ok: boolean }> {
  const today = await getAppTodayStr();
  const isoWeek = getIsoWeekString(new Date(`${today}T00:00:00Z`));
  const subjectNameById = await getSubjectNameMap();

  const masteryResult = await runStepSafelyCapture(
    "hakimiyet",
    () => db.transaction((tx) => stepMastery(tx, ownerId, isoWeek, subjectNameById)),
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

  return { ok: masteryResult.ok && srDebtOk && insightsOk };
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
 * P1-G — refresh için "aktif kullanıcı" SSoT'si: `settings.user_id`
 * (unique, provisioning sırasında eager yaratılır). `profiles` KULLANILMAZ
 * — signup trigger'ı (`handle_new_user`, migration 0022) email-confirm
 * ÖNCESİNDE bile bir `profiles` satırı oluşturabilir; `settings` yalnızca
 * gerçekten provizyon tamamlanmış (confirmed) kullanıcıyı temsil eder.
 */
export async function getActiveUserIds(): Promise<string[]> {
  const rows = await db.selectDistinct({ userId: settings.userId }).from(settings);
  return rows.map((r) => r.userId);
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
