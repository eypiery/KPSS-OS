/**
 * @fileoverview PostgreSQL implementation of Progress Domain Repositories.
 * Physical Isolation: Executes against dedicated Progress PostgreSQL instance only.
 */

import type postgres from "postgres";
import type {
  CreateStudySessionRequest,
  CreateStudySessionResponse,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  SrItemDto,
  SrRefType,
  SrReviewResult,
  SrStep,
  StudySessionDto,
  StudySessionMutationImpact,
  StudySessionSummaryDto,
  SubmitSrReviewResponse,
  TopicProgressDto,
  UpdateStudySessionRequest,
  UpdateWrongAnswerRequest,
  UserProgressOverviewDto,
  WrongAnswerDto,
} from "@kpss/contracts";
import type {
  IProgressRepository,
  ISpacedRepetitionRepository,
  IStudySessionRepository,
  IWrongAnswerRepository,
  ProgressRepositories,
} from "../domain/types.js";
import { addDaysToDate, transitionSrItem } from "../domain/sr-ladder.js";
import { getIstanbulDate } from "../domain/istanbul-clock.js";

// Helper for mapping topic progress row
function mapTopicProgressRow(row: Record<string, unknown>): TopicProgressDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    topicId: String(row.topic_id),
    isCompleted: Boolean(row.is_completed),
    masteryScore: Number(row.mastery_score ?? 0),
    masteryComponents: row.mastery_components ? (row.mastery_components as MasteryComponentsDto) : null,
    masteryCalculatedAt:
      row.mastery_calculated_at instanceof Date
        ? row.mastery_calculated_at.toISOString()
        : row.mastery_calculated_at
          ? String(row.mastery_calculated_at)
          : null,
    masteryInputVersion: Number(row.mastery_input_version ?? 0),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at ? String(row.updated_at) : undefined,
  };
}

// Helper for mapping wrong answer row
function mapWrongAnswerRow(row: Record<string, unknown>): WrongAnswerDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    subjectId: String(row.subject_id),
    topicId: String(row.topic_id),
    photoPath: row.photo_path ? String(row.photo_path) : null,
    source: row.source ? String(row.source) : null,
    difficulty: (row.difficulty as WrongAnswerDto["difficulty"]) ?? "orta",
    mistakeReason: String(row.mistake_reason),
    correctReasoning: String(row.correct_reasoning),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    status: (row.status as WrongAnswerDto["status"]) ?? "acik",
    consecutiveCorrect: Number(row.consecutive_correct ?? 0),
    examId: row.exam_id ? String(row.exam_id) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

