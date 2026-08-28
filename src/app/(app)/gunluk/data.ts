import "server-only";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import type { PlannerTaskDto } from "@kpss/contracts";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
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
 * questions, `dailyGoals.actual`) from the Progress API.
 * CORE-STATIC-RUNTIME-DECOUPLE-A: global catalog (`subjects`, `topics`) comes from
 * canonical @kpss/curriculum package.
 */
export async function getGunlukData(): Promise<GunlukData> {
  const auth = await getAuth();
  if (!auth) return EMPTY;
  const { userId, token } = auth;

  const [today, dueReviewsRes, programStartInfo] = await Promise.all([
    plannerServiceClient.getToday(token),
    progressServiceClient.getDueReviews(token),
    getProgramStartInfo(),
  ]);

  const subjects: SubjectOption[] = CANONICAL_SUBJECTS.map((s) => ({
    id: s.key,
    name: s.name,
    color: s.color,
  }));

  const topics: TopicOption[] = CANONICAL_TOPICS.map((t) => ({
    id: t.key,
    subjectId: t.subjectKey,
    name: t.name,
  }));

  const topicMap = new Map<string, TopicOption>();
  for (const t of topics) {
    topicMap.set(t.id, t);
    topicMap.set(t.name, t);
  }

  const subjectMap = new Map<string, SubjectOption>();
  for (const s of subjects) {
    subjectMap.set(s.id, s);
    subjectMap.set(s.name, s);
  }

  const srTotalDue = (dueReviewsRes?.dueTodayCount ?? 0) + (dueReviewsRes?.overdueCount ?? 0);
  const srPreview: SrPreviewItem[] = (dueReviewsRes?.items ?? []).slice(0, 3).map((item) => {
    const topic = topicMap.get(item.topicId ?? "");
    const subject = topic ? subjectMap.get(topic.subjectId) : null;
    return {
      id: item.id,
      label: subject && topic ? `${subject.name} · ${topic.name}` : (item.refType === "yanlis" ? "Yanlış sorusu tekrarı" : "Konu tekrarı"),
    };
  });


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
  const subjectOrder = new Map(subjects.map((s, i) => [s.id, i]));
  const subjectMeta = new Map<string, SubjectOption>();
  for (const s of subjects) {
    subjectMeta.set(s.id, s);
    subjectMeta.set(s.name, s);
  }
  for (const [key, coreId] of coreSubjectIds.entries()) {
    const s = subjectMeta.get(key);
    if (s) {
      subjectMeta.set(coreId, s);
      subjectOrder.set(coreId, subjectOrder.get(key) ?? Number.MAX_SAFE_INTEGER);
    }
  }

  const goalSubjectIds = new Set<string>([...targetByCoreId.keys(), ...actualByCoreId.keys()]);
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
