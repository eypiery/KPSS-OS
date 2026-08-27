import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  CANONICAL_TOPICS,
  getSubjectByKey,
  hasTopic,
  resolveSubjectKey,
} from "@kpss/curriculum";
import type { PlannerProgramDayDto, PlannerTaskDto, SettingsImportRequest, ThemePreference } from "@kpss/contracts";
import type { RlsTx } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
  srItems,
  srReviews,
  studySessions,
  subjects,
  topics,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { importResnapshotInputProvider } from "@/lib/import-resnapshot-inputs";
import type { ExportedData } from "./data-export";
import { resnapshotDay, type ResnapshotDayHooks } from "./daily-metrics";

/**
 * PLANNER-CUTOVER-CLOSE-A — the one-shot transactional backup restore no longer
 * writes Core `program_days` / `tasks`. The Planner slice of the backup is
 * restored through the Planner service (its own DB, its own transaction);
 * `subjectKey` / `topicKey` are validated against @kpss/curriculum and a legacy
 * (v1/v2) UUID reference is converted to a canonical key — never persisted as a
 * UUID. The remaining Core writes (settings/study_sessions/exams/sr/…) are the
 * frozen legacy tables of other services' cutovers, out of this mission's scope.
 */

/**
 * `exportDataJson`'ın ürettiği zarfın gevşek şekil doğrulaması — her alanın
 * bir dizi olması yeterlidir; satır-içi alan doğrulaması DB'nin kendi
 * kısıtlarına (check/FK/unique) bırakılır, tüm import tek transaction'da
 * çalıştığından geçersiz bir satır transaction'ı bütünüyle geri alır.
 *
 * P1-B (§13) — `version`/`userTopicProgress` yeni (v2) alanlardır;
 * `subjects`/`topics` opsiyonel bırakıldı (yalnızca eski v1 export'larda
 * bulunur, `deriveLegacyUserTopicProgress` için okunur) ama ASLA insert
 * edilmez — global kataloğun üzerine hiçbir zaman yazılmaz.
 */
/**
 * Red Team Wave 2 — C-04 (BOUND-01). İçe aktarım dizilerinin üst sınırları.
 *
 * TÜREV TABANI (uydurma değil — canlı/seed ölçümleri, 2026-08-18):
 *   - canonical program (`db/seed/master-program-v3.json`): 82 gün, 399 görev
 *   - canlı sahip hesabı: 82 program günü, 580 görev (devir dahil),
 *     gözlenen en yüksek gün başına görev = 20
 *   - global katalog: 104 konu, 6 ders
 *   - `settings`: `unique(user_id)` → kullanıcı başına TAM 1 satır
 *
 * ÖLÇEKLEME: program ufkuna 10× hareket payı (82 → ~1000 gün ≈ 2,7 yıl)
 * verilir; gün-bazlı tablolar buna gün başına gözlenen en yüksek hacimle
 * çarpılır. Bu değerler gerçekçi bir yedeği ASLA reddetmeyecek kadar
 * yüksek, tek bir transaction'ı patolojik hale getirmeyecek kadar
 * düşüktür. Pratikte ilk bağlayıcı kısıt zaten Next.js Server Action
 * gövde limitidir (varsayılan ~1 MB) — bu sabitler onun ARKASINDAKİ
 * açık, belgelenmiş ikinci savunma hattıdır.
 */
const IMPORT_HORIZON_DAYS = 1_000;
const MAX_TASKS_PER_DAY = 20;

