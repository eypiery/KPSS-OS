import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getLatestDerivedDailyMetric } from "@/actions/daily-metrics";
import { getReviewQueueCount } from "./tekrarlar/data";

export { getReviewQueueCount };

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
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
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [row] = await tx.execute<{ startDate: string; daysUntil: number }>(sql`
        select min(date)::text as "startDate", (min(date) - app_today())::int as "daysUntil"
        from program_days where user_id = ${userId}
      `);
      if (!row || row.daysUntil <= 0) return null;
      return { startsInDays: row.daysUntil, startDate: row.startDate };
    });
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

  try {
    // 4 sorgu birbirinden bağımsız — paralel çalıştırılır (Bölüm 23.2).
    // `overdue`+`lowMastery` ise birbirine bağımlı (limit hesabı `overdue`
    // uzunluğuna göre) — bu yüzden AYRI bir transaction yerine TEK bir
    // `withRlsDb` içinde sıralı çalışır (ölçüldü: bağımlı bir adım için
    // ikinci bir transaction açmanın maliyeti, aynı transaction'daki bir
    // ek sorgudan kat kat pahalı — bkz. `tekrarlar/data.ts` aynı desen).
    const [todayTasks, atRiskTopics, [weekTotals], [weekTarget], latestMetric] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<DashboardTask>(sql`
          select t.id as "id", t.title as "title", t.type::text as "type", t.status::text as "status"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where p.user_id = ${userId} and p.date = app_today()
          order by t.sort_order
        `),
      ),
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
          where tp.user_id = ${userId} and tp.mastery_score < 40
          order by tp.mastery_score asc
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
            coalesce((
              select count(*) filter (where t.status = 'tamamlandi')
              from tasks t
              join program_days p on p.id = t.program_day_id
              where t.user_id = ${userId} and p.date >= app_today() - 7 and p.date < app_today()
            ), 0)::int as "tasksCompleted",
            coalesce((
              select count(*)
              from tasks t
              join program_days p on p.id = t.program_day_id
              where t.user_id = ${userId} and p.date >= app_today() - 7 and p.date < app_today()
            ), 0)::int as "tasksTotal",
            coalesce((
              select count(*) filter (where t.carried_from_task_id is not null)
              from tasks t
              join program_days p on p.id = t.program_day_id
              where t.user_id = ${userId} and p.date >= app_today() - 7 and p.date < app_today()
            ), 0)::int as "tasksCarried",
            coalesce((
              select sum(question_count)
              from study_sessions
              where user_id = ${userId} and date >= app_today() - 7 and date < app_today()
            ), 0)::int as "questionsActual",
            coalesce((
              select count(*)
              from sr_reviews
              where user_id = ${userId} and reviewed_at::date >= app_today() - 7 and reviewed_at::date < app_today()
            ), 0)::int as "reviewsDone",
            coalesce((
              select count(*)
              from sr_items
              where user_id = ${userId} and status = 'aktif' and next_review_date >= app_today() - 7 and next_review_date < app_today()
            ), 0)::int as "reviewsDue"
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ questionsTarget: number }>(sql`
          select coalesce(sum(t.target_questions), 0)::int as "questionsTarget"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and t.type = 'soru_cozumu'
            and p.date >= app_today() - 7 and p.date < app_today()
        `),
      ),
      withRlsDb(userId, (tx) => getLatestDerivedDailyMetric(tx, userId)),
    ]);

    const hasWeekData = weekTotals.tasksTotal > 0 || weekTarget.questionsTarget > 0 || weekTotals.reviewsDue > 0;

    return {
      todayTasks,
      atRiskTopics,
      weekSummary: hasWeekData
        ? {
            tasksCompleted: weekTotals.tasksCompleted,
            tasksTotal: weekTotals.tasksTotal,
            tasksCarried: weekTotals.tasksCarried,
            questionsActual: weekTotals.questionsActual,
            questionsTarget: weekTarget.questionsTarget,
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
