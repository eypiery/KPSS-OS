/**
 * @fileoverview PostgreSQL implementation of Practice Exams Domain Repository.
 * Physical Isolation: Executes against dedicated Practice Exams PostgreSQL instance only.
 */

import type postgres from "postgres";
import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamSubjectResultDto,
  ExamSummaryDto,
  ExamTopicResultDto,
  UpdateExamRequest,
} from "@kpss/contracts";
import type { IExamsRepository } from "../domain/types.js";
import { calculateNet } from "../domain/net-calculator.js";

export class PostgresExamsRepository implements IExamsRepository {
  constructor(private sql: postgres.Sql) {}

  async createExam(userId: string, data: CreateExamRequest): Promise<{ id: string }> {
    return this.sql.begin(async (tx) => {
      const [inserted] = await tx<{ id: string }[]>`
        INSERT INTO exams (
          user_id,
          date,
          name,
          publisher,
          type,
          duration_min,
          total_questions,
          note
        ) VALUES (
          ${userId},
          COALESCE(${data.date ?? null}, CURRENT_DATE),
          ${data.name},
          ${data.publisher ?? null},
          ${data.type},
          ${data.durationMin ?? null},
          ${data.totalQuestions},
          ${data.note ?? null}
        )
        RETURNING id
      `;

      if (!inserted) {
        throw new Error("Failed to insert exam");
      }

      for (const s of data.subjectResults) {
        const net = calculateNet(s.correct, s.wrong);
        await tx`
          INSERT INTO exam_subject_results (
            user_id,
            exam_id,
            subject_id,
            correct,
            wrong,
            blank,
            net
          ) VALUES (
            ${userId},
            ${inserted.id},
            ${s.subjectId},
            ${s.correct},
            ${s.wrong},
            ${s.blank},
            ${net}
          )
        `;
      }

      if (data.topicResults && data.topicResults.length > 0) {
        for (const t of data.topicResults) {
          await tx`
            INSERT INTO exam_topic_results (
              user_id,
              exam_id,
              topic_id,
              correct_count,
              wrong_count,
              blank_count
            ) VALUES (
              ${userId},
              ${inserted.id},
              ${t.topicId},
              ${t.correctCount},
              ${t.wrongCount},
              ${t.blankCount ?? 0}
            )
          `;
        }
      }

      return { id: inserted.id };
    });
  }

  async getExamById(userId: string, id: string): Promise<ExamDto | null> {
    const [exam] = await this.sql<Record<string, unknown>[]>`
      SELECT
        id,
        user_id,
        date::text as date,
        name,
        publisher,
        type,
        duration_min,
        total_questions,
        note,
        created_at,
        updated_at
      FROM exams
      WHERE id = ${id} AND user_id = ${userId}
    `;

    if (!exam) {
      return null;
    }

    const subjectRows = await this.sql<Record<string, unknown>[]>`
      SELECT
        subject_id,
        correct,
        wrong,
        blank,
        net::float as net
      FROM exam_subject_results
      WHERE exam_id = ${id} AND user_id = ${userId}
      ORDER BY created_at ASC
    `;

    const topicRows = await this.sql<Record<string, unknown>[]>`
      SELECT
        topic_id,
        correct_count,
        wrong_count,
        blank_count
      FROM exam_topic_results
      WHERE exam_id = ${id} AND user_id = ${userId}
      ORDER BY created_at ASC
    `;

    const subjectResults: ExamSubjectResultDto[] = subjectRows.map((r) => ({
      subjectId: String(r.subject_id),
      correct: Number(r.correct),
      wrong: Number(r.wrong),
      blank: Number(r.blank),
      net: Number(r.net),
    }));

    const topicResults: ExamTopicResultDto[] = topicRows.map((r) => ({
      topicId: String(r.topic_id),
      correctCount: Number(r.correct_count),
      wrongCount: Number(r.wrong_count),
      blankCount: Number(r.blank_count),
    }));

    return {
      id: String(exam.id),
      userId: String(exam.user_id),
      date: String(exam.date),
      name: String(exam.name),
      publisher: exam.publisher ? String(exam.publisher) : null,
      type: exam.type as ExamDto["type"],
      durationMin: exam.duration_min !== null ? Number(exam.duration_min) : null,
      totalQuestions: Number(exam.total_questions),
      note: exam.note ? String(exam.note) : null,
      createdAt:
        exam.created_at instanceof Date
          ? exam.created_at.toISOString()
          : String(exam.created_at),
      updatedAt:
        exam.updated_at instanceof Date
          ? exam.updated_at.toISOString()
          : String(exam.updated_at),
      subjectResults,
      topicResults,
    };
  }