export const MAX_IMPORT_SETTINGS = 1;
export const MAX_IMPORT_PROGRAM_DAYS = IMPORT_HORIZON_DAYS;
/** Katalog bugün 104 konu; `unique(user_id, topic_id)` zaten tekilliği garanti eder — 10× katalog büyüme payı. */
export const MAX_IMPORT_PROGRESS_ROWS = 1_000;
export const MAX_IMPORT_TASKS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
export const MAX_IMPORT_SESSIONS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
export const MAX_IMPORT_WRONG_ANSWERS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
/** ≤ (yanlış başına 1) + (konu başına 1) + tekrar açılan lapse maddeleri. */
export const MAX_IMPORT_SR_ITEMS = 25_000;
/** SR merdiveni 5 basamak (1/3/7/14/30) → 10.000 tam gözden geçirilmiş madde. */
export const MAX_IMPORT_SR_REVIEWS = 50_000;
export const MAX_IMPORT_EXAMS = 1_000;
/** 6 ders × deneme sayısı. */
export const MAX_IMPORT_EXAM_SUBJECT_RESULTS = MAX_IMPORT_EXAMS * 6;
/** Deneme başına gerçekçi konu kırılımı bir avuçtur; 20× hareket payı. */
export const MAX_IMPORT_EXAM_TOPIC_RESULTS = 20_000;
export const MAX_IMPORT_INSIGHTS = 20_000;
/** Gün başına tam 1 snapshot. */
export const MAX_IMPORT_DAILY_METRICS = IMPORT_HORIZON_DAYS;
/**
 * `resnapshotDay` importta SIRAYLA (advisory lock + streak zinciri) çalışan
 * TEK O(n) döngüsüdür — bu yüzden dizi uzunluğundan BAĞIMSIZ olarak ayrıca
 * DISTINCT tarih sayısı üzerinden sınırlanır.
 */
export const MAX_IMPORT_RESNAPSHOT_DATES = IMPORT_HORIZON_DAYS;
/**
 * Toplam satır tavanı — her tablo kendi sınırının altında kalsa bile
 * toplam işin sınırlı olmasını garanti eden tek, kaba guard.
 */
export const MAX_IMPORT_TOTAL_ROWS = 100_000;

const boundedRows = (max: number, label: string) =>
  z
    .array(z.record(z.string(), z.unknown()))
    .max(max, `İçe aktarım çok büyük: ${label} en fazla ${max} satır içerebilir.`);

export const importSchema = z.object({
  version: z.number().optional(),
  settings: boundedRows(MAX_IMPORT_SETTINGS, "ayarlar"),
  subjects: boundedRows(100, "dersler").optional(),
  topics: boundedRows(MAX_IMPORT_PROGRESS_ROWS, "konular").optional(),
  userTopicProgress: boundedRows(MAX_IMPORT_PROGRESS_ROWS, "konu ilerlemesi").optional(),
  programDays: boundedRows(MAX_IMPORT_PROGRAM_DAYS, "program günleri"),
  tasks: boundedRows(MAX_IMPORT_TASKS, "görevler"),
  studySessions: boundedRows(MAX_IMPORT_SESSIONS, "çalışma kayıtları"),
  exams: boundedRows(MAX_IMPORT_EXAMS, "denemeler"),
  examSubjectResults: boundedRows(MAX_IMPORT_EXAM_SUBJECT_RESULTS, "deneme ders sonuçları"),
  examTopicResults: boundedRows(MAX_IMPORT_EXAM_TOPIC_RESULTS, "deneme konu sonuçları"),
  wrongAnswers: boundedRows(MAX_IMPORT_WRONG_ANSWERS, "yanlışlar"),
  srItems: boundedRows(MAX_IMPORT_SR_ITEMS, "tekrar maddeleri"),
  srReviews: boundedRows(MAX_IMPORT_SR_REVIEWS, "tekrar kayıtları"),
  insights: boundedRows(MAX_IMPORT_INSIGHTS, "içgörüler"),
  dailyMetrics: boundedRows(MAX_IMPORT_DAILY_METRICS, "günlük metrikler"),
});

/**
 * İçe aktarım girdisi hem yeni (v2, `version`+`userTopicProgress` zorunlu)
 * hem eski (v1, ikisi de hiç yok, `subjects`/`topics` var) şekli kabul
 * eder — `ExportedData`nın kendisinden FARKLI bir tip: export her zaman
 * v2 üretir (zorunlu alanlar), import ikisini de okuyabilmelidir.
 */
export type LegacyExportedData = Omit<
  ExportedData,
  "version" | "userTopicProgress" | "programDays" | "tasks"
> & {
  version?: number;
  userTopicProgress?: Record<string, unknown>[];
  subjects?: Record<string, unknown>[];
  topics?: Record<string, unknown>[];
  /** v3: ExportedProgramDay[]; v1/v2: Core-shaped program_days rows. */
  programDays: readonly unknown[];
  /** v3: PlannerTaskDto[]; v1/v2: Core-shaped tasks rows (subject_id / topic_id UUIDs). */
  tasks: readonly unknown[];
};

