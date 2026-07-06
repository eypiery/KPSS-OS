import "server-only";
import { sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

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

async function getOwnerUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Bölüm 6.3 — 82 günlük takvim/liste görünümü için tek sorguda özet. */
export async function getProgramOverview(): Promise<ProgramDayOverview[]> {
  const userId = await getOwnerUserId();
  if (!userId) return [];

  try {
    return await withRlsDb(userId, async (tx) => {
      return tx.execute<ProgramDayOverview>(sql`
        select
          p.id as "id",
          p.day_number as "dayNumber",
          p.date::text as "date",
          p.phase::text as "phase",
          p.is_buffer as "isBuffer",
          p.is_exam_day as "isExamDay",
          p.is_rest_day as "isRestDay",
          p.edited_at::text as "editedAt",
          count(t.id)::int as "tasksTotal",
          count(t.id) filter (where t.status = 'tamamlandi')::int as "tasksCompleted"
        from program_days p
        left join tasks t on t.program_day_id = p.id
        where p.user_id = ${userId}
        group by p.id
        order by p.day_number
      `);
    });
  } catch {
    return [];
  }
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

/** Bölüm 6.3 — gün detayı: tam görev dökümü + devir zinciri bilgisi. */
export async function getProgramDayDetail(dayNumber: number): Promise<ProgramDayDetail | null> {
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [day] = await tx.execute<{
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
      }>(sql`
        select id as "id", day_number as "dayNumber", date::text as "date", phase::text as "phase",
               is_buffer as "isBuffer", is_exam_day as "isExamDay", is_rest_day as "isRestDay",
               note as "note", edited_at::text as "editedAt", edit_note as "editNote"
        from program_days where user_id = ${userId} and day_number = ${dayNumber}
      `);
      if (!day) return null;

      const taskRows = await tx.execute<TaskDetail>(sql`
        select
          t.id as "id", t.type::text as "type", t.title as "title",
          s.name as "subjectName", top.name as "topicName",
          t.target_questions as "targetQuestions", t.status::text as "status",
          t.carry_count as "carryCount", t.carried_from_task_id::text as "carriedFromTaskId"
        from tasks t
        left join subjects s on s.id = t.subject_id
        left join topics top on top.id = t.topic_id
        where t.program_day_id = ${day.id} and t.user_id = ${userId}
        order by t.sort_order
      `);

      return { ...day, tasks: taskRows };
    });
  } catch {
    return null;
  }
}
