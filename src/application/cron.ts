import { inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { RlsTx } from "@/db/rls-client";
import { subjects, topics } from "@/db/schema";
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
import { CANONICAL_SUBJECTS } from "@kpss/curriculum";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { systemResnapshotInputProvider } from "@/lib/resnapshot-inputs";
import { resnapshotDay } from "./daily-metrics";


/**
 * Bölüm 21.1 — Nightly Cron orkestrasyonu.
 * PROGRESS-RESIDUAL-CUTOVER-A: mastery recalculation, SR debt checks, and candidate
 * discovery are delegated to Standalone Progress API / Progress PostgreSQL. Zero Core Progress writes/reads.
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

async function getSubjectNameMap(): Promise<Map<string, string>> {
  const rows = await db.select({ id: subjects.id, name: subjects.name }).from(subjects);
  return new Map(rows.map((s) => [s.id, s.name]));
}

/**
 * INSIGHT-RULE-RESTORE-A — R1 içgörü metinleri için konu adı + ders kimliği.
 * `subjects`/`topics` küresel müfredat kataloğudur (hiçbir servise ait değil,
 * `getSubjectNameMap` ile aynı sınıf); Progress-owned veri DEĞİLDİR.
 */
async function getTopicMetaMap(
  topicIds: string[],
): Promise<Map<string, { name: string; subjectId: string }>> {
  if (topicIds.length === 0) return new Map();
  const rows = await db
    .select({ id: topics.id, name: topics.name, subjectId: topics.subjectId })
    .from(topics)
    .where(inArray(topics.id, topicIds));
  return new Map(rows.map((t) => [t.id, { name: t.name, subjectId: t.subjectId }]));
}

async function stepCarryOver(ownerId: string, closingDate: string): Promise<void> {
  await plannerServiceClient.systemCarryover(ownerId, closingDate);
}

/** Adım 2 — `daily_metrics` upsert; raw inputs from the Planner + Progress services. */
async function stepSnapshot(tx: CronTx, ownerId: string, closingDate: string): Promise<void> {
  await resnapshotDay(tx, ownerId, closingDate, systemResnapshotInputProvider());
}

/** Yalnızca testler için — `processWorkItems`'ın `closeFn` enjeksiyonuyla aynı desen (bkz. cron-work-items.test.ts). Production'da her zaman `undefined`, davranışı değiştirmez. */
export type StepMasteryHooks = { afterReads?: () => Promise<void> };

/**
 * Adım 3 — Hakimiyet (Bölüm 3.3).
 * PROGRESS-RESIDUAL-CUTOVER-A: Progress DB owns mastery calculation & user_topic_progress.
 * Progress service performs calculation & CAS update in its own DB, returning the
 * last-50 accuracy inputs per evaluated topic.
 *
 * INSIGHT-RULE-RESTORE-A: R1 (zayıf konu) sinyali burada, Progress'in yetkili
 * `runCronMastery` sonucundan üretilir — YALNIZCA bu gece değerlendirilen
 * (dirty) konular için (R9 dirty-set istisnası: değerlendirilmeyen bir konunun
 * aktif R1'i `stepInsights` reconcile'ında yanlışlıkla `cozuldu` yapılmaz).
 */
async function stepMastery(
  _tx: CronTx,
  ownerId: string,
  isoWeek: string,
  subjectNameById: Map<string, string>,
  hooks?: StepMasteryHooks,
): Promise<{ signals: InsightSignal[]; evaluatedTopicIds: Set<string> }> {
  await hooks?.afterReads?.();

  const res = await progressServiceClient.systemRunCronMastery(ownerId);
  if (!res) {
    return { signals: [], evaluatedTopicIds: new Set() };
  }

  const evaluatedTopicIds = new Set(res.evaluatedTopicIds);

  const topicMeta = await getTopicMetaMap(res.results.map((r) => r.topicId));
  const signals: InsightSignal[] = [];
  for (const r of res.results) {
    const meta = topicMeta.get(r.topicId);
    if (!meta) continue;
    const signal = evaluateWeakTopicRule({
      subjectId: meta.subjectId,
      subjectName: subjectNameById.get(meta.subjectId) ?? "Ders",
      topicId: r.topicId,
      topicName: meta.name,
      accumulatedQuestions: r.accumulatedQuestions,
      last50AccuracyPct: r.last50AccuracyPct,
      isoWeek,
    });
    if (signal) signals.push(signal);
  }

  return { signals, evaluatedTopicIds };
}

/**
 * Adım 4 — SR borcu + buffer bloğu (Bölüm 6.7, "borç geri-beslemesi").
 * PROGRESS-RESIDUAL-CUTOVER-A: SR debt calculation read through Progress API.
 */
async function stepSrDebtBuffer(_tx: CronTx, ownerId: string): Promise<void> {
  const today = await getAppTodayStr();
  const settingsDto = await settingsServiceClient.systemGetSettings(ownerId);
  const threshold = settingsDto?.srDebtThreshold ?? 15;

  const res = await progressServiceClient.systemGetSrDebt(ownerId, today);
  if (!res || res.overdueSrCount <= threshold) return;

  const overview = await plannerServiceClient.systemGetProgramOverview(ownerId).catch(() => null);
  const bufferDay = (overview?.days ?? []).find((d) => d.isBuffer && d.date >= today);
  if (!bufferDay) return;

  await plannerServiceClient.systemAppendTask(ownerId, {
    type: "tekrar",
    title: "Tekrar Temizleme Bloğu",
    date: bufferDay.date,
    dedupeByTitle: true,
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
  const srDebt = await progressServiceClient.systemGetSrDebt(ownerId, todayStr);
  const overdue = srDebt?.overdueSrCount ?? 0;
  const r4Signal = evaluateReviewBacklogRule({ overdueCount: overdue, isoWeek });
  if (r4Signal) signals.push(r4Signal);

  // INSIGHT-RULE-RESTORE-A — R5 (davranışsal) + R7 (ağırlık sapması) girdileri:
  // Progress servisinin yetkili wrong-answer / study-session toplamları
  // (Core sorgusu YOK). Tek internal read.
  const insightInputs = await progressServiceClient.systemGetCronInsightInputs(ownerId, todayStr);

  // R5 — derste son 14 gün yanlışlarında tek neden ≥ %50 (min 8).
  for (const { subjectId, reasonCounts } of insightInputs?.behavioralBySubject ?? []) {
    const signal = evaluateBehavioralRule({
      subjectId,
      subjectName: subjectNameById.get(subjectId) ?? "Ders",
      reasonCounts,
      isoWeek,
    });
    if (signal) signals.push(signal);
  }

  // R7 — ağırlık sapması. PLANNER-CUTOVER-A: phase + cumulative plan target come
  // from the Planner service; INSIGHT-RULE-RESTORE-A: study actuals per subject
  // come from the Progress service.
  const [plannerToday, plannerOverview] = await Promise.all([
    plannerServiceClient.systemGetToday(ownerId).catch(() => null),
    plannerServiceClient.systemGetProgramOverview(ownerId).catch(() => null),
  ]);
  const todayPhase = plannerToday?.programDay?.phase ?? null;
  const programStart = plannerOverview?.days[0]?.date;
  if (todayPhase && programStart) {
    const range = await plannerServiceClient
      .systemGetRangeSummary(ownerId, programStart, todayStr)
      .catch(() => null);

    const subjectIdByName = new Map([...subjectNameById.entries()].map(([id, name]) => [name, id]));
    const targetBySubject = new Map<string, number>();
    for (const [key, target] of Object.entries(range?.targetBySubjectKey ?? {})) {
      const name = CANONICAL_SUBJECTS.find((s) => s.key === key)?.name;
      const coreId = name ? subjectIdByName.get(name) : undefined;
      if (coreId) targetBySubject.set(coreId, target);
    }

    const actualBySubject = new Map(
      (insightInputs?.subjectQuestionTotals ?? []).map((r) => [r.subjectId, r.totalQuestions]),
    );
    const totalTarget = [...targetBySubject.values()].reduce((s, n) => s + n, 0);
    const totalActual = [...actualBySubject.values()].reduce((s, n) => s + n, 0);

    if (totalTarget > 0 && totalActual > 0) {
      const subjectIds = new Set([...targetBySubject.keys(), ...actualBySubject.keys()]);
      for (const subjectId of subjectIds) {
        const target = targetBySubject.get(subjectId) ?? 0;
        const actual = actualBySubject.get(subjectId) ?? 0;
        const signal = evaluateWeightDeviationRule({
          subjectId,
          subjectName: subjectNameById.get(subjectId) ?? "Ders",
          cumulativeTargetSharePct: (100 * target) / totalTarget,
          actualSharePct: (100 * actual) / totalActual,
          phase: todayPhase as ProgramPhase,
          isoWeek,
        });
        if (signal) signals.push(signal);
      }
    }
  }

  // R8 — devir tıkanması. PLANNER-CUTOVER-A: the Planner service returns the tasks
  // its carry ceiling now blocks (it runs decideTaskCarry with its own Progress totals).
  const blocked = await plannerServiceClient.systemGetCarryBlockedTasks(ownerId).catch(() => []);
  for (const task of blocked) {
    signals.push(
      evaluateCarryBlockedRule({
        taskId: task.id,
        taskTitle: task.title,
        subjectId: null,
        topicId: null,
      }),
    );
  }


  // INSIGHTS-CUTOVER-A — Uzlaştırma + kalıcılık tek bir Analytics servis
  // çağrısında yapılır (tek transaction, Analytics DB): koşulu artık
  // tetiklenmeyen aktif içgörüler `cozuldu` yapılır (R9 dirty-set istisnası
  // korunur), sonra tetiklenen sinyaller `dedupe_key` ile idempotent eklenir.
  // Core `insights` yazımı YOK.
  await analyticsServiceClient.systemReconcileInsights(ownerId, {
    signals: signals.map((signal) => ({
      type: signal.type,
      severity: signal.severity,
      title: signal.title,
      body: signal.body,
      subjectId: signal.subjectId ?? null,
      topicId: signal.topicId ?? null,
      ruleKey: signal.ruleKey,
      dedupeKey: signal.dedupeKey,
    })),
    evaluatedTopicIds: [...evaluatedTopicIds],
  });
}

/** Adım 6 — Gün mühürleme; `closed_at is null` koşuluyla idempotent. */
/** PLANNER-CUTOVER-A: sealing a program day is a Planner-owned write. */
async function stepSealDay(ownerId: string, closingDate: string): Promise<void> {
  await plannerServiceClient.systemSeal(ownerId, closingDate);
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
    stepCarryOver(ownerId, closingDate),
  );
  const snapshotOk = await runStepSafelyWithStatus("snapshot", () =>
    db.transaction((tx) => stepSnapshot(tx, ownerId, closingDate)),
  );

  if (!carryOverOk || !snapshotOk) {
    return { status: decideCloseDayStatus(carryOverOk, snapshotOk, false) };
  }

  const sealOk = await runStepSafelyWithStatus("mühür", () => stepSealDay(ownerId, closingDate));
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
 *
 * PLANNER-CUTOVER-A: `program_days` artık Planner servisinin kendi
 * veritabanındadır — backlog keşfi Core'u değil, service-authenticated
 * `/v1/internal/planner/pending-closures` seam'ini okur (fair window +
 * `app_today()` yerine Planner'ın kendi Europe/Istanbul saatini kullanır).
 */
export type PendingWorkItem = { userId: string; closingDate: string };

export const PER_USER_CATCHUP_LIMIT = 2;

export async function getPendingWorkItems(
  perUserLimit: number,
  totalLimit: number,
): Promise<PendingWorkItem[]> {
  return plannerServiceClient.systemGetPendingClosures(perUserLimit, totalLimit);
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
 * (eski settings tablosu distinct taraması, WHERE/LIMIT/ORDER YOK) N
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
  const today = await getAppTodayStr();
  const priorityUserIds = await progressServiceClient.systemGetPriorityCandidates(today);
  const { userIds } = await settingsServiceClient.systemGetRefreshCandidates({
    today,
    priorityUserIds,
    priorityLimit: limits.priorityLimit,
    totalLimit: limits.totalLimit,
  });
  return userIds;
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
  await settingsServiceClient.systemMarkRefreshAttempt(userId);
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
  await settingsServiceClient.systemMarkRefreshSuccess(userId, date);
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

  // PLANNER-CUTOVER-A: the "already closed?" pre-check reads the Planner service.
  // (`closeSingleDay` is fully idempotent, so this is only a fast-path skip.)
  const overview = await plannerServiceClient.systemGetProgramOverview(ownerId).catch(() => null);
  const day = overview?.days.find((d) => d.date === yesterday);
  if (!day || day.closedAt !== null) return;

  await closeSingleDay(ownerId, yesterday);
}