/**
 * Eski (v1) export'larda `topics` satırları kullanıcının kendi tamamlama/
 * hakimiyet verisini taşıyordu (`isCompleted`, `masteryScore`,
 * `masteryComponents`) — global katalog satırının kendisiyle karışık. Konu
 * ID'leri migration boyunca KORUNDUĞUNDAN (Phase1_Multiuser_Migration_
 * Plan.md §3 "Global Identity Stability") bu eski `id` alanı hâlâ geçerli
 * bir global `topics.id`dir; yalnızca gerçek sinyal taşıyan satırlar
 * (lazy-create felsefesiyle tutarlı şekilde) `user_topic_progress`'e
 * dönüştürülür.
 */
function deriveLegacyUserTopicProgress(
  legacyTopics: Record<string, unknown>[],
  userId: string,
): Record<string, unknown>[] {
  return legacyTopics
    .filter((t) => Boolean(t.isCompleted) || Number(t.masteryScore ?? 0) > 0 || t.masteryComponents != null)
    .map((t) => ({
      userId,
      topicId: t.id as string,
      isCompleted: Boolean(t.isCompleted),
      masteryScore: Number(t.masteryScore ?? 0),
      masteryComponents: t.masteryComponents ?? null,
    }));
}

/**
 * Bölüm 6.13/21.2 (RT2-01) — JSON içe aktarım. Kullanıcı onaylı güvenlik
 * kararı: yalnızca **tamamen boş** bir hesaba izin verilir; mevcut gerçek
 * çalışma verisi üzerine asla yazılmaz veya silinmez.
 *
 * P1-B: "boşluk" kontrolü artık `subjects`/`topics`'i İÇERMEZ — onlar
 * global katalogdur, her zaman dolu olması beklenir. `userTopicProgress`
 * kontrole eklendi.
 *
 * PLANNER-CUTOVER-CLOSE-A: `program_days`/`tasks` Core boşluk sondası kalktı
 * (o tablolar artık Planner'a ait) — Planner tarafı ayrıca
 * `assertPlannerImportable` ile kontrol edilir.
 *
 * FK-güvenli ekleme sırası: settings → (Planner import: program_days + tasks,
 * Planner DB'nin kendi transaction'ı) → study_sessions → exams →
 * exam_subject_results (generated `net` hariç) → exam_topic_results →
 * wrong_answers (→ trg_wa_create_sr temizliği) → user_topic_progress (→
 * trg_topic_create_sr temizliği) → sr_items (otoriter, tam set) → sr_reviews
 * (→ trg_wa_resolve ile wrong_answers'ı otoriter değerlere geri yazar) →
 * insights → daily_metrics.
 */
async function isAccountEmpty(tx: RlsTx, userId: string): Promise<boolean> {
  const checks = await Promise.all([
    tx.select({ id: userTopicProgress.id }).from(userTopicProgress).where(eq(userTopicProgress.userId, userId)).limit(1),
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

const asStr = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;

function asNumberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value)) {
    const numberValue = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(numberValue)) result[key] = numberValue;
  }
  return result;
}

function toSettingsImportRequest(row: Record<string, unknown>): SettingsImportRequest {
  return {
    examDate: asStr(row.examDate) ?? asStr(row.exam_date) ?? "",
    targetNetTotal: Number(row.targetNetTotal ?? row.target_net_total ?? 0),
    targetNets: asNumberRecord(row.targetNets ?? row.target_nets),
    dailyReviewCap: Number(row.dailyReviewCap ?? row.daily_review_cap ?? 40),
    srDebtThreshold: Number(row.srDebtThreshold ?? row.sr_debt_threshold ?? 15),
    theme: (row.theme === "light" ? "light" : "dark") as ThemePreference,
    lastRefreshDate: asStr(row.lastRefreshDate) ?? asStr(row.last_refresh_date),
    lastRefreshAttemptAt: asStr(row.lastRefreshAttemptAt) ?? asStr(row.last_refresh_attempt_at),
  };
}

