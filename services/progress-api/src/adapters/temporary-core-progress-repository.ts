/**
 * @fileoverview TEMPORARY CORE PROGRESS PERSISTENCE ADAPTER
 *
 * This adapter is an explicit temporary persistence bridge for the Core PostgreSQL
 * database. It implements the pure Progress domain repository ports (IProgressRepository,
 * IWrongAnswerRepository, ISpacedRepetitionRepository, IStudySessionRepository).
 *
 * Invariant:
 * Only this adapter may import the existing Core Progress-related schemas/queries.
 * When physical Progress DB separation is completed (PROGRESS-DB-A), this adapter
 * will be replaced with an isolated Progress DB adapter.
 */

import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type {
  CreateStudySessionRequest,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  SrItemDto,
  SrRefType,
  SrReviewResult,
  SrStep,
  StudySessionDto,
  StudySessionSummaryDto,
  SubmitSrReviewResponse,
  TopicProgressDto,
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

// Core tables accessed strictly through this temporary adapter seam
import {
  srItems,
  srReviews,
  studySessions,
  topics,
  userTopicProgress,
  wrongAnswers,
} from "../../../../src/db/schema/index.js";

export class TemporaryCoreProgressRepository
  implements IProgressRepository, IWrongAnswerRepository, ISpacedRepetitionRepository, IStudySessionRepository
{
  private readonly db: ReturnType<typeof drizzle>;

  constructor(databaseUrl: string) {
    const client = postgres(databaseUrl, { max: 10 });
    this.db = drizzle(client);
  }

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  async getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null> {
    const [row] = await this.db
      .select()
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)));

    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      topicId: row.topicId,
      isCompleted: row.isCompleted,
      masteryScore: row.masteryScore,
      masteryComponents: row.masteryComponents as MasteryComponentsDto | null,
      masteryCalculatedAt: row.masteryCalculatedAt ? row.masteryCalculatedAt.toISOString() : null,
      masteryInputVersion: row.masteryInputVersion,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
    };
  }

  async listUserTopicProgress(userId: string): Promise<TopicProgressDto[]> {
    const rows = await this.db
      .select()
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      topicId: row.topicId,
      isCompleted: row.isCompleted,
      masteryScore: row.masteryScore,
      masteryComponents: row.masteryComponents as MasteryComponentsDto | null,
      masteryCalculatedAt: row.masteryCalculatedAt ? row.masteryCalculatedAt.toISOString() : null,
      masteryInputVersion: row.masteryInputVersion,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
    }));
  }

  async setTopicCompleted(userId: string, topicId: string): Promise<{ isCompleted: boolean; srItemCreated?: boolean }> {
    const [existingTopic] = await this.db
      .select({ id: topics.id })
      .from(topics)
      .where(eq(topics.id, topicId));

    if (!existingTopic) {
      throw new Error("Konu bulunamadı.");
    }

    await this.db
      .insert(userTopicProgress)
      .values({ userId, topicId, isCompleted: true })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: { isCompleted: true },
      });

    return { isCompleted: true };
  }

  async updateMastery(userId: string, topicId: string, score: number, components?: MasteryComponentsDto): Promise<void> {
    await this.db
      .insert(userTopicProgress)
      .values({
        userId,
        topicId,
        isCompleted: false,
        masteryScore: score,
        masteryComponents: components ?? null,
        masteryCalculatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: {
          masteryScore: score,
          masteryComponents: components ?? null,
          masteryCalculatedAt: new Date(),
        },
      });
  }

  async getUserOverview(userId: string): Promise<UserProgressOverviewDto> {
    const topicsProgress = await this.listUserTopicProgress(userId);
    const completedTopicsCount = topicsProgress.filter((t) => t.isCompleted).length;
    const avgMastery =
      topicsProgress.length > 0
        ? Math.round(topicsProgress.reduce((sum, t) => sum + t.masteryScore, 0) / topicsProgress.length)
        : 0;

    const [srCountRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(srItems)
      .where(and(eq(srItems.userId, userId), eq(srItems.status, "aktif")));

    const [waCountRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(wrongAnswers)
      .where(and(eq(wrongAnswers.userId, userId), eq(wrongAnswers.status, "acik")));

    return {
      userId,
      subjects: [],
      totalCompletedTopics: completedTopicsCount,
      overallMasteryScore: avgMastery,
      totalActiveSrItems: srCountRow?.count ?? 0,
      totalOpenWrongAnswers: waCountRow?.count ?? 0,
    };
  }

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  async listWrongAnswers(userId: string, options?: { status?: string; subjectId?: string; limit?: number }): Promise<WrongAnswerDto[]> {
    const conditions = [eq(wrongAnswers.userId, userId)];

    if (options?.status) {
      conditions.push(eq(wrongAnswers.status, options.status as "acik" | "cozuldu" | "arsiv"));
    }
    if (options?.subjectId) {
      conditions.push(eq(wrongAnswers.subjectId, options.subjectId));
    }

    let query = this.db
      .select()
      .from(wrongAnswers)
      .where(and(...conditions));

    if (options?.limit && options.limit > 0) {
      query = query.limit(options.limit) as typeof query;
    }

    const rows = await query;

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      subjectId: row.subjectId,
      topicId: row.topicId,
      photoPath: row.photoPath,
      source: row.source,
      difficulty: row.difficulty,
      mistakeReason: row.mistakeReason,
      correctReasoning: row.correctReasoning,
      tags: row.tags,
      status: row.status,
      consecutiveCorrect: row.consecutiveCorrect,
      examId: row.examId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getWrongAnswer(userId: string, id: string): Promise<WrongAnswerDto | null> {
    const [row] = await this.db
      .select()
      .from(wrongAnswers)
      .where(and(eq(wrongAnswers.id, id), eq(wrongAnswers.userId, userId)));

    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      subjectId: row.subjectId,
      topicId: row.topicId,
      photoPath: row.photoPath,
      source: row.source,
      difficulty: row.difficulty,
      mistakeReason: row.mistakeReason,
      correctReasoning: row.correctReasoning,
      tags: row.tags,
      status: row.status,
      consecutiveCorrect: row.consecutiveCorrect,
      examId: row.examId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createWrongAnswer(userId: string, input: CreateWrongAnswerRequest): Promise<{ id: string }> {
    const [inserted] = await this.db
      .insert(wrongAnswers)
      .values({
        userId,
        subjectId: input.subjectId,
        topicId: input.topicId,
        photoPath: input.photoPath ?? null,
        source: input.source ?? null,
        difficulty: input.difficulty ?? "orta",
        mistakeReason: input.mistakeReason,
        correctReasoning: input.correctReasoning,
        tags: input.tags ?? [],
      })
      .returning({ id: wrongAnswers.id });

    return { id: inserted.id };
  }

  async updateWrongAnswer(userId: string, input: UpdateWrongAnswerRequest): Promise<void> {
    const [updated] = await this.db
      .update(wrongAnswers)
      .set({
        subjectId: input.subjectId,
        topicId: input.topicId,
        source: input.source ?? null,
        difficulty: input.difficulty ?? "orta",
        mistakeReason: input.mistakeReason,
        correctReasoning: input.correctReasoning,
        tags: input.tags ?? [],
      })
      .where(and(eq(wrongAnswers.id, input.id), eq(wrongAnswers.userId, userId)))
      .returning({ id: wrongAnswers.id });

    if (!updated) throw new Error("Kayıt bulunamadı.");
  }

  async deleteWrongAnswer(userId: string, id: string): Promise<void> {
    // Delete linked SR item first
    await this.db
      .delete(srItems)
      .where(and(eq(srItems.wrongAnswerId, id), eq(srItems.userId, userId)));

    const [deleted] = await this.db
      .delete(wrongAnswers)
      .where(and(eq(wrongAnswers.id, id), eq(wrongAnswers.userId, userId)))
      .returning({ id: wrongAnswers.id });

    if (!deleted) throw new Error("Kayıt bulunamadı.");
  }

  // ==========================================
  // SPACED REPETITION
  // ==========================================

  async listDueReviews(userId: string, today = new Date().toISOString().slice(0, 10)): Promise<SrItemDto[]> {
    const rows = await this.db
      .select()
      .from(srItems)
      .where(
        and(
          eq(srItems.userId, userId),
          eq(srItems.status, "aktif"),
          sql`${srItems.nextReviewDate} <= ${today}`,
        ),
      );

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      refType: row.refType as SrRefType,
      topicId: row.topicId,
      wrongAnswerId: row.wrongAnswerId,
      currentStep: row.currentStep as SrStep,
      nextReviewDate: row.nextReviewDate,
      status: row.status,
      lapseCount: row.lapseCount,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getSrItem(userId: string, id: string): Promise<SrItemDto | null> {
    const [row] = await this.db
      .select()
      .from(srItems)
      .where(and(eq(srItems.id, id), eq(srItems.userId, userId)));

    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      refType: row.refType as SrRefType,
      topicId: row.topicId,
      wrongAnswerId: row.wrongAnswerId,
      currentStep: row.currentStep as SrStep,
      nextReviewDate: row.nextReviewDate,
      status: row.status,
      lapseCount: row.lapseCount,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async createSrItem(
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
  ): Promise<SrItemDto> {
    const [row] = await this.db
      .insert(srItems)
      .values({
        userId,
        refType: input.refType,
        topicId: input.topicId ?? null,
        wrongAnswerId: input.wrongAnswerId ?? null,
        currentStep: 1,
        nextReviewDate: input.nextReviewDate,
        status: "aktif",
        lapseCount: 0,
      })
      .returning();

    return {
      id: row.id,
      userId: row.userId,
      refType: row.refType as SrRefType,
      topicId: row.topicId,
      wrongAnswerId: row.wrongAnswerId,
      currentStep: row.currentStep as SrStep,
      nextReviewDate: row.nextReviewDate,
      status: row.status,
      lapseCount: row.lapseCount,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async recordReview(
    userId: string,
    srItemId: string,
    result: SrReviewResult,
    today = new Date().toISOString().slice(0, 10),
  ): Promise<SubmitSrReviewResponse> {
    const [item] = await this.db
      .select()
      .from(srItems)
      .where(and(eq(srItems.id, srItemId), eq(srItems.userId, userId), eq(srItems.status, "aktif")));

    if (!item) throw new Error("Aktif tekrar maddesi bulunamadı.");

    const transition = transitionSrItem({
      currentStep: item.currentStep as SrStep,
      today,
      result,
    });

    await this.db.insert(srReviews).values({
      userId,
      srItemId,
      result,
      stepBefore: item.currentStep,
      stepAfter: transition.stepAfter,
    });

    await this.db
      .update(srItems)
      .set({
        currentStep: transition.stepAfter,
        nextReviewDate: transition.nextReviewDate,
        status: transition.statusAfter,
        lapseCount: item.lapseCount + transition.lapseCountDelta,
      })
      .where(eq(srItems.id, srItemId));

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

  async listStudySessions(userId: string, options?: { limit?: number; date?: string }): Promise<StudySessionDto[]> {
    const conditions = [eq(studySessions.userId, userId)];
    if (options?.date) {
      conditions.push(eq(studySessions.date, options.date));
    }

    let query = this.db
      .select()
      .from(studySessions)
      .where(and(...conditions))
      .orderBy(sql`${studySessions.date} desc, ${studySessions.createdAt} desc`);

    if (options?.limit && options.limit > 0) {
      query = query.limit(options.limit) as typeof query;
    }

    const rows = await query;

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      date: row.date,
      subjectId: row.subjectId,
      topicId: row.topicId ?? "",
      taskId: row.taskId,
      questionCount: row.questionCount,
      correct: row.correct,
      wrong: row.wrong,
      blank: row.blank,
      durationMin: row.durationMin,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async createStudySession(userId: string, input: CreateStudySessionRequest): Promise<StudySessionSummaryDto> {
    const [inserted] = await this.db
      .insert(studySessions)
      .values({
        userId,
        subjectId: input.subjectId,
        topicId: input.topicId,
        taskId: input.taskId ?? null,
        questionCount: input.questionCount,
        correct: input.correct,
        wrong: input.wrong,
        blank: input.blank,
        durationMin: input.durationMin ?? null,
        source: input.source ?? null,
        date: input.date || sql`current_date`,
      })
      .returning();

    return {
      id: inserted.id,
      subjectId: inserted.subjectId,
      topicId: inserted.topicId ?? "",
      taskId: inserted.taskId,
      questionCount: inserted.questionCount,
      correct: inserted.correct,
      wrong: inserted.wrong,
      blank: inserted.blank,
    };
  }
}

export function createTemporaryCoreProgressRepositories(databaseUrl: string): ProgressRepositories {
  const repo = new TemporaryCoreProgressRepository(databaseUrl);
  return {
    progress: repo,
    wrongAnswers: repo,
    sr: repo,
    studySessions: repo,
  };
}
