/**
 * @fileoverview PostgreSQL implementation of Practice Exams Domain Repository.
 * Physical Isolation: Executes against dedicated Practice Exams PostgreSQL instance only.
 */

import type postgres from "postgres";
import {
  ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT,
  isAssessmentExamSnapshotLimit,
  isAssessmentExamSnapshotResponse,
  type AssessmentExamSnapshotRequest,
  type AssessmentExamSnapshotResponse,
  type CreateExamRequest,
  type ExamDto,
  type ExamListResponse,
  type ExamSubjectResultDto,
  type ExamSummaryDto,
  type ExamTopicResultDto,
  type ExamsAiContextDto,
  type ExamsBackupDto,
  type ExamsImportRequest,
  type ExamsImportResponse,
  type ExamsTrendInputsResponse,
  type GetHistoricalResultsBaselineResponseV1,
  type UpdateExamRequest,
} from "@kpss/contracts";
import type { ExamsMutationOptions, IExamSnapshotSource, IExamsRepository } from "../domain/types.js";
import { EXAMS_CAUSAL_STREAM } from "../domain/types.js";
import { calculateNet } from "../domain/net-calculator.js";
import {
  ExamSnapshotStaleError,
  decodeExamSnapshotCursor,
  encodeExamSnapshotCursor,
} from "../domain/exam-snapshot.js";
import { createRootExamsEventContext, type ExamsEventContext } from "../events/event-write-context.js";
import { emitExamChanges } from "../events/exam-change-emitter.js";
import {
  REPRESENTABLE_EXAM_TYPES,
  examLiveStateFromRows,
  isRepresentableExamRow,
  readExamSubjectRowsByExam,
  type ExamStateRow,
} from "../events/exam-state.js";
import { readExamsStreamSequence } from "../events/exams-stream.js";
import type { LearnerStateEvidenceRow } from "@kpss/service-core";
import { createExamsLearnerStateEvidenceSource } from "./learner-state-evidence.js";
import { createHistoricalResultsBaselineSource } from "./historical-results-baseline-source.js";

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/** W4-M — the lineage a write stamps on its events: the caller's, or a genuine new root operation. */
function eventContextOf(options: ExamsMutationOptions | undefined): ExamsEventContext {
  return options?.eventContext ?? createRootExamsEventContext();
}

export class PostgresExamsRepository implements IExamsRepository, IExamSnapshotSource {
  constructor(private sql: postgres.Sql) {}

  /** W3-N1 — learner-state evidence (`migration.getLegacyLearnerStateEvidence` v1, owner `assessment`). Labels only. */
  listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> {
    return createExamsLearnerStateEvidenceSource(this.sql).listLearnerStateEvidence(afterUserId, limit);
  }

  /** W9-B — historical results baseline (`assessment.get-historical-results-baseline` v1). Read-only; separate adapter. */
  listHistoricalResultsBaseline(afterUserId: string | null, limit: number): Promise<GetHistoricalResultsBaselineResponseV1> {
    return createHistoricalResultsBaselineSource(this.sql).listHistoricalResultsBaseline(afterUserId, limit);
  }