/**
 * Reconstruct the nested Planner import payload from the flat backup envelope,
 * converting a legacy (v1/v2) Core `subject_id` / `topic_id` UUID to its
 * canonical @kpss/curriculum key. Never persists a UUID; fails closed when a
 * legacy `soru_cozumu` task carries an unresolvable subject reference.
 */
async function buildPlannerImportDays(
  tx: RlsTx,
  userId: string,
  data: LegacyExportedData,
): Promise<PlannerProgramDayDto[]> {
  const version = data.version ?? 1;
  const rawDays = data.programDays as ReadonlyArray<Record<string, unknown>>;
  const rawTasks = data.tasks as ReadonlyArray<Record<string, unknown>>;

  type Keys = { subjectKey: string | null; topicKey: string | null };
  const keysByTask = new Map<string, Keys>();

  if (version >= 3) {
    for (const t of rawTasks) {
      const subjectKey = asStr(t.subjectKey);
      const topicKey = asStr(t.topicKey);
      if (subjectKey && !getSubjectByKey(subjectKey)) {
        throw new Error(`İçe aktarım: bilinmeyen ders anahtarı "${subjectKey}".`);
      }
      if (subjectKey && topicKey && !hasTopic(subjectKey, topicKey)) {
        throw new Error(`İçe aktarım: bilinmeyen konu anahtarı "${subjectKey}/${topicKey}".`);
      }
      keysByTask.set(t.id as string, { subjectKey, topicKey });
    }
  } else {
    const subjectIds = [
      ...new Set(rawTasks.map((t) => asStr(t.subjectId)).filter((v): v is string => v !== null)),
    ];
    const topicIds = [
      ...new Set(rawTasks.map((t) => asStr(t.topicId)).filter((v): v is string => v !== null)),
    ];

    const subjectRows = subjectIds.length
      ? await tx.select({ id: subjects.id, name: subjects.name }).from(subjects).where(inArray(subjects.id, subjectIds))
      : [];
    const topicRows = topicIds.length
      ? await tx
          .select({ id: topics.id, name: topics.name, subjectId: topics.subjectId })
          .from(topics)
          .where(inArray(topics.id, topicIds))
      : [];

    const subjectKeyByCoreId = new Map<string, string>();
    for (const s of subjectRows) {
      const key = resolveSubjectKey(s.name);
      if (key) subjectKeyByCoreId.set(s.id, key);
    }
    const topicKeysByCoreId = new Map<string, Keys>();
    for (const tp of topicRows) {
      const sk = subjectKeyByCoreId.get(tp.subjectId) ?? null;
      const tk = sk
        ? (CANONICAL_TOPICS.find((c) => c.subjectKey === sk && c.name === tp.name)?.key ?? null)
        : null;
      topicKeysByCoreId.set(tp.id, { subjectKey: sk, topicKey: tk });
    }

    for (const t of rawTasks) {
      const sid = asStr(t.subjectId);
      const tid = asStr(t.topicId);
      let subjectKey: string | null = null;
      let topicKey: string | null = null;
      if (sid) {
        subjectKey = subjectKeyByCoreId.get(sid) ?? null;
        if (!subjectKey && t.type === "soru_cozumu") {
          throw new Error(
            `İçe aktarım: bir soru çözümü görevi (${asStr(t.title) ?? String(t.id)}) kanonik olmayan bir dersi işaret ediyor; yedek Planner'a alınamadı.`,
          );
        }
      }
      if (tid) {
        const resolved = topicKeysByCoreId.get(tid);
        if (resolved && resolved.subjectKey === subjectKey) topicKey = resolved.topicKey;
      }
      keysByTask.set(t.id as string, { subjectKey, topicKey });
    }
  }

  const tasksByDay = new Map<string, PlannerTaskDto[]>();
  for (const t of rawTasks) {
    const dayId = t.programDayId as string;
    const keys = keysByTask.get(t.id as string) ?? { subjectKey: null, topicKey: null };
    const list = tasksByDay.get(dayId) ?? [];
    list.push({
      id: t.id as string,
      programDayId: dayId,
      userId,
      subjectKey: keys.subjectKey,
      topicKey: keys.topicKey,
      type: t.type as PlannerTaskDto["type"],
      title: t.title as string,
      targetQuestions: t.targetQuestions == null ? null : Number(t.targetQuestions),
      status: t.status as PlannerTaskDto["status"],
      cancelNote: asStr(t.cancelNote),
      carriedFromTaskId: asStr(t.carriedFromTaskId),
      carryCount: Number(t.carryCount ?? 0),
      sortOrder: Number(t.sortOrder ?? 0),
      completedAt: asStr(t.completedAt),
    });
    tasksByDay.set(dayId, list);
  }

  return rawDays.map((d) => {
    const rawDate = asStr(d.date) ?? "";
    return {
      id: d.id as string,
      userId,
      date: rawDate.length >= 10 ? rawDate.slice(0, 10) : rawDate,
      dayNumber: Number(d.dayNumber),
      phase: d.phase as PlannerProgramDayDto["phase"],
      isBuffer: Boolean(d.isBuffer),
      isExamDay: Boolean(d.isExamDay),
      isRestDay: Boolean(d.isRestDay),
      note: asStr(d.note),
      closedAt: asStr(d.closedAt),
      tasks: tasksByDay.get(d.id as string) ?? [],
    };
  });
}

