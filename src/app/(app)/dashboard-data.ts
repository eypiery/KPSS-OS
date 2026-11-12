import "server-only";
import { cache } from "react";
import type { LearnerHomeCausalResponse, LearnerHomeTileName } from "@kpss/contracts";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { readApiServiceClient } from "@/lib/api-edge/read-api-client";
import { readCausalHighwater } from "@/lib/causal-highwater";
import { getTodayComputedMetrics } from "@/lib/derived-daily-metrics";
import { trtToday } from "@/lib/trt-date";
import {
  renderAtRiskLabel,
  type ActiveInsight,
  type AtRiskTopic,
  type DashboardCore,
  type DashboardTask,
  type DashboardTileValues,
  type ExamTrend,
  type ProgramStartInfo,
} from "@/lib/learner-home/dashboard-tiles";
import { readLearnerHomeFlags } from "@/lib/learner-home/flags";
import { routeLearnerHomeTiles } from "@/lib/learner-home/routing";
import { readPreparationScopedLearnerHome } from "@/lib/preparation/learner-home-scope";
import { reportInvalidLearnerHomeFlags, scheduleLearnerHomeComparison } from "@/lib/learner-home/compare-runner";
import type { LearnerHomeFanOutTiles } from "@/lib/learner-home/compare";
import { getReviewQueueCountRead as getFanOutReviewQueueCountRead } from "./tekrarlar/data";

// W4-P / W4-Q: the dashboard types now live with the read-model adapter; re-exported unchanged for every consumer.
export type {
  ActiveInsight,
  AtRiskTopic,
  DashboardCore,
  DashboardTask,
  ExamTrend,
  ProgramStartInfo,
  WeekSummary,
} from "@/lib/learner-home/dashboard-tiles";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

