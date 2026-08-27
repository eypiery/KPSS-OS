import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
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
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [row] = await tx.execute<ActiveInsight>(sql`
        select id as "id", title as "title", body as "body", severity::text as "severity"
        from insights
        where user_id = ${userId} and status = 'aktif'
        order by
          case severity when 'kritik' then 3 when 'uyari' then 2 else 1 end desc,
          created_at desc
        limit 1
      `);
      return row ?? null;
    });
  } catch {
    return null;
  }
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
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    const rows = await withRlsDb(userId, (tx) =>
      tx.execute<{ totalNet: number }>(sql`
        select sum(esr.net)::float as "totalNet"
        from exams e
        join exam_subject_results esr on esr.exam_id = e.id
        where e.user_id = ${userId}
        group by e.id, e.date
        order by e.date desc, e.created_at desc
        limit 2
      `),
    );
    if (rows.length === 0) return null;
    return { latestNet: rows[0].totalNet, previousNet: rows[1]?.totalNet ?? null };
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
    // PLANNER-CUTOVER-A: today's tasks + weekly question target come from the
    // Planner API; the rest (daily_metrics rollup, SR risk) reads Core directly.
    const today = trtToday();
    const weekFrom = shiftIsoDate(today, -7);
    const weekTo = shiftIsoDate(today, -1);

    const [plannerToday, plannerWeek, atRiskTopics, [weekTotals], [latestMetric]] = await Promise.all([
      token ? plannerServiceClient.getToday(token) : Promise.resolve(null),
      token
        ? plannerServiceClient.getRangeSummary(token, weekFrom, weekTo)
        : Promise.resolve(null),
      withRlsDb(userId, async (tx) => {
        const overdue = await tx.execute<AtRiskTopic>(sql`
          select
            si.id as "id",
            coalesce(s.name || ' · ' || t.name, wa.correct_reasoning, 'Tekrar maddesi') as "label"
          from sr_items si
          left join topics t on t.id = si.topic_id
          left join subjects s on s.id = t.subject_id
          left join wrong_answers wa on wa.id = si.wrong_answer_id
          where si.user_id = ${userId} and si.status = 'aktif' and si.next_review_date < app_today()
          order by si.next_review_date asc
          limit 3
        `);
        if (overdue.length >= 3) return overdue;

        const lowMastery = await tx.execute<AtRiskTopic>(sql`
          select tp.id as "id", s.name || ' · ' || tp.name as "label"
          from topics tp
          join subjects s on s.id = tp.subject_id
          left join user_topic_progress utp on utp.topic_id = tp.id and utp.user_id = ${userId}
          where coalesce(utp.mastery_score, 0) < 40
          order by coalesce(utp.mastery_score, 0) asc
          limit ${3 - overdue.length}
        `);
        return [...overdue, ...lowMastery];
      }),
      withRlsDb(userId, (tx) =>
        tx.execute<{
          tasksCompleted: number;
          tasksTotal: number;
          tasksCarried: number;
          questionsActual: number;
          reviewsDone: number;
          reviewsDue: number;
        }>(sql`
          select
            coalesce(sum(tasks_completed), 0)::int as "tasksCompleted",
            coalesce(sum(tasks_total), 0)::int as "tasksTotal",
            coalesce(sum(tasks_carried), 0)::int as "tasksCarried",
            coalesce(sum(total_questions), 0)::int as "questionsActual",
            coalesce(sum(reviews_done), 0)::int as "reviewsDone",
            coalesce(sum(reviews_due), 0)::int as "reviewsDue"
          from daily_metrics
          where user_id = ${userId} and date >= app_today() - 7 and date < app_today()
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ disciplineScore: number | null; streak: number }>(sql`
          select discipline_score as "disciplineScore", streak as "streak"
          from daily_metrics
          where user_id = ${userId}
          order by date desc
          limit 1
        `),
      ),
    ]);

    const todayTasks: DashboardTask[] = (plannerToday?.programDay?.tasks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      type: t.type,
      status: t.status,
    }));
    const questionsTarget = plannerWeek?.questionsTarget ?? 0;

    const hasWeekData = weekTotals.tasksTotal > 0 || questionsTarget > 0 || weekTotals.reviewsDue > 0;

    return {
      todayTasks,
      atRiskTopics,
      weekSummary: hasWeekData
        ? {
            tasksCompleted: weekTotals.tasksCompleted,
            tasksTotal: weekTotals.tasksTotal,
            tasksCarried: weekTotals.tasksCarried,
            questionsActual: weekTotals.questionsActual,
            questionsTarget,
            reviewsDone: weekTotals.reviewsDone,
            reviewsDue: weekTotals.reviewsDue,
          }
        : null,
      disciplineScore: latestMetric?.disciplineScore ?? null,
      streak: latestMetric?.streak ?? null,
    };
  } catch {
    return EMPTY_CORE;
  }
});