  async listExams(
    userId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse> {
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;

    const countResult = await this.sql<{ count: string }[]>`
      SELECT COUNT(*)::text as count FROM exams WHERE user_id = ${userId}
    `;
    const totalCount = Number(countResult[0]?.count ?? 0);

    const examRows = await this.sql<Record<string, unknown>[]>`
      SELECT
        id,
        user_id,
        date::text as date,
        name,
        type
      FROM exams
      WHERE user_id = ${userId}
      ORDER BY date DESC, created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `;

    if (examRows.length === 0) {
      return { items: [], totalCount };
    }

    const examIds = examRows.map((r) => String(r.id));
    const subjectRows = await this.sql<Record<string, unknown>[]>`
      SELECT
        exam_id,
        subject_id,
        net::float as net
      FROM exam_subject_results
      WHERE exam_id = ANY(${examIds}) AND user_id = ${userId}
    `;

    const subjectMap = new Map<string, { subjectId: string; net: number }[]>();
    for (const s of subjectRows) {
      const eid = String(s.exam_id);
      const list = subjectMap.get(eid) ?? [];
      list.push({ subjectId: String(s.subject_id), net: Number(s.net) });
      subjectMap.set(eid, list);
    }

    const items: ExamSummaryDto[] = examRows.map((e) => {
      const eid = String(e.id);
      const subjectNets = subjectMap.get(eid) ?? [];
      const totalNet = subjectNets.reduce((acc, curr) => acc + curr.net, 0);

      return {
        id: eid,
        userId: String(e.user_id),
        date: String(e.date),
        name: String(e.name),
        type: e.type as ExamSummaryDto["type"],
        totalNet,
        subjectNets,
      };
    });

    return { items, totalCount };
  }

  async updateExam(userId: string, id: string, data: UpdateExamRequest): Promise<boolean> {
    return this.sql.begin(async (tx) => {
      const [updated] = await tx<{ id: string }[]>`
        UPDATE exams
        SET
          date = COALESCE(${data.date ?? null}, date),
          name = ${data.name},
          publisher = ${data.publisher ?? null},
          type = ${data.type},
          duration_min = ${data.durationMin ?? null},
          total_questions = ${data.totalQuestions},
          note = ${data.note ?? null},
          updated_at = NOW()
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING id
      `;

      if (!updated) {
        return false;
      }

      await tx`
        DELETE FROM exam_subject_results
        WHERE exam_id = ${id} AND user_id = ${userId}
      `;

      for (const s of data.subjectResults) {
        const net = calculateNet(s.correct, s.wrong);
        await tx`
          INSERT INTO exam_subject_results (
            user_id,
            exam_id,
            subject_id,
            correct,
            wrong,
            blank,
            net
          ) VALUES (
            ${userId},
            ${id},
            ${s.subjectId},
            ${s.correct},
            ${s.wrong},
            ${s.blank},
            ${net}
          )
        `;
      }

      await tx`
        DELETE FROM exam_topic_results
        WHERE exam_id = ${id} AND user_id = ${userId}
      `;

      if (data.topicResults && data.topicResults.length > 0) {
        for (const t of data.topicResults) {
          await tx`
            INSERT INTO exam_topic_results (
              user_id,
              exam_id,
              topic_id,
              correct_count,
              wrong_count,
              blank_count
            ) VALUES (
              ${userId},
              ${id},
              ${t.topicId},
              ${t.correctCount},
              ${t.wrongCount},
              ${t.blankCount ?? 0}
            )
          `;
        }
      }

      return true;
    });
  }

  async deleteExam(userId: string, id: string): Promise<boolean> {
    const deleted = await this.sql<{ id: string }[]>`
      DELETE FROM exams
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING id
    `;

    return deleted.length > 0;
  }
}

export function createPostgresExamsRepository(sql: postgres.Sql): PostgresExamsRepository {
  return new PostgresExamsRepository(sql);
}