async function getOwnerToken(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  return (await getAuthenticatedUserToken()) ?? null;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** A fan-out owner read: its dashboard value, and whether the owner actually answered (`false` = outage fallback). */
interface FanOutRead<T> {
  readonly value: T;
  readonly ok: boolean;
}

/** The tiles of the dashboard's core bundle (one owner-read group, `fanOutDashboardCore`). */
const CORE_TILES = ["todayTasks", "atRiskTopics", "weekSummary", "disciplineScore", "streak"] as const;

const EMPTY_CORE: DashboardCore = {
  todayTasks: [],
  atRiskTopics: [],
  weekSummary: null,
  disciplineScore: null,
  streak: null,
};

/**
 * Bölüm 22 yaşam döngüsü — "Dashboard şeridi yalnızca en yüksek şiddetli
 * aktif içgörüyü gösterir": kritik > uyari > bilgi, eşitlikte en yeni.
 * Üst çubuk rozeti (`app-shell.tsx`) ve Dashboard şeridi (`page.tsx`) aynı
 * fonksiyonu ayrı ayrı çağırır (layout ile page farklı RSC ağaçlarıdır —
 * S1'in `getExamDaysLeft` deseniyle tutarlı); `cache()` bu iki çağrıyı tek
 * istek içinde tek bir DB sorgusuna indirger (Server Action'lar arasında
 * paylaşılmaz — bkz. `lib/supabase/server.ts`teki `getAuthenticatedUser`).
 */
const fanOutActiveInsight = cache(async (): Promise<ActiveInsight | null> => {
  // INSIGHTS-CUTOVER-A — the dashboard strip reads the persisted insights from
  // the Analytics service (never Core). Failure → null (empty strip), no fallback.
  const token = await getOwnerToken();
  if (!token) return null;

  const [top] = await analyticsServiceClient.listActiveInsights(token);
  if (!top) return null;
  return { id: top.id, title: top.title, body: top.body, severity: top.severity };
});

/**
 * QA bulgusu (High #3) — program henüz başlamadan önce (bugün < ilk
 * `program_days.date`) Dashboard/Günlük/TopBar sessizce "planlı görev yok"
 * gösteriyordu; kullanıcı bunun bir hata mı yoksa programın henüz
 * başlamamış olması mı olduğunu ayırt edemiyordu. `cache()` — TopBar
 * (`(app)/layout.tsx`) ve Dashboard/Günlük sayfaları aynı istek içinde
 * ayrı ayrı çağırsa da sorgu tek sefer çalışır (bkz. `getActiveInsight`
 * aynı desen).
 */
const fanOutProgramStartInfoDetailed = cache(async (): Promise<FanOutRead<ProgramStartInfo>> => {
  const token = await getOwnerToken();
  if (!token) return { value: null, ok: false };

  try {
    const overview = await plannerServiceClient.getProgramOverview(token);
    const startDate = overview.days[0]?.date;
    if (!startDate) return { value: null, ok: true };
    const today = trtToday();
    const daysUntil = Math.round(
      (Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
    );
    if (daysUntil <= 0) return { value: null, ok: true };
    return { value: { startsInDays: daysUntil, startDate }, ok: true };
  } catch {
    return { value: null, ok: false };
  }
});
const fanOutProgramStartInfo = cache(async (): Promise<ProgramStartInfo> => (await fanOutProgramStartInfoDetailed()).value);

/**
 * Bölüm 15.1 "Trend" kartı — son iki denemenin toplam net'i (`exam_subject_results.net`
 * generated column'ının deneme başına toplamı). Yalnızca deneme verisi
 * biriktikçe (S3'ten beri) dolar; tek deneme varsa `previousNet` null kalır
 * ve kart "henüz karşılaştırma yok" der (boş durum, Bölüm 26.2).
 */
const fanOutExamTrendDetailed = cache(async (): Promise<FanOutRead<ExamTrend | null>> => {
  const token = await getOwnerToken();
  if (!token) return { value: null, ok: false };

  try {
    const res = await examsServiceClient.listExams(token, { limit: 2 });
    // The edge client answers `null` for every failure (never a throw): an owner outage, not "no exams".
    if (res === null) return { value: null, ok: false };
    const items = res.items ?? [];
    if (items.length === 0) return { value: null, ok: true };
    return { value: { latestNet: items[0].totalNet, previousNet: items[1]?.totalNet ?? null }, ok: true };
  } catch {
    return { value: null, ok: false };
  }
});
const fanOutExamTrend = cache(async (): Promise<ExamTrend | null> => (await fanOutExamTrendDetailed()).value);

/**
 * Bölüm 6.1/15.1 — Dashboard'un "Bugünün Emri" + "Unutma Riski" +
 * "Hafta Özeti" + "Disiplin" kartlarını besleyen ortak sorgu paketi.
 * `page.tsx` her kartı ayrı bir `<Suspense>` sınırında akıtır (Bölüm 23.4 —
 * sayfa kabuğu hiçbir veriyi beklemeden anında render olur); bu dördü aynı
 * kaynaktan geldiği için TEK `cache()`'li fonksiyon olarak kalır — her biri
 * ayrı bileşenden çağrılsa bile React bu isteğin ömrü boyunca sorguyu bir
 * kez çalıştırır (aksi halde 4 ayrı transaction'a bölünüp az önce
 * konsolide edilen sorgu kazanımı geri kaybedilirdi).
 */
const fanOutDashboardCoreDetailed = cache(async (): Promise<{ core: DashboardCore; unavailable: readonly LearnerHomeTileName[] }> => {
  // W4-P (review finding): which core tiles are owner FAILURES rather than data, for the comparison only; the page
  // still serves exactly `core` (EMPTY_CORE on the catch path, as before).
  const failed = { core: EMPTY_CORE, unavailable: CORE_TILES };
  const userId = await getOwnerUserId();
  if (!userId) return failed;

  const token = await getOwnerToken();
  if (!token) return failed;

  try {
    const today = trtToday();
    const weekFrom = shiftIsoDate(today, -7);
    const weekTo = shiftIsoDate(today, -1);

    // DAILY-METRICS-NONCRON-CUTOVER-A — week totals derive from the Planner
    // API (tasksTotal/tasksCompleted/tasksCarried/questionsTarget, already an
    // aggregated range summary) + the Progress API's per-date activity feed
    // (questionsActual). `reviewsDone`/`reviewsDue` mirror the ONE canonical
    // `daily_metrics` formula (`application/daily-metrics.ts`), which always
    // derives both as 0 for every resnapshotted day — zero Core reads, zero
    // behavior drift from the currently-authoritative formula.
    const [plannerToday, plannerWeek, dueReviewsRes, weekActivity, todayMetric] = await Promise.all([
      plannerServiceClient.getToday(token),
      plannerServiceClient.getRangeSummary(token, weekFrom, weekTo),
      progressServiceClient.getDueReviews(token),
      progressServiceClient.getDailyActivity(token, weekTo),
      getTodayComputedMetrics(userId, token),
    ]);

    // The catalog label rule is shared with the read-model path (`renderAtRiskLabel`, W4-O documented difference 2).
    const atRiskTopics: AtRiskTopic[] = (dueReviewsRes?.items ?? [])
      .slice(0, 3)
      .map((item) => ({ id: item.id, label: renderAtRiskLabel(item.topicId) }));

    const todayTasks: DashboardTask[] = (plannerToday?.programDay?.tasks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      type: t.type,
      status: t.status,
    }));
    const questionsTarget = plannerWeek?.questionsTarget ?? 0;
    const questionsActual = weekActivity
      .filter((a) => a.date >= weekFrom && a.date <= weekTo)
      .reduce((sum, a) => sum + a.totalQuestions, 0);

    const hasWeekData = (plannerWeek?.tasksTotal ?? 0) > 0 || questionsTarget > 0;

    const core: DashboardCore = {
      todayTasks,
      atRiskTopics,
      weekSummary: hasWeekData
        ? {
            tasksCompleted: plannerWeek?.tasksCompleted ?? 0,
            tasksTotal: plannerWeek?.tasksTotal ?? 0,
            tasksCarried: plannerWeek?.tasksCarried ?? 0,
            questionsActual,
            questionsTarget,
            reviewsDone: 0,
            reviewsDue: 0,
          }
        : null,
      disciplineScore: todayMetric?.disciplineScore ?? null,
      streak: todayMetric?.streak ?? null,
    };
    // `getDueReviews` answers `null` for every failure: the at-risk list is then an outage, not "nothing due".
    return { core, unavailable: dueReviewsRes === null ? ["atRiskTopics"] : [] };
  } catch {
    return failed;
  }
});
const fanOutDashboardCore = cache(async (): Promise<DashboardCore> => (await fanOutDashboardCoreDetailed()).core);