// Helper for mapping SR item row
function mapSrItemRow(row: Record<string, unknown>): SrItemDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    refType: (row.ref_type as SrRefType) ?? "konu",
    topicId: row.topic_id ? String(row.topic_id) : null,
    wrongAnswerId: row.wrong_answer_id ? String(row.wrong_answer_id) : null,
    currentStep: Number(row.current_step) as SrStep,
    nextReviewDate:
      row.next_review_date instanceof Date
        ? row.next_review_date.toISOString().slice(0, 10)
        : String(row.next_review_date).slice(0, 10),
    status: (row.status as SrItemDto["status"]) ?? "aktif",
    lapseCount: Number(row.lapse_count ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

// Helper for mapping study session row
function mapStudySessionRow(row: Record<string, unknown>): StudySessionDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10),
    subjectId: String(row.subject_id),
    topicId: String(row.topic_id),
    taskId: row.task_id ? String(row.task_id) : null,
    questionCount: Number(row.question_count ?? 0),
    correct: Number(row.correct ?? 0),
    wrong: Number(row.wrong ?? 0),
    blank: Number(row.blank ?? 0),
    durationMin: row.duration_min !== null && row.duration_min !== undefined ? Number(row.duration_min) : null,
    source: row.source ? String(row.source) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export class PostgresProgressRepository
  implements IProgressRepository, IWrongAnswerRepository, ISpacedRepetitionRepository, IStudySessionRepository
{
  constructor(private readonly sql: postgres.Sql) {}

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  async getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null> {
    const rows = await this.sql`
      SELECT * FROM user_topic_progress
      WHERE user_id = ${userId}::uuid AND topic_id = ${topicId}
    `;
    if (rows.length === 0) return null;
    return mapTopicProgressRow(rows[0]);
  }

  async listUserTopicProgress(userId: string): Promise<TopicProgressDto[]> {
    const rows = await this.sql`
      SELECT * FROM user_topic_progress
      WHERE user_id = ${userId}::uuid
      ORDER BY updated_at DESC
    `;
    return rows.map(mapTopicProgressRow);
  }

  async setTopicCompleted(userId: string, topicId: string): Promise<{ isCompleted: boolean; srItemCreated?: boolean }> {
    const rows = await this.sql`
      INSERT INTO user_topic_progress (
        user_id, topic_id, is_completed, mastery_input_version, updated_at
      ) VALUES (
        ${userId}::uuid, ${topicId}, TRUE, 1, NOW()
      )
      ON CONFLICT (user_id, topic_id)
      DO UPDATE SET
        is_completed = TRUE,
        mastery_input_version = user_topic_progress.mastery_input_version + 1,
        updated_at = NOW()
      RETURNING *
    `;

    // Check if active SR item exists for this topic
    const existingSr = await this.sql`
      SELECT id FROM sr_items
      WHERE user_id = ${userId}::uuid
        AND ref_type = 'konu'
        AND topic_id = ${topicId}
        AND status = 'aktif'
    `;

    let srItemCreated = false;
    if (existingSr.length === 0) {
      const today = new Date().toISOString().slice(0, 10);
      await this.createSrItem(userId, {
        refType: "konu",
        topicId,
        nextReviewDate: addDaysToDate(today, 1),
      });
      srItemCreated = true;
    }

    return { isCompleted: rows.length > 0, srItemCreated };
  }

  async updateMastery(userId: string, topicId: string, score: number, components?: MasteryComponentsDto): Promise<void> {
    const boundedScore = Math.min(100, Math.max(0, score));
    const compJson = components ? JSON.stringify(components) : null;

    await this.sql`
      INSERT INTO user_topic_progress (
        user_id, topic_id, is_completed, mastery_score, mastery_components, mastery_calculated_at, mastery_input_version, updated_at
      ) VALUES (
        ${userId}::uuid, ${topicId}, FALSE, ${boundedScore}, ${compJson}::jsonb, NOW(), 1, NOW()
      )
      ON CONFLICT (user_id, topic_id)
      DO UPDATE SET
        mastery_score = ${boundedScore},
        mastery_components = ${compJson}::jsonb,
        mastery_calculated_at = NOW(),
        mastery_input_version = user_topic_progress.mastery_input_version + 1,
        updated_at = NOW()
    `;
  }

  async getUserOverview(userId: string): Promise<UserProgressOverviewDto> {
    const [progressRows, srCountRow, waCountRow] = await Promise.all([
      this.sql`SELECT * FROM user_topic_progress WHERE user_id = ${userId}::uuid`,
      this.sql`SELECT count(*)::int as count FROM sr_items WHERE user_id = ${userId}::uuid AND status = 'aktif'`,
      this.sql`SELECT count(*)::int as count FROM wrong_answers WHERE user_id = ${userId}::uuid AND status = 'acik'`,
    ]);

    const topicsProgress = progressRows.map(mapTopicProgressRow);
    const completedTopicsCount = topicsProgress.filter((t) => t.isCompleted).length;
    const avgMastery =
      topicsProgress.length > 0
        ? Math.round(topicsProgress.reduce((sum, t) => sum + t.masteryScore, 0) / topicsProgress.length)
        : 0;

    return {
      userId,
      subjects: [],
      totalCompletedTopics: completedTopicsCount,
      overallMasteryScore: avgMastery,
      totalActiveSrItems: Number(srCountRow[0]?.count ?? 0),
      totalOpenWrongAnswers: Number(waCountRow[0]?.count ?? 0),
    };
  }

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  async listWrongAnswers(
    userId: string,
    options?: { status?: string; subjectId?: string; limit?: number },
  ): Promise<WrongAnswerDto[]> {
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;

    let rows: postgres.RowList<postgres.Row[]>;
    if (options?.status && options?.subjectId) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = ${options.status} AND subject_id = ${options.subjectId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.status) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = ${options.status}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.subjectId) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND subject_id = ${options.subjectId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    }

    return rows.map(mapWrongAnswerRow);
  }

  async getWrongAnswer(userId: string, id: string): Promise<WrongAnswerDto | null> {
    const rows = await this.sql`
      SELECT * FROM wrong_answers
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapWrongAnswerRow(rows[0]);
  }

  async createWrongAnswer(userId: string, input: CreateWrongAnswerRequest): Promise<{ id: string }> {
    const tagsArray = input.tags ?? [];

    const rows = await this.sql`
      INSERT INTO wrong_answers (
        user_id, subject_id, topic_id, photo_path, source, difficulty,
        mistake_reason, correct_reasoning, tags, status, consecutive_correct
      ) VALUES (
        ${userId}::uuid, ${input.subjectId}, ${input.topicId},
        ${input.photoPath ?? null}, ${input.source ?? null},
        ${input.difficulty ?? "orta"}, ${input.mistakeReason},
        ${input.correctReasoning}, ${tagsArray}, 'acik', 0
      )
      RETURNING id, created_at
    `;

    const id = String(rows[0].id);

    // Auto-create active SR item for wrong answer
    const today = new Date().toISOString().slice(0, 10);
    await this.createSrItem(userId, {
      refType: "yanlis",
      wrongAnswerId: id,
      nextReviewDate: addDaysToDate(today, 1),
    });

    return { id };
  }

  async updateWrongAnswer(userId: string, input: UpdateWrongAnswerRequest): Promise<void> {
    const tagsArray = input.tags ?? [];

    const rows = await this.sql`
      UPDATE wrong_answers SET
        subject_id = ${input.subjectId},
        topic_id = ${input.topicId},
        source = ${input.source ?? null},
        difficulty = ${input.difficulty ?? "orta"},
        mistake_reason = ${input.mistakeReason},
        correct_reasoning = ${input.correctReasoning},
        tags = ${tagsArray},
        updated_at = NOW()
      WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;

    if (rows.length === 0) {
      throw new Error("Kayıt bulunamadı.");
    }
  }

  async deleteWrongAnswer(userId: string, id: string): Promise<void> {
    // Delete linked SR items first
    await this.sql`
      DELETE FROM sr_items
      WHERE wrong_answer_id = ${id}::uuid AND user_id = ${userId}::uuid
    `;

    const rows = await this.sql`
      DELETE FROM wrong_answers
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;

    if (rows.length === 0) {
      throw new Error("Kayıt bulunamadı.");
    }
  }

  // ==========================================
  // SPACED REPETITION
  // ==========================================

  async listDueReviews(userId: string, today = new Date().toISOString().slice(0, 10)): Promise<SrItemDto[]> {
    const rows = await this.sql`
      SELECT * FROM sr_items
      WHERE user_id = ${userId}::uuid
        AND status = 'aktif'
        AND next_review_date <= ${today}::date
      ORDER BY next_review_date ASC
    `;
    return rows.map(mapSrItemRow);
  }

  async getSrItem(userId: string, id: string): Promise<SrItemDto | null> {
    const rows = await this.sql`
      SELECT * FROM sr_items
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapSrItemRow(rows[0]);
  }

  async createSrItem(
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
  ): Promise<SrItemDto> {
    const waId = input.wrongAnswerId ? input.wrongAnswerId : null;

    const rows = await this.sql`
      INSERT INTO sr_items (
        user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count
      ) VALUES (
        ${userId}::uuid, ${input.refType}, ${input.topicId ?? null},
        ${waId},
        1, ${input.nextReviewDate}::date, 'aktif', 0
      )
      RETURNING *
    `;

    return mapSrItemRow(rows[0]);
  }

  async recordReview(
    userId: string,
    srItemId: string,
    result: SrReviewResult,
    today = new Date().toISOString().slice(0, 10),
  ): Promise<SubmitSrReviewResponse> {
    const [itemRow] = await this.sql`
      SELECT * FROM sr_items
      WHERE id = ${srItemId}::uuid AND user_id = ${userId}::uuid AND status = 'aktif'
    `;

    if (!itemRow) {
      throw new Error("Aktif tekrar maddesi bulunamadı.");
    }

    const item = mapSrItemRow(itemRow);
    const transition = transitionSrItem({
      currentStep: item.currentStep,
      today,
      result,
    });

    await this.sql.begin(async (tx) => {
      // 1. Insert review history
      await tx`
        INSERT INTO sr_reviews (
          user_id, sr_item_id, result, step_before, step_after, reviewed_at
        ) VALUES (
          ${userId}::uuid, ${srItemId}::uuid, ${result}, ${item.currentStep}, ${transition.stepAfter}, NOW()
        )
      `;

      // 2. Update SR item
      await tx`
        UPDATE sr_items SET
          current_step = ${transition.stepAfter},
          next_review_date = ${transition.nextReviewDate}::date,
          status = ${transition.statusAfter},
          lapse_count = sr_items.lapse_count + ${transition.lapseCountDelta},
          updated_at = NOW()
        WHERE id = ${srItemId}::uuid
      `;

      // 3. If wrong answer, update consecutive correct count
      if (item.refType === "yanlis" && item.wrongAnswerId) {
        if (result === "hatirladim") {
          await tx`
            UPDATE wrong_answers SET
              consecutive_correct = wrong_answers.consecutive_correct + 1,
              status = CASE WHEN wrong_answers.consecutive_correct + 1 >= 2 THEN 'cozuldu' ELSE wrong_answers.status END,
              updated_at = NOW()
            WHERE id = ${item.wrongAnswerId}::uuid
          `;
        } else if (result === "unuttum") {
          await tx`
            UPDATE wrong_answers SET
              consecutive_correct = 0,
              status = 'acik',
              updated_at = NOW()
            WHERE id = ${item.wrongAnswerId}::uuid
          `;
        }
      }
    });

    return {
      srItemId,
      stepBefore: item.currentStep,
      stepAfter: transition.stepAfter,
      statusAfter: transition.statusAfter,
      nextReviewDate: transition.nextReviewDate,
    };
  }

  // ==========================================
  // STUDY SESSIONS
  // ==========================================

  async listStudySessions(
    userId: string,
    options?: { limit?: number; date?: string; taskId?: string },
  ): Promise<StudySessionDto[]> {
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;

    let rows: postgres.RowList<postgres.Row[]>;
    if (options?.date && options?.taskId) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND date = ${options.date}::date AND task_id = ${options.taskId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.date) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND date = ${options.date}::date
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.taskId) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND task_id = ${options.taskId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    }

    return rows.map(mapStudySessionRow);
  }

  async getTaskQuestionCount(userId: string, taskId: string): Promise<number> {
    const rows = await this.sql<{ sum: string }[]>`
      SELECT COALESCE(SUM(question_count), 0)::text as sum
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND task_id = ${taskId}::uuid
    `;
    return Number(rows[0]?.sum ?? 0);
  }

  async getBatchTaskQuestionCounts(userId: string, taskIds: string[]): Promise<Map<string, number>> {
    if (taskIds.length === 0) return new Map();
    const rows = await this.sql<{ taskId: string; sum: string }[]>`
      SELECT task_id as "taskId", COALESCE(SUM(question_count), 0)::text as sum
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND task_id = ANY(${taskIds}::uuid[])
      GROUP BY task_id
    `;
    const result = new Map<string, number>();
    for (const r of rows) {
      if (r.taskId) result.set(r.taskId, Number(r.sum));
    }
    return result;
  }

  async getDailyActivity(
    userId: string,
    throughDate: string,
  ): Promise<{ date: string; totalQuestions: number }[]> {
    const rows = await this.sql<{ date: string; total: string }[]>`
      SELECT date::text as date, COALESCE(SUM(question_count), 0)::text as total
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND date <= ${throughDate}::date
      GROUP BY date
      ORDER BY date ASC
    `;
    return rows.map((r) => ({ date: r.date, totalQuestions: Number(r.total) }));
  }

  async getDaySessionTotals(userId: string, date: string) {
    const [totals] = await this.sql<
      { q: string; c: string; w: string; b: string; m: string }[]
    >`
      SELECT
        coalesce(sum(question_count), 0)::text as q,
        coalesce(sum(correct), 0)::text as c,
        coalesce(sum(wrong), 0)::text as w,
        coalesce(sum(blank), 0)::text as b,
        coalesce(sum(duration_min), 0)::text as m
      FROM study_sessions WHERE user_id = ${userId}::uuid AND date = ${date}::date
    `;
    const bySubject = await this.sql<
      { subject_id: string; q: string; c: string; w: string; b: string }[]
    >`
      SELECT subject_id,
        coalesce(sum(question_count), 0)::text as q,
        coalesce(sum(correct), 0)::text as c,
        coalesce(sum(wrong), 0)::text as w,
        coalesce(sum(blank), 0)::text as b
      FROM study_sessions WHERE user_id = ${userId}::uuid AND date = ${date}::date
      GROUP BY subject_id
    `;
    const perSubject: Record<
      string,
      { questionCount: number; correct: number; wrong: number; blank: number }
    > = {};
    for (const r of bySubject) {
      perSubject[r.subject_id] = {
        questionCount: Number(r.q),
        correct: Number(r.c),
        wrong: Number(r.w),
        blank: Number(r.b),
      };
    }
    return {
      totalQuestions: Number(totals?.q ?? 0),
      totalCorrect: Number(totals?.c ?? 0),
      totalWrong: Number(totals?.w ?? 0),
      totalBlank: Number(totals?.b ?? 0),
      studyMinutes: Number(totals?.m ?? 0),
      perSubject,
    };
  }

  async createStudySession(
    userId: string,
    input: CreateStudySessionRequest,
    now?: Date,
  ): Promise<CreateStudySessionResponse> {
    const sessionDate = input.date ?? getIstanbulDate(now);
    const taskId = input.taskId ? input.taskId : null;

    const rows = await this.sql`
      INSERT INTO study_sessions (
        user_id, date, subject_id, topic_id, task_id,
        question_count, correct, wrong, blank, duration_min, source
      ) VALUES (
        ${userId}::uuid, ${sessionDate}::date, ${input.subjectId}, ${input.topicId},
        ${taskId},
        ${input.questionCount}, ${input.correct}, ${input.wrong}, ${input.blank},
        ${input.durationMin ?? null}, ${input.source ?? null}
      )
      RETURNING *
    `;

    const row = rows[0];
    const summary: StudySessionSummaryDto = {
      id: String(row.id),
      subjectId: String(row.subject_id),
      topicId: String(row.topic_id),
      taskId: row.task_id ? String(row.task_id) : null,
      questionCount: Number(row.question_count),
      correct: Number(row.correct),
      wrong: Number(row.wrong),
      blank: Number(row.blank),
    };

    const impact: StudySessionMutationImpact = {
      affectedTaskIds: taskId ? [taskId] : [],
      affectedDates: [sessionDate],
    };

    return { summary, impact };
  }

  async updateStudySession(
    userId: string,
    input: UpdateStudySessionRequest,
  ): Promise<StudySessionMutationImpact> {
    const [existing] = await this.sql<{ date: string; task_id: string | null }[]>`
      SELECT date::text as date, task_id
      FROM study_sessions
      WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
    `;

    if (!existing) {
      throw new Error("Kayıt bulunamadı.");
    }

    const taskId = input.taskId ? input.taskId : null;

    const rows = await this.sql<{ date: string; task_id: string | null }[]>`
      UPDATE study_sessions SET
        subject_id = ${input.subjectId},
        topic_id = ${input.topicId},
        task_id = ${taskId},
        question_count = ${input.questionCount},
        correct = ${input.correct},
        wrong = ${input.wrong},
        blank = ${input.blank},
        duration_min = ${input.durationMin ?? null},
        source = ${input.source ?? null}
      WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
      RETURNING date::text as date, task_id
    `;

    const updated = rows[0];
    const affectedTaskIds = Array.from(
      new Set([existing.task_id, updated.task_id].filter(Boolean) as string[]),
    );
    const affectedDates = Array.from(
      new Set([existing.date, updated.date].filter(Boolean) as string[]),
    );

    return { affectedTaskIds, affectedDates };
  }

  async deleteStudySession(userId: string, id: string): Promise<StudySessionMutationImpact> {
    const rows = await this.sql<{ date: string; task_id: string | null }[]>`
      DELETE FROM study_sessions
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      RETURNING date::text as date, task_id
    `;

    if (rows.length === 0) {
      throw new Error("Kayıt bulunamadı.");
    }

    const deleted = rows[0];
    const affectedTaskIds = deleted.task_id ? [String(deleted.task_id)] : [];
    const affectedDates = deleted.date ? [String(deleted.date)] : [];

    return { affectedTaskIds, affectedDates };
  }
}

export function createPostgresProgressRepositories(sql: postgres.Sql): ProgressRepositories {
  const repo = new PostgresProgressRepository(sql);
  return {
    progress: repo,
    wrongAnswers: repo,
    sr: repo,
    studySessions: repo,
  };
}
