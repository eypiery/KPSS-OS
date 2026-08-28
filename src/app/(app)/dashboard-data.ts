import "server-only";
import { cache } from "react";
import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { getTodayComputedMetrics } from "@/lib/derived-daily-metrics";
import { trtToday } from "@/lib/trt-date";
import { getReviewQueueCount } from "./tekrarlar/data";


export { getReviewQueueCount };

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

export type DashboardTask = {
  id: string;
  title: string;
  type: string;
  status: string;
};

export type AtRiskTopic = { id: string; label: string };

export type WeekSummary = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  reviewsDone: number;
  reviewsDue: number;
};

export type ActiveInsight = {
  id: string;
  title: string;
  body: string;
  severity: "bilgi" | "uyari" | "kritik";
};

export type ExamTrend = { latestNet: number; previousNet: number | null };

export type DashboardCore = {
  todayTasks: DashboardTask[];
  atRiskTopics: AtRiskTopic[];
  weekSummary: WeekSummary | null;
  disciplineScore: number | null;
  streak: number | null;
};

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
export const getActiveInsight = cache(async (): Promise<ActiveInsight | null> => {
  // INSIGHTS-CUTOVER-A — the dashboard strip reads the persisted insights from
  // the Analytics service (never Core). Failure → null (empty strip), no fallback.
  const token = await getOwnerToken();
  if (!token) return null;

  const [top] = await analyticsServiceClient.listActiveInsights(token);
  if (!top) return null;
  return { id: top.id, title: top.title, body: top.body, severity: top.severity };
});

export type ProgramStartInfo = { startsInDays: number; startDate: string } | null;

/**
 * QA bulgusu (High #3) — program henüz başlamadan önce (bugün < ilk
 * `program_days.date`) Dashboard/Günlük/TopBar sessizce "planlı görev yok"
 * gösteriyordu; kullanıcı bunun bir hata mı yoksa programın henüz
 * başlamamış olması mı olduğunu ayırt edemiyordu. `cache()` — TopBar
 * (`(app)/layout.tsx`) ve Dashboard/Günlük sayfaları aynı istek içinde
 * ayrı ayrı çağırsa da sorgu tek sefer çalışır (bkz. `getActiveInsight`
 * aynı desen).
 */
export const getProgramStartInfo = cache(async (): Promise<ProgramStartInfo> => {
  const token = await getOwnerToken();
  if (!token) return null;

  try {
    const overview = await plannerServiceClient.getProgramOverview(token);
    const startDate = overview.days[0]?.date;
    if (!startDate) return null;
    const today = trtToday();
    const daysUntil = Math.round(
      (Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
    );
    if (daysUntil <= 0) return null;
    return { startsInDays: daysUntil, startDate };
  } catch {
    return null;
  }
});

/**
 * Bölüm 15.1 "Trend" kartı — son iki denemenin toplam net'i (`exam_subject_results.net`
 * generated column'ının deneme başına toplamı). Yalnızca deneme verisi
 * biriktikçe (S3'ten beri) dolar; tek deneme varsa `previousNet` null kalır
 * ve kart "henüz karşılaştırma yok" der (boş durum, Bölüm 26.2).
 */
export const getExamTrend = cache(async (): Promise<ExamTrend | null> => {
  const token = await getOwnerToken();
  if (!token) return null;

  try {
    const res = await examsServiceClient.listExams(token, { limit: 2 });
    const items = res?.items ?? [];
    if (items.length === 0) return null;
    return { latestNet: items[0].totalNet, previousNet: items[1]?.totalNet ?? null };
  } catch {
    return null;
  }
});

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
export const getDashboardCore = cache(async (): Promise<DashboardCore> => {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY_CORE;

  const token = await getOwnerToken();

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
      token ? plannerServiceClient.getToday(token) : Promise.resolve(null),
      token
        ? plannerServiceClient.getRangeSummary(token, weekFrom, weekTo)
        : Promise.resolve(null),
      token ? progressServiceClient.getDueReviews(token) : Promise.resolve(null),
      token ? progressServiceClient.getDailyActivity(token, weekTo) : Promise.resolve([]),
      token ? getTodayComputedMetrics(userId, token) : Promise.resolve(null),
    ]);

    const catalogMap = new Map<string, { topicName: string; subjectName: string }>();
    for (const t of CANONICAL_TOPICS) {
      const subj = getSubjectByKey(t.subjectKey);
      const subjName = subj?.name ?? "Ders";
      catalogMap.set(t.key, { topicName: t.name, subjectName: subjName });
      catalogMap.set(t.name, { topicName: t.name, subjectName: subjName });
    }

    const atRiskTopics: AtRiskTopic[] = (dueReviewsRes?.items ?? [])
      .slice(0, 3)
      .map((item) => {
        const cat = catalogMap.get(item.topicId ?? "");
        return {
          id: item.id,
          label: cat ? `${cat.subjectName} · ${cat.topicName}` : "Tekrar maddesi",
        };
      });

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

    return {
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
  } catch {
    return EMPTY_CORE;
  }
});