  /**
   * W4-M — every write below emits, in its OWN transaction, one `assessment.exam.changed` v1 event per exam it changed
   * (`events/exam-change-emitter.ts`); a write that changes nothing emits nothing.
   */
  async createExam(userId: string, data: CreateExamRequest, options?: ExamsMutationOptions): Promise<{ id: string }> {
    const context = eventContextOf(options);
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

      const events = await emitExamChanges(tx, { userId, upsertedExamIds: [inserted.id], context });
      options?.causal?.recordEvents(EXAMS_CAUSAL_STREAM, events);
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

  async updateExam(
    userId: string,
    id: string,
    data: UpdateExamRequest,
    options?: ExamsMutationOptions,
  ): Promise<boolean> {
    const context = eventContextOf(options);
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

      const events = await emitExamChanges(tx, { userId, upsertedExamIds: [updated.id], context });
      options?.causal?.recordEvents(EXAMS_CAUSAL_STREAM, events);
      return true;
    });
  }

  async deleteExam(userId: string, id: string, options?: ExamsMutationOptions): Promise<boolean> {
    const context = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const deleted = await tx<{ id: string }[]>`
        DELETE FROM exams
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING id
      `;
      if (deleted.length === 0) return false;
      // W4-M — a delete emits the exam's TOMBSTONE (`deleted: true`) in the same transaction.
      const events = await emitExamChanges(tx, { userId, deletedExamIds: deleted.map((r) => r.id), context });
      options?.causal?.recordEvents(EXAMS_CAUSAL_STREAM, events);
      return true;
    });
  }

  // ==========================================================================
  // EXAMS-RESIDUAL-SERVICE-SEAM-A
  // ==========================================================================

  async exportBackup(userId: string): Promise<ExamsBackupDto> {
    const [examRows, subjectRows, topicRows] = await Promise.all([
      this.sql<Record<string, unknown>[]>`
        SELECT id, user_id, date::text as date, name, publisher, type,
               duration_min, total_questions, note, created_at, updated_at
        FROM exams WHERE user_id = ${userId} ORDER BY created_at ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT id, user_id, exam_id, subject_id, correct, wrong, blank, net::float as net,
               created_at, updated_at
        FROM exam_subject_results WHERE user_id = ${userId} ORDER BY created_at ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT id, user_id, exam_id, topic_id, correct_count, wrong_count, blank_count,
               created_at, updated_at
        FROM exam_topic_results WHERE user_id = ${userId} ORDER BY created_at ASC
      `,
    ]);

    return {
      userId,
      exportedAt: new Date().toISOString(),
      exams: examRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        date: String(r.date),
        name: String(r.name),
        publisher: r.publisher ? String(r.publisher) : null,
        type: r.type as ExamsBackupDto["exams"][number]["type"],
        durationMin: r.duration_min !== null ? Number(r.duration_min) : null,
        totalQuestions: Number(r.total_questions),
        note: r.note ? String(r.note) : null,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      examSubjectResults: subjectRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        examId: String(r.exam_id),
        subjectId: String(r.subject_id),
        correct: Number(r.correct),
        wrong: Number(r.wrong),
        blank: Number(r.blank),
        net: Number(r.net),
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      examTopicResults: topicRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        examId: String(r.exam_id),
        topicId: String(r.topic_id),
        correctCount: Number(r.correct_count),
        wrongCount: Number(r.wrong_count),
        blankCount: Number(r.blank_count),
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
    };
  }

  async importBackup(
    userId: string,
    data: ExamsImportRequest,
    options?: ExamsMutationOptions,
  ): Promise<ExamsImportResponse> {
    const exams = data.exams ?? [];
    const subjectResults = data.examSubjectResults ?? [];
    const topicResults = data.examTopicResults ?? [];
    const context = eventContextOf(options);

    const counts = await this.sql.begin(async (tx) => {
      // Wipe the caller's slice (children first — CASCADE would also cover it).
      await tx`DELETE FROM exam_topic_results WHERE user_id = ${userId}`;
      await tx`DELETE FROM exam_subject_results WHERE user_id = ${userId}`;
      // W4-M (§6 D1) — the exams this restore replaces are exactly the rows THIS delete removed (RETURNING): each one
      // NOT re-inserted below gets a tombstone. Under READ COMMITTED every statement takes a fresh snapshot, so an
      // earlier SELECT would miss an exam a concurrent createExam committed in between (deleted here, never
      // tombstoned). The stream lock stays LAST (exams-stream.ts lock order).
      const previous = await tx<{ id: string }[]>`DELETE FROM exams WHERE user_id = ${userId} RETURNING id::text AS id`;

      // §6 D4 — `createdAt` (the contract's ordering tie-breaker) is bound as TEXT and cast in SQL, so its
      // microseconds survive: a parameter the server types as timestamptz goes through postgres.js's Date serializer.
      for (const e of exams) {
        await tx`
          INSERT INTO exams (
            id, user_id, date, name, publisher, type, duration_min, total_questions, note,
            created_at, updated_at
          ) VALUES (
            ${e.id}::uuid, ${userId}, COALESCE(${e.date ?? null}, CURRENT_DATE), ${e.name},
            ${e.publisher ?? null}, ${e.type}, ${e.durationMin ?? null}, ${e.totalQuestions},
            ${e.note ?? null},
            COALESCE(${e.createdAt ?? null}::text::timestamptz, NOW()), COALESCE(${e.updatedAt ?? null}, NOW())
          )
        `;
      }

      for (const s of subjectResults) {
        await tx`
          INSERT INTO exam_subject_results (
            id, user_id, exam_id, subject_id, correct, wrong, blank, net, created_at, updated_at
          ) VALUES (
            ${s.id}::uuid, ${userId}, ${s.examId}::uuid, ${s.subjectId},
            ${s.correct}, ${s.wrong}, ${s.blank}, ${calculateNet(s.correct, s.wrong)},
            COALESCE(${s.createdAt ?? null}, NOW()), COALESCE(${s.updatedAt ?? null}, NOW())
          )
        `;
      }

      for (const t of topicResults) {
        await tx`
          INSERT INTO exam_topic_results (
            id, user_id, exam_id, topic_id, correct_count, wrong_count, blank_count,
            created_at, updated_at
          ) VALUES (
            ${t.id}::uuid, ${userId}, ${t.examId}::uuid, ${t.topicId},
            ${t.correctCount}, ${t.wrongCount}, ${t.blankCount},
            COALESCE(${t.createdAt ?? null}, NOW()), COALESCE(${t.updatedAt ?? null}, NOW())
          )
        `;
      }

      // W4-M — one event per exam actually inserted (its complete state after the restore) and one tombstone per
      // previous exam the restore removed; an exam re-inserted under the same id is a single live event.
      await emitExamChanges(tx, {
        userId,
        upsertedExamIds: exams.map((e) => e.id),
        deletedExamIds: previous.map((r) => r.id),
        context,
      });

      return {
        exams: exams.length,
        examSubjectResults: subjectResults.length,
        examTopicResults: topicResults.length,
      };
    });

    return { success: true, counts };
  }

  async getCronTrendInputs(userId: string): Promise<ExamsTrendInputsResponse> {
    const rows = await this.sql<{ subject_id: string; net: number; exam_id: string; rn: number }[]>`
      WITH ranked AS (
        SELECT
          esr.subject_id,
          esr.net::float AS net,
          e.id AS exam_id,
          ROW_NUMBER() OVER (
            PARTITION BY esr.subject_id ORDER BY e.date DESC, e.created_at DESC
          ) AS rn
        FROM exam_subject_results esr
        JOIN exams e ON e.id = esr.exam_id
        WHERE esr.user_id = ${userId} AND e.type = 'genel_deneme'
      )
      SELECT subject_id, net, exam_id, rn FROM ranked WHERE rn <= 3
      ORDER BY subject_id, rn ASC
    `;

    const bySubject = new Map<string, { net: number; examId: string; rn: number }[]>();
    for (const r of rows) {
      const list = bySubject.get(r.subject_id) ?? [];
      list.push({ net: Number(r.net), examId: String(r.exam_id), rn: Number(r.rn) });
      bySubject.set(r.subject_id, list);
    }

    const subjects: ExamsTrendInputsResponse["subjects"] = [];
    for (const [subjectId, list] of bySubject) {
      if (list.length < 3) continue; // rn 1..3, newest first
      subjects.push({
        subjectId,
        lastThreeNetsChronological: [list[2].net, list[1].net, list[0].net],
        latestExamId: list[0].examId,
      });
    }
    return { subjects };
  }

  async getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto> {
    const rows = await this.sql<
      { name: string; date: string; duration_min: number | null; total_net: number }[]
    >`
      SELECT
        e.name,
        e.date::text AS date,
        e.duration_min,
        COALESCE(SUM(esr.net), 0)::float AS total_net
      FROM exams e
      LEFT JOIN exam_subject_results esr ON esr.exam_id = e.id AND esr.user_id = e.user_id
      WHERE e.user_id = ${userId}
      GROUP BY e.id, e.name, e.date, e.duration_min, e.created_at
      ORDER BY e.date DESC, e.created_at DESC
      LIMIT ${Math.max(1, Math.min(50, limit))}
    `;

    return {
      recentExams: rows.map((r) => ({
        name: String(r.name),
        date: String(r.date),
        totalNet: Number(Number(r.total_net).toFixed(2)),
        durationMin: r.duration_min !== null ? Number(r.duration_min) : null,
      })),
    };
  }

  // ==========================================================================
  // W4-M — SOURCE SNAPSHOT (`assessment.getExamSnapshot` v1, §R10)
  // ==========================================================================

  async getExamSnapshot(request: AssessmentExamSnapshotRequest): Promise<AssessmentExamSnapshotResponse> {
    const userId = request.userId.toLowerCase();
    if (request.limit !== undefined && !isAssessmentExamSnapshotLimit(request.limit)) {
      throw new Error("getExamSnapshot: limit must be an integer within the snapshot bounds");
    }
    const limit = request.limit ?? ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT;
    // Strictly parse AND user-bind the cursor before touching the database.
    const cursor = request.cursor === undefined ? null : decodeExamSnapshotCursor(request.cursor, userId);
    const types = [...REPRESENTABLE_EXAM_TYPES];

    // Each page is ONE REPEATABLE READ READ ONLY transaction: the watermark W and the page rows come from the SAME
    // MVCC snapshot. The learner exams stream commits atomically with every exams write, so every change visible here
    // has sequence <= W and every later one has sequence > W.
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const w = await readExamsStreamSequence(tx, userId);
      if (cursor !== null && cursor.w !== w) {
        // The stream moved since the snapshot began: never stitch pages from different states.
        throw new ExamSnapshotStaleError();
      }

      // Live exams only (a deleted exam is simply absent); representable exams only (W4-M legacy rule — the same
      // bounds as `exam-state.ts`); keyset order `date` DESC, `created_at` DESC, `id` ASC.
      const examRows =
        cursor === null
          ? await tx<ExamStateRow[]>`
              SELECT id::text AS id, user_id::text AS user_id,
                     to_char(date, 'YYYY-MM-DD') AS date,
                     to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
                     type, total_questions, TRUE AS representable
              FROM exams
              WHERE user_id = ${userId}::uuid
                AND date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                AND created_at >= TIMESTAMPTZ '0001-01-01 00:00:00+00'
                AND created_at <= TIMESTAMPTZ '9999-12-31 23:59:59.999999+00'
                AND type = ANY(${types}::text[])
              ORDER BY date DESC, created_at DESC, id ASC
              LIMIT ${limit + 1}
            `
          : // §6 D4 — the cursor's microsecond `createdAt` is bound as TEXT and cast in SQL: a parameter the server
            // types as timestamptz goes through postgres.js's Date serializer, which cuts it to milliseconds.
            await tx<ExamStateRow[]>`
              SELECT id::text AS id, user_id::text AS user_id,
                     to_char(date, 'YYYY-MM-DD') AS date,
                     to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
                     type, total_questions, TRUE AS representable
              FROM exams
              WHERE user_id = ${userId}::uuid
                AND date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                AND created_at >= TIMESTAMPTZ '0001-01-01 00:00:00+00'
                AND created_at <= TIMESTAMPTZ '9999-12-31 23:59:59.999999+00'
                AND type = ANY(${types}::text[])
                AND (
                  date < ${cursor.afterDate}::date
                  OR (date = ${cursor.afterDate}::date AND created_at < ${cursor.afterCreatedAt}::text::timestamptz)
                  OR (date = ${cursor.afterDate}::date AND created_at = ${cursor.afterCreatedAt}::text::timestamptz
                      AND id > ${cursor.afterExamId}::uuid)
                )
              ORDER BY date DESC, created_at DESC, id ASC
              LIMIT ${limit + 1}
            `;

      const pageRows = examRows.slice(0, limit).filter(isRepresentableExamRow);
      if (pageRows.length !== Math.min(examRows.length, limit)) {
        // Fail closed — the SQL bounds and the wire checks disagree (never silently drop a row mid-page).
        throw new Error("getExamSnapshot: an exam row passed the SQL bounds but is not representable");
      }
      const subjectsByExam = await readExamSubjectRowsByExam(
        tx,
        userId,
        pageRows.map((r) => String(r.id).toLowerCase()),
      );
      const exams = pageRows.map((r) => examLiveStateFromRows(r, subjectsByExam.get(String(r.id).toLowerCase()) ?? []));
      const last = exams[exams.length - 1];
      const nextCursor =
        examRows.length > limit && last
          ? encodeExamSnapshotCursor({
              userId,
              afterDate: last.date,
              afterCreatedAt: last.createdAt,
              afterExamId: last.examId,
              w,
            })
          : null;

      const response: AssessmentExamSnapshotResponse = { userId, streamSequence: w, exams, nextCursor };
      if (!isAssessmentExamSnapshotResponse(response)) {
        // Fail closed — never emit a page the neutral contract cannot represent.
        throw new Error("getExamSnapshot: exams state is not representable under snapshot contract v1");
      }
      return response;
    });
  }
}

export function createPostgresExamsRepository(sql: postgres.Sql): PostgresExamsRepository {
  return new PostgresExamsRepository(sql);
}
