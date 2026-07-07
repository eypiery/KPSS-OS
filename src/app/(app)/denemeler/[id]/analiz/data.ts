import "server-only";
import { sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export type SubjectComparisonRow = {
  subjectId: string;
  subjectName: string;
  color: string;
  correct: number;
  wrong: number;
  blank: number;
  net: number;
  previousNet: number | null;
  targetNet: number | null;
};

export type TopicHeatRow = {
  topicId: string;
  topicName: string;
  subjectName: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  normalizedPct: number | null;
};

export type ExamAnalysis = {
  id: string;
  date: string;
  name: string;
  type: string;
  durationMin: number | null;
  totalQuestions: number;
  totalNet: number;
  previousTotalNet: number | null;
  targetNetTotal: number | null;
  subjectRows: SubjectComparisonRow[];
  topicRows: TopicHeatRow[];
};

/**
 * Bölüm 6.10 — Deneme Analizi: türetilmiş okuma (ayrı tablo yok, RT2-16).
 * Kaynak: `exams` + `exam_subject_results` + `exam_topic_results` +
 * `settings` (hedef net). Tüm karşılaştırmalar sunum-katmanı aritmetiğidir
 * (fark/normalize oranı) — yeni bir domain formülü icat edilmez.
 */
export async function getExamAnalysis(examId: string): Promise<ExamAnalysis | null> {
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [exam] = await tx.execute<{
        id: string;
        date: string;
        name: string;
        type: string;
        durationMin: number | null;
        totalQuestions: number;
      }>(sql`
        select id as "id", date::text as "date", name as "name", type::text as "type",
               duration_min as "durationMin", total_questions as "totalQuestions"
        from exams where id = ${examId} and user_id = ${userId}
      `);
      if (!exam) return null;

      const prevExamRows = await tx.execute<{ prevExamId: string }>(sql`
        select id as "prevExamId" from exams
        where user_id = ${userId} and (date, created_at) < (
          select date, created_at from exams where id = ${examId}
        )
        order by date desc, created_at desc
        limit 1
      `);
      const prevExamId = prevExamRows[0]?.prevExamId ?? null;

      const [settingsRow] = await tx.execute<{
        targetNetTotal: number | null;
        targetNets: Record<string, string | number>;
      }>(
        sql`select target_net_total::float as "targetNetTotal", target_nets as "targetNets" from settings where user_id = ${userId}`,
      );
      // `target_nets` jsonb'indeki değerler string olarak saklanır (ör. "13.50") — sayıya çevrilir.
      const targetNets = settingsRow?.targetNets ?? {};

      const subjectRows = await tx.execute<{
        subjectId: string;
        subjectName: string;
        color: string;
        correct: number;
        wrong: number;
        blank: number;
        net: number;
      }>(sql`
        select s.id as "subjectId", s.name as "subjectName", s.color as "color",
               esr.correct as "correct", esr.wrong as "wrong", esr.blank as "blank", esr.net::float as "net"
        from exam_subject_results esr
        join subjects s on s.id = esr.subject_id
        where esr.exam_id = ${examId}
        order by s.sort_order
      `);

      const prevSubjectNets = prevExamId
        ? await tx.execute<{ subjectId: string; net: number }>(
            sql`select subject_id as "subjectId", net::float as "net" from exam_subject_results where exam_id = ${prevExamId}`,
          )
        : [];
      const prevBySubject = new Map(prevSubjectNets.map((r) => [r.subjectId, r.net]));

      const topicRowsRaw = await tx.execute<{
        topicId: string;
        topicName: string;
        subjectName: string;
        correctCount: number;
        wrongCount: number;
        blankCount: number;
      }>(sql`
        select t.id as "topicId", t.name as "topicName", s.name as "subjectName",
               etr.correct_count as "correctCount", etr.wrong_count as "wrongCount", etr.blank_count as "blankCount"
        from exam_topic_results etr
        join topics t on t.id = etr.topic_id
        join subjects s on s.id = t.subject_id
        where etr.exam_id = ${examId}
        order by s.sort_order, t.sort_order
      `);

      const totalNet = subjectRows.reduce((sum, r) => sum + r.net, 0);
      const previousTotalNet = prevExamId
        ? prevSubjectNets.reduce((sum, r) => sum + r.net, 0)
        : null;

      return {
        ...exam,
        totalNet,
        previousTotalNet,
        targetNetTotal: settingsRow?.targetNetTotal ?? null,
        subjectRows: subjectRows.map((r) => ({
          ...r,
          previousNet: prevBySubject.get(r.subjectId) ?? null,
          targetNet: targetNets[r.subjectId] !== undefined ? Number(targetNets[r.subjectId]) : null,
        })),
        topicRows: topicRowsRaw.map((r) => ({
          ...r,
          normalizedPct:
            r.correctCount + r.wrongCount > 0
              ? (100 * r.correctCount) / (r.correctCount + r.wrongCount)
              : null,
        })),
      };
    });
  } catch {
    return null;
  }
}
