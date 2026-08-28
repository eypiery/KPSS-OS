import { inArray } from "drizzle-orm";
import { z } from "zod";
import {
  CANONICAL_TOPICS,
  getSubjectByKey,
  hasTopic,
  resolveSubjectKey,
} from "@kpss/curriculum";
import type {
  InsightDto,
  PlannerProgramDayDto,
  PlannerTaskDto,
  SettingsImportRequest,
  ThemePreference,
} from "@kpss/contracts";
import type { RlsTx } from "@/db/rls-client";
import { subjects, topics } from "@/db/schema";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";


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
export type LegacyExportedData = {
  version?: number;
  exportedAt?: string;
  settings: unknown[];
  userTopicProgress?: unknown[];
  subjects?: unknown[];
  topics?: unknown[];
  /** v3: ExportedProgramDay[]; v1/v2: Core-shaped program_days rows. */
  programDays: unknown[];
  /** v3: PlannerTaskDto[]; v1/v2: Core-shaped tasks rows (subject_id / topic_id UUIDs). */
  tasks: unknown[];
  studySessions: unknown[];
  exams: unknown[];
  examSubjectResults: unknown[];
  examTopicResults: unknown[];
  wrongAnswers: unknown[];
  srItems: unknown[];
  srReviews: unknown[];
  insights: unknown[];
  dailyMetrics: unknown[];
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
  legacyTopics: readonly unknown[],
  userId: string,
): Record<string, unknown>[] {
  return (legacyTopics as Record<string, unknown>[])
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
 * EXAMS-RESIDUAL-CUTOVER-A — all domain tables (planner, settings, progress, insights, exams)
 * are now cut over to their respective microservices.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function isAccountEmpty(_tx: RlsTx, _userId: string): Promise<boolean> {
  return true;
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
 * CURRICULUM-IDENTITY-NORMALIZE-A — the Progress slice of a legacy (v1/v2)
 * backup carries environment-specific Core `subject_id` / `topic_id` UUIDs on
 * `studySessions` / `wrongAnswers` / `srItems` / `userTopicProgress`. The
 * Progress service now stores canonical @kpss/curriculum keys, so those rows are
 * translated here — the ONE clearly-isolated legacy path that still reads Core
 * taxonomy (`subjects` / `topics`), exactly like `buildPlannerImportDays`. A v3+
 * backup already carries canonical keys and skips this entirely. Rows whose
 * curriculum reference cannot be resolved keep their original value untouched
 * (the Progress import's own constraints/validation are the final gate) — the
 * restore is never silently dropped.
 */
async function normalizeLegacyProgressCurriculumIds(
  tx: RlsTx,
  data: LegacyExportedData,
  userTopicProgressRows: readonly Record<string, unknown>[],
): Promise<{
  studySessions: unknown[];
  wrongAnswers: unknown[];
  srItems: unknown[];
  userTopicProgress: unknown[];
}> {
  const version = data.version ?? 1;
  const passthrough = {
    studySessions: data.studySessions ?? [],
    wrongAnswers: data.wrongAnswers ?? [],
    srItems: data.srItems ?? [],
    userTopicProgress: [...userTopicProgressRows],
  };
  if (version >= 3) return passthrough;

  const rows: Record<string, unknown>[] = [
    ...((data.studySessions ?? []) as Record<string, unknown>[]),
    ...((data.wrongAnswers ?? []) as Record<string, unknown>[]),
    ...((data.srItems ?? []) as Record<string, unknown>[]),
    ...userTopicProgressRows,
  ];
  const subjectIds = [...new Set(rows.map((r) => asStr(r.subjectId)).filter((v): v is string => v !== null))];
  const topicIds = [...new Set(rows.map((r) => asStr(r.topicId)).filter((v): v is string => v !== null))];
  if (subjectIds.length === 0 && topicIds.length === 0) return passthrough;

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
  const topicKeyByCoreId = new Map<string, string>();
  for (const tp of topicRows) {
    const sk = subjectKeyByCoreId.get(tp.subjectId);
    const tk = sk ? CANONICAL_TOPICS.find((c) => c.subjectKey === sk && c.name === tp.name)?.key : undefined;
    if (tk) topicKeyByCoreId.set(tp.id, tk);
  }

  const remap = <T extends Record<string, unknown>>(list: readonly T[]): T[] =>
    list.map((row) => {
      const sid = asStr(row.subjectId);
      const tid = asStr(row.topicId);
      const next: Record<string, unknown> = { ...row };
      if (sid && subjectKeyByCoreId.has(sid)) next.subjectId = subjectKeyByCoreId.get(sid);
      if (tid && topicKeyByCoreId.has(tid)) next.topicId = topicKeyByCoreId.get(tid);
      return next as T;
    });

  return {
    studySessions: remap((data.studySessions ?? []) as Record<string, unknown>[]),
    wrongAnswers: remap((data.wrongAnswers ?? []) as Record<string, unknown>[]),
    srItems: remap((data.srItems ?? []) as Record<string, unknown>[]),
    userTopicProgress: remap([...userTopicProgressRows]),
  };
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

  if (data.settings.length > 0) {
    const imported = await settingsServiceClient.importSettings(
      authToken,
      toSettingsImportRequest(data.settings[0] as unknown as Record<string, unknown>),
    );
    if (!imported) {
      throw new Error("Settings import failed.");
    }
  }

  // program_days + tasks are restored through the Planner service
  if (plannerDays.length > 0) {
    await plannerServiceClient.importProgram(authToken, plannerDays);
  }

  // PROGRESS-RESIDUAL-CUTOVER-A — Progress slice is restored through the Progress service.
  // CURRICULUM-IDENTITY-NORMALIZE-A — a legacy (v1/v2) backup's Core subject/topic
  // UUIDs are translated to canonical @kpss/curriculum keys before the write; a v3+
  // backup already carries keys and passes straight through.
  const rawUserTopicProgressRows = (
    data.userTopicProgress && data.userTopicProgress.length > 0
      ? data.userTopicProgress
      : data.topics
        ? deriveLegacyUserTopicProgress(data.topics, userId)
        : []
  ) as Record<string, unknown>[];

  const progressSlice = await normalizeLegacyProgressCurriculumIds(tx, data, rawUserTopicProgressRows);

  const progressImportRes = await progressServiceClient.importProgress(authToken, {
    userTopicProgress:
      progressSlice.userTopicProgress as unknown as import("@kpss/contracts").TopicProgressDto[],
    studySessions: progressSlice.studySessions as unknown as import("@kpss/contracts").StudySessionDto[],
    wrongAnswers: progressSlice.wrongAnswers as unknown as import("@kpss/contracts").WrongAnswerDto[],
    srItems: progressSlice.srItems as unknown as import("@kpss/contracts").SrItemDto[],
    srReviews: (data.srReviews ?? []) as unknown as import("@kpss/contracts").SrReviewBackupDto[],
  });

  if (!progressImportRes || !progressImportRes.success) {
    throw new Error("Progress import failed.");
  }

  // EXAMS-RESIDUAL-CUTOVER-A — Practice Exams slice is restored through the Exams service
  // (its own DB, its own transaction). Zero Core Exams writes.
  if (
    (data.exams && data.exams.length > 0) ||
    (data.examSubjectResults && data.examSubjectResults.length > 0) ||
    (data.examTopicResults && data.examTopicResults.length > 0)
  ) {
    const examsImportRes = await examsServiceClient.importBackup(authToken, {
      exams: (data.exams ?? []) as import("@kpss/contracts").ExamImportRowDto[],
      examSubjectResults: (data.examSubjectResults ?? []) as import("@kpss/contracts").ExamSubjectResultImportRowDto[],
      examTopicResults: (data.examTopicResults ?? []) as import("@kpss/contracts").ExamTopicResultImportRowDto[],
    });
    if (!examsImportRes || !examsImportRes.success) {
      throw new Error("Exams import failed.");
    }
  }

  // INSIGHTS-CUTOVER-A — persisted insights are restored through the Analytics
  // service (its own DB, its own transaction). Zero Core `insights` write.
  if (data.insights.length > 0) {
    const res = await analyticsServiceClient.importInsightsBackup(
      authToken,
      data.insights as unknown as InsightDto[],
    );
    if (!res.success) throw new Error("Insights import failed.");
  }

  // DAILY-METRICS-NONCRON-CUTOVER-A — the legacy `dailyMetrics` backup field is
  // accepted for backward compatibility with older exports but is never
  // persisted to Core: canonical state comes from the domain imports above
  // (Planner/Progress/Settings/Insights); any consumer needing a derived
  // `daily_metrics`-shaped snapshot reads it live via `getTodayComputedMetrics`
  // (`lib/derived-daily-metrics.ts`) or re-exports it (`data-export.ts`).
  // `data.dailyMetrics` is intentionally unused here.
}

