import "server-only";
import { getSubjectByKey, getTopic } from "@kpss/curriculum";
import type { PlannerProgramDayDto, PlannerTaskDto } from "@kpss/contracts";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";

export type ProgramDayOverview = {
  id: string;
  dayNumber: number;
  date: string;
  phase: string;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  editedAt: string | null;
  tasksTotal: number;
  tasksCompleted: number;
};

async function getToken(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  return (await getAuthenticatedUserToken()) ?? null;
}

/** Bölüm 6.3 — 82 günlük takvim/liste görünümü için özet (Planner API). */
export async function getProgramOverview(): Promise<ProgramDayOverview[]> {
  const token = await getToken();
  if (!token) return [];

  const overview = await plannerServiceClient.getProgramOverview(token);
  return overview.days.map((d) => ({
    id: d.id,
    dayNumber: d.dayNumber,
    date: d.date,
    phase: d.phase,
    isBuffer: d.isBuffer,
    isExamDay: d.isExamDay,
    isRestDay: d.isRestDay,
    editedAt: null,
    tasksTotal: d.tasksCount,
    tasksCompleted: d.completedTasksCount,
  }));
}

export type TaskDetail = {
  id: string;
  type: string;
  title: string;
  subjectName: string | null;
  topicName: string | null;
  targetQuestions: number | null;
  status: string;
  carryCount: number;
  carriedFromTaskId: string | null;
};

export type ProgramDayDetail = {
  id: string;
  dayNumber: number;
  date: string;
  phase: string;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  note: string | null;
  editedAt: string | null;
  editNote: string | null;
  tasks: TaskDetail[];
};

function toTaskDetail(t: PlannerTaskDto): TaskDetail {
  const subjectName = t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? null) : null;
  const topicName =
    t.subjectKey && t.topicKey ? (getTopic(t.subjectKey, t.topicKey)?.name ?? null) : null;
  return {
    id: t.id,
    type: t.type,
    title: t.title,
    subjectName,
    topicName,
    targetQuestions: t.targetQuestions,
    status: t.status,
    carryCount: t.carryCount,
    carriedFromTaskId: t.carriedFromTaskId ?? null,
  };
}

function toDayDetail(day: PlannerProgramDayDto): ProgramDayDetail {
  return {
    id: day.id,
    dayNumber: day.dayNumber,
    date: day.date,
    phase: day.phase,
    isBuffer: day.isBuffer,
    isExamDay: day.isExamDay,
    isRestDay: day.isRestDay,
    note: day.note ?? null,
    editedAt: null,
    editNote: null,
    tasks: day.tasks.map(toTaskDetail),
  };
}

/** Bölüm 6.3 — gün detayı: tam görev dökümü + devir zinciri bilgisi (Planner API). */
export async function getProgramDayDetail(dayNumber: number): Promise<ProgramDayDetail | null> {
  const token = await getToken();
  if (!token) return null;

  const day = await plannerServiceClient.getProgramDay(token, dayNumber);
  return day ? toDayDetail(day) : null;
}
