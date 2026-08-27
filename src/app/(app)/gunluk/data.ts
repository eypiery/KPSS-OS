import "server-only";
import { sql } from "drizzle-orm";
import { getSubjectByKey } from "@kpss/curriculum";
import type { PlannerTaskDto } from "@kpss/contracts";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { resolveCoreSubjectIds } from "@/lib/temporary-curriculum-core-id-compat";
import { getProgramStartInfo, type ProgramStartInfo } from "../dashboard-data";

async function getAuth(): Promise<{ userId: string; token: string } | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const token = await getAuthenticatedUserToken();
  if (!token) return null;
  return { userId: user.id, token };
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
 * Bölüm 6.2 — Günlük Çalışma: bugünün görevleri + Quick Log seçenekleri + hedef çubukları.
 *
 * PLANNER-CUTOVER-A: Planner-owned state (`day`, `tasks`, target questions) comes
 * from the Planner API; Progress-owned state (`srPreview`, `srTotalDue`, completed
 * questions, `dailyGoals.actual`) from the Progress API; the Content/Settings-owned
 * global catalog (`subjects`, `topics`) still reads Core directly (not a Planner
 * table). No cross-service DB join. The legacy Quick Log dropdown still needs the
 * Core subject UUID — bridged read-only via temporary-curriculum-core-id-compat.
 */
export async function getGunlukData(): Promise<GunlukData> {
  const auth = await getAuth();
  if (!auth) return EMPTY;
  const { userId, token } = auth;

  const [today, subjects, topics, [{ srTotalDue }], srPreview, programStartInfo] = await Promise.all([
    plannerServiceClient.getToday(token),
    withRlsDb(userId, (tx) =>
      tx.execute<SubjectOption>(sql`
        select id as "id", name as "name", color as "color" from subjects order by sort_order
      `),
    ),
    withRlsDb(userId, (tx) =>
      tx.execute<TopicOption>(sql`
        select id as "id", subject_id as "subjectId", name as "name" from topics order by sort_order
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

  const programDay = today.programDay;
  if (!programDay) {
    return { day: null, tasks: [], subjects, topics, dailyGoals: [], srPreview, srTotalDue, programStartInfo };
  }

  const plannerTasks = programDay.tasks;
  const soruTaskIds = plannerTasks
    .filter((t) => t.type === "soru_cozumu")
    .map((t) => t.id);

  const subjectKeys = [...new Set(plannerTasks.map((t) => t.subjectKey).filter(Boolean))] as string[];

  const [completedCounts, sessionsToday, coreSubjectIds] = await Promise.all([
    progressServiceClient.getBatchTaskQuestionCounts(token, soruTaskIds),
    progressServiceClient.listStudySessions(token, { date: today.todayDate, limit: 200 }),
    resolveCoreSubjectIds(userId, subjectKeys),
  ]);

  const toTodayTask = (t: PlannerTaskDto): TodayTask => ({
    id: t.id,
    type: t.type,
    title: t.title,
    subjectId: t.subjectKey ? (coreSubjectIds.get(t.subjectKey) ?? null) : null,
    subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? null) : null,
    topicId: null,
    topicName: null,
    targetQuestions: t.targetQuestions,
    status: t.status,
    carryCount: t.carryCount,
    carriedFromTaskId: t.carriedFromTaskId ?? null,
    completedQuestions: completedCounts[t.id] ?? 0,
  });

  const tasks = plannerTasks.map(toTodayTask);

  // Daily goals: target (Planner soru_cozumu targets by subject) vs actual (Progress sessions today).
  const targetByCoreId = new Map<string, number>();
  for (const t of plannerTasks) {
    if (t.type !== "soru_cozumu" || t.targetQuestions === null || !t.subjectKey) continue;
    const coreId = coreSubjectIds.get(t.subjectKey);
    if (!coreId) continue;
    targetByCoreId.set(coreId, (targetByCoreId.get(coreId) ?? 0) + t.targetQuestions);
  }
  const actualByCoreId = new Map<string, number>();
  for (const s of sessionsToday) {
    actualByCoreId.set(s.subjectId, (actualByCoreId.get(s.subjectId) ?? 0) + s.questionCount);
  }
  const goalSubjectIds = new Set<string>([...targetByCoreId.keys(), ...actualByCoreId.keys()]);
  const subjectOrder = new Map(subjects.map((s, i) => [s.id, i]));
  const subjectMeta = new Map(subjects.map((s) => [s.id, s]));
  const dailyGoals: DailyGoal[] = [...goalSubjectIds]
    .map((id) => ({
      subjectId: id,
      subjectName: subjectMeta.get(id)?.name ?? "",
      target: targetByCoreId.get(id) ?? 0,
      actual: actualByCoreId.get(id) ?? 0,
    }))
    .filter((g) => g.target > 0 || g.actual > 0)
    .sort(
      (a, b) =>
        (subjectOrder.get(a.subjectId) ?? Number.MAX_SAFE_INTEGER) -
        (subjectOrder.get(b.subjectId) ?? Number.MAX_SAFE_INTEGER),
    );

  const day: TodayProgramDay = {
    id: programDay.id,
    dayNumber: programDay.dayNumber,
    date: programDay.date,
    phase: programDay.phase,
    isBuffer: programDay.isBuffer,
    isRestDay: programDay.isRestDay,
  };

  return { day, tasks, subjects, topics, dailyGoals, srPreview, srTotalDue, programStartInfo: null };
}