/**
 * The Planner import is idempotent (ON CONFLICT (id) DO NOTHING, never
 * updates/deletes), so re-running a restore that partially failed on the Core
 * side is safe. Still reject if the Planner account already holds a program day
 * that is NOT part of this backup — that would be foreign data.
 */
async function assertPlannerImportable(
  authToken: string,
  incomingDayIds: Set<string>,
): Promise<void> {
  const overview = await plannerServiceClient.getProgramOverview(authToken);
  if (overview.totalDays === 0) return;
  if (overview.days.some((d) => !incomingDayIds.has(d.id))) {
    throw new Error(
      "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut program verisi korunmak üzere reddedildi.",
    );
  }
}

export async function importDataJsonCore(
  tx: RlsTx,
  userId: string,
  data: LegacyExportedData,
  /** User JWT — the ONLY Planner transport for the restore. */
  authToken: string,
  /** Yalnızca testler için — diğer `resnapshotDay` çağıranlarıyla AYNI enjeksiyon deseni. Production'da hiç geçilmez. */
  resnapshotHooks?: ResnapshotDayHooks,
): Promise<void> {
  // C-04 (BOUND-01) — toplam iş tavanı. Her dizi kendi `.max()`ının altında
  // olsa bile toplamın sınırlı kalmasını garanti eder. Şema doğrulaması
  // adapter'da (`actions/data-import.ts`) çalışır; burası çekirdeğin KENDİ
  // savunmasıdır — çekirdek ileride başka bir çağıran tarafından
  // (şemadan geçmeden) kullanılsa bile sınırlar korunur.
  const totalRows =
    data.settings.length +
    (data.userTopicProgress?.length ?? 0) +
    (data.topics?.length ?? 0) +
    data.programDays.length +
    data.tasks.length +
    data.studySessions.length +
    data.exams.length +
    data.examSubjectResults.length +
    data.examTopicResults.length +
    data.wrongAnswers.length +
    data.srItems.length +
    data.srReviews.length +
    data.insights.length +
    data.dailyMetrics.length;
  if (totalRows > MAX_IMPORT_TOTAL_ROWS) {
    throw new Error(
      `İçe aktarım çok büyük: toplam ${totalRows} satır, üst sınır ${MAX_IMPORT_TOTAL_ROWS}. Senkron içe aktarım bu boyutu desteklemiyor.`,
    );
  }

  // `resnapshotDay` importta SIRAYLA çalışan tek O(n) döngüsüdür (aşağıya
  // bkz.) — dizi uzunluğundan bağımsız olarak DISTINCT tarih sayısıyla
  // sınırlanır.
  const affectedDates = [...new Set(data.studySessions.map((s) => s.date as string))].sort();
  if (affectedDates.length > MAX_IMPORT_RESNAPSHOT_DATES) {
    throw new Error(
      `İçe aktarım çok büyük: ${affectedDates.length} farklı çalışma günü, üst sınır ${MAX_IMPORT_RESNAPSHOT_DATES}.`,
    );
  }

  const empty = await isAccountEmpty(tx, userId);
  if (!empty) {
    throw new Error(
      "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut veri korunmak üzere reddedildi.",
    );
  }

  // PLANNER-CUTOVER-CLOSE-A — reconstruct + validate the Planner slice before
  // any write. Legacy UUID curriculum refs are converted to canonical keys here
  // (never persisted as UUIDs); an unresolvable required ref fails the restore.
  const plannerDays = await buildPlannerImportDays(tx, userId, data);
  await assertPlannerImportable(authToken, new Set(plannerDays.map((d) => d.id)));

  const withOwner = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => ({ ...r, userId }));

  if (data.settings.length > 0) {
    const imported = await settingsServiceClient.importSettings(
      authToken,
      toSettingsImportRequest(data.settings[0] as unknown as Record<string, unknown>),
    );
    if (!imported) {
      throw new Error("Settings import failed.");
    }
  }

  // program_days + tasks are restored through the Planner service — its own DB,
  // its own transaction (initial tasks first, then carried by carryCount asc, so
  // carried_from_task_id lineage stays valid). Idempotent (ON CONFLICT DO
  // NOTHING); a later Core failure leaves the Planner program intact and a retry
  // re-runs this as a no-op.
  if (plannerDays.length > 0) {
    await plannerServiceClient.importProgram(authToken, plannerDays);
  }

  if (data.studySessions.length > 0) {
    // Core `study_sessions` is a frozen legacy table (Progress owns sessions at
    // runtime — a PROGRESS-EXPORT-IMPORT-CUTOVER concern). Its `(task_id, user_id)`
    // FK targets Core `tasks`, which this restore no longer populates, so the
    // task link is dropped here. The task↔session relationship is re-derived by
    // the Planner service from Progress question totals, not from this column.
    await tx
      .insert(studySessions)
      .values(withOwner(data.studySessions).map((s) => ({ ...s, taskId: null })));
  }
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
    // otomatik TAZE bir "yanlis" sr_items satırı açtı. Bunlar, birazdan
    // eklenecek gerçek dışa-aktarılmış sr_items ile `unique(wrong_answer_
    // id)` kısıtında çakışır; sadakat için önce silinir.
    // C-04: eskiden yanlış BAŞINA bir DELETE round-trip'i vardı ve WHERE
    // yalnızca `wrong_answer_id` ile eşleşiyordu. Artık tek batch DELETE +
    // AÇIK `user_id` predikatı.
    const importedWrongAnswerIds = data.wrongAnswers.map((r) => r.id as string);
    await tx
      .delete(srItems)
      .where(and(eq(srItems.userId, userId), inArray(srItems.wrongAnswerId, importedWrongAnswerIds)));
  }

  // P1-B: user_topic_progress — v2'de doğrudan, v1 (legacy) export'ta
  // `topics`'ten türetilir. INSERT, `trg_topic_create_sr`i tetikleyip
  // (is_completed=true satırlar için) TAZE bir "konu" sr_items satırı
  // açabilir — wrong_answers ile birebir aynı çakışma deseni: birazdan
  // eklenecek gerçek dışa-aktarılmış sr_items ile `unique(user_id, topic_
  // id) where ref_type='konu' and status='aktif'` kısıtında çakışmaması
  // için önce temizlenir.
  //
  // P1-G Exit Gate #2 — YUKARIDAKİ `studySessions`/`srItems` insert'leri
  // artık (0028'in invalidation trigger'ları sayesinde) BU noktaya
  // gelmeden önce aynı (user, topic) için zaten bir `user_topic_progress`
  // stub satırı (dirty, `mastery_calculated_at=NULL`) yaratmış olabilir —
  // düz `.insert()` bu durumda `unique(user_id, topic_id)` ihlaliyle
  // patlar. Dışa aktarılan (otoriter) değerler bu stub'ın ÜZERİNE yazılır
  // (`mastery_input_version`'a DOKUNULMAZ — trigger'ın bıraktığı değer
  // korunur, import bir "input mutasyonu" değildir).
  const userTopicProgressRows =
    data.userTopicProgress && data.userTopicProgress.length > 0
      ? withOwner(data.userTopicProgress)
      : data.topics
        ? deriveLegacyUserTopicProgress(data.topics, userId)
        : [];

  if (userTopicProgressRows.length > 0) {
    await tx
      .insert(userTopicProgress)
      .values(userTopicProgressRows as (typeof userTopicProgress.$inferInsert)[])
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: {
          isCompleted: sql`excluded.is_completed`,
          masteryScore: sql`excluded.mastery_score`,
          masteryComponents: sql`excluded.mastery_components`,
          masteryCalculatedAt: sql`excluded.mastery_calculated_at`,
        },
      });
    // C-04 — EN KRİTİK sahiplik düzeltmesi. `topic_id` GLOBAL katalog
    // kimliğidir (tüm kullanıcılarda ortaktır), bu yüzden tek başına ASLA
    // yeterli bir predikat değildir: `user_id` olmadan bu DELETE, elevated
    // (service-role) bir executor altında o konuya ait TÜM kullanıcıların
    // sr_items satırlarını silerdi. Eskiden bunu yalnızca RLS engelliyordu.
    // Artık uygulama katmanı da açıkça kısıtlar + tek batch DELETE.
    const importedTopicIds = userTopicProgressRows.map((r) => r.topicId as string);
    await tx
      .delete(srItems)
      .where(and(eq(srItems.userId, userId), inArray(srItems.topicId, importedTopicIds)));
  }

  if (data.srItems.length > 0) await tx.insert(srItems).values(withOwner(data.srItems));

  if (data.srReviews.length > 0) {
    await tx.insert(srReviews).values(withOwner(data.srReviews));
    // `trg_wa_resolve` (Bölüm 11.3) her sr_reviews INSERT'inde ilgili
    // "yanlis" kaydının `consecutive_correct`/`status`unu yeniden hesaplar.
    // Orijinal sıralama/yarış koşulları tam olarak yeniden üretilemeyeceğinden
    // (bkz. export sorgusundaki `orderBy(reviewedAt)`), dışa aktarılan kesin
    // değerler burada otoriter olarak geri yazılır (sadakat garantisi).
    // C-04: eskiden yanlış BAŞINA bir UPDATE round-trip'i vardı ve WHERE
    // yalnızca `wrong_answers.id` ile eşleşiyordu. Artık tek batch statement +
    // AÇIK `user_id` predikatı.
    if (data.wrongAnswers.length > 0) {
      const rows = sql.join(
        data.wrongAnswers.map(
          (wa) =>
            sql`(${wa.id as string}::uuid, ${wa.status as string}::wa_status, ${wa.consecutiveCorrect as number}::smallint)`,
        ),
        sql`, `,
      );
      await tx.execute(sql`
        update wrong_answers as w
        set status = v.status, consecutive_correct = v.consecutive_correct
        from (values ${rows}) as v(id, status, consecutive_correct)
        where w.id = v.id and w.user_id = ${userId}
      `);
    }
  }

  if (data.insights.length > 0) await tx.insert(insights).values(withOwner(data.insights));
  if (data.dailyMetrics.length > 0) await tx.insert(dailyMetrics).values(withOwner(data.dailyMetrics));

  // P1-G Exit Gate #2 — yukarıdaki ham `dailyMetrics` INSERT'i dışa
  // aktarılan değerleri OLDUĞU GİBİ geri yazar (sadakat) ama bu değerler
  // `resnapshotDay`'in canonical türetme mantığından GEÇMEMİŞTİR. TÜM ilgili
  // tablolar yazıldıktan (Planner import + Core study_sessions) SONRA, içe
  // aktarılan her study_sessions tarihi için `resnapshotDay` çağrılır — bu
  // tarihlerdeki `dailyMetrics` değerini ham import'un ÜZERİNE güncel canonical
  // türetmeyle YENİDEN yazar. Yalnızca `dailyMetrics`'te olup hiç
  // `study_sessions`'ı olmayan tarihler ham import değerinde KALIR.
  //
  // PLANNER-CUTOVER-CLOSE-A — resnapshot girdileri:
  //   Planner ham state (tasksTotal/carried/phase/buffer/rest) -> Planner API
  //   Progress ham state (gün toplamları/aktivite) -> Core study_sessions (tx)
  // ZERO Core program_days / tasks okuması (bkz. import-resnapshot-inputs.ts).
  const resnapshotInputs = importResnapshotInputProvider(tx, authToken);
  for (const date of affectedDates) {
    await resnapshotDay(tx, userId, date, resnapshotInputs, resnapshotHooks);
  }
}
