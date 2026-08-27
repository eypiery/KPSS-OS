/**
 * @fileoverview In-Memory Progress Repository Adapter for fast hermetic unit testing.
 */

import { randomUUID } from "node:crypto";
import type {
  CreateStudySessionRequest,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  SrItemDto,
  SrRefType,
  SrReviewResult,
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

export class InMemoryProgressRepository
  implements IProgressRepository, IWrongAnswerRepository, ISpacedRepetitionRepository, IStudySessionRepository
{
  private readonly topicProgress = new Map<string, TopicProgressDto>();
  private readonly wrongAnswers = new Map<string, WrongAnswerDto>();
  private readonly srItems = new Map<string, SrItemDto>();
  private readonly studySessions = new Map<string, StudySessionDto>();

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  async getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null> {
    const key = `${userId}:${topicId}`;
    return this.topicProgress.get(key) ?? null;
  }

  async listUserTopicProgress(userId: string): Promise<TopicProgressDto[]> {
    return Array.from(this.topicProgress.values()).filter((p) => p.userId === userId);
  }

  async setTopicCompleted(userId: string, topicId: string): Promise<{ isCompleted: boolean; srItemCreated?: boolean }> {
    const key = `${userId}:${topicId}`;
    const existing = this.topicProgress.get(key);

    const updated: TopicProgressDto = {
      id: existing?.id ?? randomUUID(),
      userId,
      topicId,
      isCompleted: true,
      masteryScore: existing?.masteryScore ?? 0,
      masteryComponents: existing?.masteryComponents ?? null,
      masteryCalculatedAt: existing?.masteryCalculatedAt ?? null,
      masteryInputVersion: (existing?.masteryInputVersion ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };

    this.topicProgress.set(key, updated);

    // Auto-create active SR item for completed topic if none exists
    const existingSr = Array.from(this.srItems.values()).find(
      (item) => item.userId === userId && item.refType === "konu" && item.topicId === topicId && item.status === "aktif",
    );

    let srItemCreated = false;
    if (!existingSr) {
      const today = new Date().toISOString().slice(0, 10);
      await this.createSrItem(userId, {
        refType: "konu",
        topicId,
        nextReviewDate: addDaysToDate(today, 1),
      });
      srItemCreated = true;
    }

    return { isCompleted: true, srItemCreated };
  }

  async updateMastery(userId: string, topicId: string, score: number, components?: MasteryComponentsDto): Promise<void> {
    const key = `${userId}:${topicId}`;
    const existing = this.topicProgress.get(key);

    this.topicProgress.set(key, {
      id: existing?.id ?? randomUUID(),
      userId,
      topicId,
      isCompleted: existing?.isCompleted ?? false,
      masteryScore: Math.min(100, Math.max(0, score)),
      masteryComponents: components ?? existing?.masteryComponents ?? null,
      masteryCalculatedAt: new Date().toISOString(),
      masteryInputVersion: (existing?.masteryInputVersion ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    });
  }

  async getUserOverview(userId: string): Promise<UserProgressOverviewDto> {
    const userTopics = await this.listUserTopicProgress(userId);
    const completedCount = userTopics.filter((t) => t.isCompleted).length;
    const avgMastery =
      userTopics.length > 0
        ? Math.round(userTopics.reduce((acc, t) => acc + t.masteryScore, 0) / userTopics.length)
        : 0;

    const activeSrCount = Array.from(this.srItems.values()).filter(
      (i) => i.userId === userId && i.status === "aktif",
    ).length;

    const openWrongCount = Array.from(this.wrongAnswers.values()).filter(
      (w) => w.userId === userId && w.status === "acik",
    ).length;

    return {
      userId,
      subjects: [],
      totalCompletedTopics: completedCount,
      overallMasteryScore: avgMastery,
      totalActiveSrItems: activeSrCount,
      totalOpenWrongAnswers: openWrongCount,
    };
  }

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  async listWrongAnswers(userId: string, options?: { status?: string; subjectId?: string; limit?: number }): Promise<WrongAnswerDto[]> {
    let items = Array.from(this.wrongAnswers.values()).filter((w) => w.userId === userId);

    if (options?.status) {
      items = items.filter((w) => w.status === options.status);
    }
    if (options?.subjectId) {
      items = items.filter((w) => w.subjectId === options.subjectId);
    }
    if (options?.limit && options.limit > 0) {
      items = items.slice(0, options.limit);
    }

    return items;
  }

  async getWrongAnswer(userId: string, id: string): Promise<WrongAnswerDto | null> {
    const item = this.wrongAnswers.get(id);
    if (!item || item.userId !== userId) return null;
    return item;
  }

  async createWrongAnswer(userId: string, input: CreateWrongAnswerRequest): Promise<{ id: string }> {
    const id = randomUUID();
    const now = new Date().toISOString();

    const wrongAnswer: WrongAnswerDto = {
      id,
      userId,
      subjectId: input.subjectId,
      topicId: input.topicId,
      photoPath: input.photoPath ?? null,
      source: input.source ?? null,
      difficulty: input.difficulty ?? "orta",
      mistakeReason: input.mistakeReason,
      correctReasoning: input.correctReasoning,
      tags: input.tags ?? [],
      status: "acik",
      consecutiveCorrect: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.wrongAnswers.set(id, wrongAnswer);

    // Auto-create active SR item for wrong answer
    const today = now.slice(0, 10);
    await this.createSrItem(userId, {
      refType: "yanlis",
      wrongAnswerId: id,
      nextReviewDate: addDaysToDate(today, 1),
    });

    return { id };
  }

  async updateWrongAnswer(userId: string, input: UpdateWrongAnswerRequest): Promise<void> {
    const existing = await this.getWrongAnswer(userId, input.id);
    if (!existing) throw new Error("Kayıt bulunamadı.");

    const updated: WrongAnswerDto = {
      ...existing,
      subjectId: input.subjectId,
      topicId: input.topicId,
      source: input.source ?? existing.source,
      difficulty: input.difficulty ?? existing.difficulty,
      mistakeReason: input.mistakeReason,
      correctReasoning: input.correctReasoning,
      tags: input.tags ?? existing.tags,
      updatedAt: new Date().toISOString(),
    };

    this.wrongAnswers.set(input.id, updated);
  }

  async deleteWrongAnswer(userId: string, id: string): Promise<void> {
    const existing = await this.getWrongAnswer(userId, id);
    if (!existing) throw new Error("Kayıt bulunamadı.");

    // Delete linked SR items
    for (const [srId, item] of this.srItems.entries()) {
      if (item.wrongAnswerId === id && item.userId === userId) {
        this.srItems.delete(srId);
      }
    }

    this.wrongAnswers.delete(id);
  }

  // ==========================================
  // SPACED REPETITION
  // ==========================================

  async listDueReviews(userId: string, today = new Date().toISOString().slice(0, 10)): Promise<SrItemDto[]> {
    return Array.from(this.srItems.values()).filter(
      (item) => item.userId === userId && item.status === "aktif" && item.nextReviewDate <= today,
    );
  }

  async getSrItem(userId: string, id: string): Promise<SrItemDto | null> {
    const item = this.srItems.get(id);
    if (!item || item.userId !== userId) return null;
    return item;
  }

  async createSrItem(
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
  ): Promise<SrItemDto> {
    const id = randomUUID();
    const item: SrItemDto = {
      id,
      userId,
      refType: input.refType,
      topicId: input.topicId ?? null,
      wrongAnswerId: input.wrongAnswerId ?? null,
      currentStep: 1,
      nextReviewDate: input.nextReviewDate,
      status: "aktif",
      lapseCount: 0,
      createdAt: new Date().toISOString(),
    };

    this.srItems.set(id, item);
    return item;
  }

  async recordReview(
    userId: string,
    srItemId: string,
    result: SrReviewResult,
    today = new Date().toISOString().slice(0, 10),
  ): Promise<SubmitSrReviewResponse> {
    const item = await this.getSrItem(userId, srItemId);
    if (!item || item.status !== "aktif") {
      throw new Error("Aktif tekrar maddesi bulunamadı.");
    }

    const transition = transitionSrItem({
      currentStep: item.currentStep,
      today,
      result,
    });

    const updated: SrItemDto = {
      ...item,
      currentStep: transition.stepAfter,
      nextReviewDate: transition.nextReviewDate,
      status: transition.statusAfter,
      lapseCount: item.lapseCount + transition.lapseCountDelta,
    };

    this.srItems.set(srItemId, updated);

    // If it's a wrong answer review, update consecutive correct count
    if (item.refType === "yanlis" && item.wrongAnswerId) {
      const wa = this.wrongAnswers.get(item.wrongAnswerId);
      if (wa) {
        if (result === "hatirladim") {
          const nextConsecutive = wa.consecutiveCorrect + 1;
          const status = nextConsecutive >= 2 ? "cozuldu" : wa.status;
          this.wrongAnswers.set(item.wrongAnswerId, {
            ...wa,
            consecutiveCorrect: nextConsecutive,
            status,
            updatedAt: new Date().toISOString(),
          });
        } else if (result === "unuttum") {
          this.wrongAnswers.set(item.wrongAnswerId, {
            ...wa,
            consecutiveCorrect: 0,
            status: "acik",
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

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
    let items = Array.from(this.studySessions.values()).filter((s) => s.userId === userId);

    if (options?.date) {
      items = items.filter((s) => s.date === options.date);
    }
    if (options?.limit && options.limit > 0) {
      items = items.slice(0, options.limit);
    }

    return items;
  }

  async createStudySession(userId: string, input: CreateStudySessionRequest): Promise<StudySessionSummaryDto> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const sessionDate = input.date || now.slice(0, 10);

    const session: StudySessionDto = {
      id,
      userId,
      date: sessionDate,
      subjectId: input.subjectId,
      topicId: input.topicId,
      taskId: input.taskId ?? null,
      questionCount: input.questionCount,
      correct: input.correct,
      wrong: input.wrong,
      blank: input.blank,
      durationMin: input.durationMin ?? null,
      source: input.source ?? null,
      createdAt: now,
    };

    this.studySessions.set(id, session);

    return {
      id,
      subjectId: input.subjectId,
      topicId: input.topicId,
      taskId: input.taskId ?? null,
      questionCount: input.questionCount,
      correct: input.correct,
      wrong: input.wrong,
      blank: input.blank,
    };
  }

  async updateStudySession(
    userId: string,
    input: {
      id: string;
      subjectId: string;
      topicId: string;
      taskId?: string | null;
      questionCount: number;
      correct: number;
      wrong: number;
      blank: number;
      durationMin?: number | null;
      source?: string | null;
    },
  ): Promise<void> {
    const existing = this.studySessions.get(input.id);
    if (!existing || existing.userId !== userId) {
      throw new Error("Kayıt bulunamadı.");
    }

    const updated: StudySessionDto = {
      ...existing,
      subjectId: input.subjectId,
      topicId: input.topicId,
      taskId: input.taskId ?? null,
      questionCount: input.questionCount,
      correct: input.correct,
      wrong: input.wrong,
      blank: input.blank,
      durationMin: input.durationMin ?? null,
      source: input.source ?? null,
    };

    this.studySessions.set(input.id, updated);
  }

  async deleteStudySession(userId: string, id: string): Promise<void> {
    const existing = this.studySessions.get(id);
    if (!existing || existing.userId !== userId) {
      throw new Error("Kayıt bulunamadı.");
    }
    this.studySessions.delete(id);
  }
}

export function createInMemoryProgressRepositories(): ProgressRepositories {
  const repo = new InMemoryProgressRepository();
  return {
    progress: repo,
    wrongAnswers: repo,
    sr: repo,
    studySessions: repo,
  };
}
