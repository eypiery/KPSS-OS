import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getProgramStartInfo, type ProgramStartInfo } from "../dashboard-data";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type TodayProgramDay = {
  id: string;
  dayNumber: number;
  date: string;
  phase: string;
  isBuffer: boolean;
  isRestDay: boolean;
} | null;

export type TodayTask = {
  id: string;
  type: string;
  title: string;
  subjectId: string | null;
  subjectName: string | null;
  topicId: string | null;
  topicName: string | null;
  targetQuestions: number | null;
  status: string;
  carryCount: number;
  carriedFromTaskId: string | null;
  completedQuestions: number;
};

export type SubjectOption = { id: string; name: string; color: string };
export type TopicOption = { id: string; subjectId: string; name: string };
export type DailyGoal = { subjectId: string; subjectName: string; target: number; actual: number };

export type SrPreviewItem = { id: string; label: string };

export type GunlukData = {
  day: TodayProgramDay;
  tasks: TodayTask[];
  subjects: SubjectOption[];
  topics: TopicOption[];
  dailyGoals: DailyGoal[];
  srPreview: SrPreviewItem[];
  srTotalDue: number;
  programStartInfo: ProgramStartInfo;
};

const EMPTY: GunlukData = {
  day: null,
  tasks: [],
  subjects: [],
  topics: [],
  dailyGoals: [],
  srPreview: [],
  srTotalDue: 0,
  programStartInfo: null,
};

/**
 * Bölüm 6.2 — Günlük Çalışma: bugünün (app_today()) görevleri + Quick Log
 * seçenekleri + günlük hedef çubukları.
 *
 * `day`, `subjects`, `topics`, `srTotalDue`, `srPreview` birbirinden tamamen
 * bağımsızdır — ayrı paralel `withRlsDb` transaction'larında çalışır. `tasks`
 * ve `dailyGoals` ise `day.id`'ye bağımlı olduğundan `day` çözüldükten sonra,
 * ama BİRBİRİNE bağımlı olmadıklarından yine kendi aralarında paralel
 * çalışır (ölçüldü: N bağımsız sorguyu tek transaction'da sıralı çalıştırmak,
 * aynı sorguları ayrı paralel transaction'larda çalıştırmaktan kat kat
 * yavaş — ısınmış havuzda bile birkaç katı fark; Bölüm 23.2).
 *
 * Perf notu: `subjects`+`topics` ve `srTotalDue`+`srPreview` çiftlerini
 * CTE+json_agg ile tek transaction'a birleştiren bir varyant denendi ve
 * temiz bir production benchmark'ında ölçüldü — medyan TTFB 1368ms'den
 * 1681ms'e çıktı (%23 REGRESYON, kazanç değil), bu yüzden geri alındı.
 *
 * Perf notu 2: `/yanlislar`'da aynı `topics` payload'ını `subjectId` yerine
 * küçük bir `subjectIndex` tamsayısıyla temsil eden teknik denendi ve TEK
 * BAŞINA burada da uygulanıp temiz bir production benchmark'ında ölçüldü —
 * payload gerçekten küçüldü (~4 KB) ama medyan TTFB 911.5ms'den 1061.5ms'e
 * çıktı (%16.5 REGRESYON) — bu sayfanın 7-9 paralel DB transaction'ı olduğundan
 * DB-bekleme varyansı serialization kazancını gölgeliyor; bu yüzden geri alındı.
 */
export async function getGunlukData(): Promise<GunlukData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const [[day], subjects, topics, [{ srTotalDue }], srPreview, programStartInfo] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<{
          id: string;
          dayNumber: number;
          date: string;
          phase: string;
          isBuffer: boolean;
          isRestDay: boolean;
        }>(sql`
          select id as "id", day_number as "dayNumber", date::text as "date", phase::text as "phase",
                 is_buffer as "isBuffer", is_rest_day as "isRestDay"
          from program_days where user_id = ${userId} and date = app_today()
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<SubjectOption>(sql`
          select id as "id", name as "name", color as "color" from subjects
          where user_id = ${userId} order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<TopicOption>(sql`
          select id as "id", subject_id as "subjectId", name as "name" from topics
          where user_id = ${userId} order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ srTotalDue: number }>(sql`
          select count(*)::int as "srTotalDue" from sr_items
          where user_id = ${userId} and status = 'aktif' and next_review_date <= app_today()
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<SrPreviewItem>(sql`
          select
            si.id as "id",
            coalesce(s.name || ' · ' || t.name, wa.correct_reasoning, 'Tekrar maddesi') as "label"
          from sr_items si
          left join topics t on t.id = si.topic_id
          left join subjects s on s.id = t.subject_id
          left join wrong_answers wa on wa.id = si.wrong_answer_id
          where si.user_id = ${userId} and si.status = 'aktif' and si.next_review_date <= app_today()
          order by si.next_review_date asc
          limit 3
        `),
      ),
      getProgramStartInfo(),
    ]);

    if (!day) {
      return { day: null, tasks: [], subjects, topics, dailyGoals: [], srPreview, srTotalDue, programStartInfo };
    }

    const [tasks, dailyGoals] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<TodayTask>(sql`
          select
            t.id as "id", t.type::text as "type", t.title as "title",
            t.subject_id as "subjectId", s.name as "subjectName",
            t.topic_id as "topicId", top.name as "topicName",
            t.target_questions as "targetQuestions", t.status::text as "status",
            t.carry_count as "carryCount", t.carried_from_task_id::text as "carriedFromTaskId",
            coalesce((select sum(ss.question_count) from study_sessions ss where ss.task_id = t.id), 0)::int as "completedQuestions"
          from tasks t
          left join subjects s on s.id = t.subject_id
          left join topics top on top.id = t.topic_id
          where t.program_day_id = ${day.id} and t.user_id = ${userId}
          order by t.sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<DailyGoal>(sql`
          select
            s.id as "subjectId", s.name as "subjectName",
            coalesce(target.sum, 0)::int as "target",
            coalesce(actual.sum, 0)::int as "actual"
          from subjects s
          left join (
            select subject_id, sum(target_questions) as sum from tasks
            where program_day_id = ${day.id} and type = 'soru_cozumu' and user_id = ${userId}
            group by subject_id
          ) target on target.subject_id = s.id
          left join (
            select subject_id, sum(question_count) as sum from study_sessions
            where date = app_today() and user_id = ${userId}
            group by subject_id
          ) actual on actual.subject_id = s.id
          where s.user_id = ${userId} and (target.sum is not null or actual.sum is not null)
          order by s.sort_order
        `),
      ),
    ]);

    return { day, tasks, subjects, topics, dailyGoals, srPreview, srTotalDue, programStartInfo: null };
  } catch {
    return EMPTY;
  }
}