/** The fan-out review count (Progress `dueTodayCount + overdueCount`, the documented double count of W4-O difference 1). */
const fanOutReviewQueueCountDetailed = cache(async (): Promise<FanOutRead<number>> => getFanOutReviewQueueCountRead());
const fanOutReviewQueueCount = cache(async (): Promise<number> => (await fanOutReviewQueueCountDetailed()).value);

/**
 * The selective authoritative fallback of a LISTED `reviewQueueCount` (unavailable, warming, behind): the read model's
 * meaning — each due item ONCE. Progress's `dueTodayCount` is every active item due by `today` (overdue included), so
 * it is the single count; `today` is the Istanbul day the read model counts against. Without this the tile would switch
 * to the double count exactly when the learner's own review made it behind (3 → 4 after reviewing one item). The
 * double-counting fan-out stays for the unlisted rollback path and the comparison side only.
 */
const singleCountReviewQueueFallback = cache(async (): Promise<number> => {
  const token = await getOwnerToken();
  if (!token) return 0;
  const due = await progressServiceClient.getDueReviews(token, trtToday()).catch(() => null);
  return due?.dueTodayCount ?? 0;
});

// ---------------------------------------------------------------------------------------------------------------------
// W4-P / W4-Q / W4-S: LearnerHome read model. Per-tile routing (LEARNER_HOME_TILES; W4-S: unset = every tile, an explicit
// value = exactly the listed tiles, `LEARNER_HOME_TILES=` = the full fan-out rollback) and background comparison
// (LEARNER_HOME_COMPARE). docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-P", "W4-Q", "W4-S".
// ---------------------------------------------------------------------------------------------------------------------

/** The flags of this request (read from the environment once per request). */
const learnerHomeFlags = cache(() => {
  const flags = readLearnerHomeFlags();
  reportInvalidLearnerHomeFlags(flags);
  return flags;
});

/**
 * The LearnerHome read model of the signed-in learner, fetched at most once per request (`null` = no learner or the read
 * model is unavailable; the edge client never throws). W4-R: the session's causal highwater (its own committed writes)
 * is passed along when there is one, so a tile whose source has not applied it yet falls back (see `routing.ts`).
 * W3-N7 (§M13.4): with the Preparation adapter flag on, the read is bound to the Spring owner's Preparation choice for
 * this session — a read model scoped to any other Preparation, or no confirmed choice, is `null` (fan-out), see
 * `@/lib/preparation/learner-home-scope`. Flag off: unchanged.
 */
const getLearnerHomeReadModel = cache(async (): Promise<LearnerHomeCausalResponse | null> => {
  const userId = await getOwnerUserId();
  if (!userId) return null;
  const highwater = await readCausalHighwater(userId);
  return readPreparationScopedLearnerHome(() =>
    highwater.length > 0 ? readApiServiceClient.getLearnerHome(userId, highwater) : readApiServiceClient.getLearnerHome(userId),
  );
});

/**
 * The nine fan-out values exactly as the dashboard computes them without any read-model routing, plus the tiles whose
 * owner read failed (W4-P: classified `fanOutUnavailable`, never a read-model mismatch). Residual: the edge clients that
 * turn a failure into an empty value (`listActiveInsights` gives [], `getDailyActivity` gives []) stay indistinguishable
 * from empty data here.
 */
async function collectFanOutTiles(): Promise<LearnerHomeFanOutTiles> {
  const [core, programStart, examTrend, activeInsight, reviewQueueCount] = await Promise.all([
    fanOutDashboardCoreDetailed(),
    fanOutProgramStartInfoDetailed(),
    fanOutExamTrendDetailed(),
    fanOutActiveInsight(),
    fanOutReviewQueueCountDetailed(),
  ]);
  const unavailable = new Set<LearnerHomeTileName>(core.unavailable);
  if (!programStart.ok) unavailable.add("programStart");
  if (!examTrend.ok) unavailable.add("examTrend");
  if (!reviewQueueCount.ok) unavailable.add("reviewQueueCount");
  const values: DashboardTileValues = {
    ...core.core,
    programStart: programStart.value,
    examTrend: examTrend.value,
    activeInsight,
    reviewQueueCount: reviewQueueCount.value,
  };
  return { ...values, unavailable };
}

/**
 * W4-P: once per dashboard load (`getDashboardCore` is the dashboard page's own bundle), start the comparison of the
 * fan-out against the read model in the background when LEARNER_HOME_COMPARE samples this load. The page never awaits it.
 */
const startLearnerHomeComparison = cache(async (): Promise<void> => {
  const flags = learnerHomeFlags();
  if (flags.compare.mode.kind === "off") return;
  if (!(await getOwnerUserId())) return;
  scheduleLearnerHomeComparison(
    { fanOut: collectFanOutTiles, readModel: getLearnerHomeReadModel, today: trtToday },
    { mode: flags.compare.mode },
  );
});

/**
 * Bölüm 6.1/15.1: Dashboard'un "Bugünün Emri" + "Unutma Riski" + "Hafta Özeti" + "Disiplin" kartlarını besleyen ortak
 * paket (bkz. `fanOutDashboardCore`). W4-Q: LEARNER_HOME_TILES'ta listelenen kartlar read model'den gelir; read model yoksa
 * ya da kart `warming` ise o kart fan-out değerine düşer. Fan-out yalnızca en az bir kart read model'den
 * karşılanamadığında çalışır. W4-P: karşılaştırma arka planda başlatılır, sayfayı bekletmez.
 */
export const getDashboardCore = cache(async (): Promise<DashboardCore> => {
  // Never awaited by the page: the comparison runs on its own; a failure to even start it is swallowed.
  void startLearnerHomeComparison().catch(() => undefined);
  return routeLearnerHomeTiles(CORE_TILES, learnerHomeFlags().tiles.tiles, getLearnerHomeReadModel, fanOutDashboardCore);
});

/** Program başlangıç bildirimi (bkz. `fanOutProgramStartInfo`); W4-Q tile `programStart`. */
export const getProgramStartInfo = cache(async (): Promise<ProgramStartInfo> => {
  const routed = await routeLearnerHomeTiles(["programStart"], learnerHomeFlags().tiles.tiles, getLearnerHomeReadModel, async () => ({
    programStart: await fanOutProgramStartInfo(),
  }));
  return routed.programStart;
});

/** Deneme trendi (bkz. `fanOutExamTrend`); W4-Q tile `examTrend`. */
export const getExamTrend = cache(async (): Promise<ExamTrend | null> => {
  const routed = await routeLearnerHomeTiles(["examTrend"], learnerHomeFlags().tiles.tiles, getLearnerHomeReadModel, async () => ({
    examTrend: await fanOutExamTrend(),
  }));
  return routed.examTrend;
});

/** Aktif içgörü şeridi (bkz. `fanOutActiveInsight`); W4-Q tile `activeInsight`. */
export const getActiveInsight = cache(async (): Promise<ActiveInsight | null> => {
  const routed = await routeLearnerHomeTiles(["activeInsight"], learnerHomeFlags().tiles.tiles, getLearnerHomeReadModel, async () => ({
    activeInsight: await fanOutActiveInsight(),
  }));
  return routed.activeInsight;
});

/**
 * Dashboard tekrar kuyruğu göstergesi; W4-Q tile `reviewQueueCount`. Listelenmişken her vadesi gelmiş madde BİR kez sayılır
 * (çift sayım düzeltmesi) — read model'den gelirken de, read model yok / warming / behind olduğunda düştüğü yedekte de
 * (`singleCountReviewQueueFallback`). Listelenmemişken fan-out (`tekrarlar/data.ts`) aynen kalır.
 */
export const getReviewQueueCount = cache(async (): Promise<number> => {
  const listed = learnerHomeFlags().tiles.tiles;
  const fallback = listed.has("reviewQueueCount") ? singleCountReviewQueueFallback : fanOutReviewQueueCount;
  const routed = await routeLearnerHomeTiles(["reviewQueueCount"], listed, getLearnerHomeReadModel, async () => ({
    reviewQueueCount: await fallback(),
  }));
  return routed.reviewQueueCount;
});
