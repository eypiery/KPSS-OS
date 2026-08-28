/**
 * @fileoverview In-Memory Progress Repository Adapter for fast hermetic unit testing.
 */

import { randomUUID } from "node:crypto";
import type {
  CreateStudySessionRequest,
  CreateStudySessionResponse,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  ProgressAiContextDto,
  ProgressBackupDto,
  ProgressCronInsightInputsResponse,
  ProgressCronMasteryResponse,
  ProgressCronMasteryTopicResultDto,
  ProgressCronSrDebtResponse,
  ProgressImportRequest,
  ProgressImportResponse,
  SrItemDto,
  SrRefType,
  SrReviewResult,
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
  IProgressBackupRepository,
  IProgressRepository,
  ISpacedRepetitionRepository,
  IStudySessionRepository,
  IWrongAnswerRepository,
  ProgressRepositories,
} from "../domain/types.js";
import { addDaysToDate, srStepToLevelScore, transitionSrItem } from "../domain/sr-ladder.js";
import { calculateMasteryScore } from "../domain/mastery-calculator.js";
import { getIstanbulDate } from "../domain/istanbul-clock.js";

export class InMemoryProgressRepository
  implements
    IProgressRepository,
    IWrongAnswerRepository,
    ISpacedRepetitionRepository,
    IStudySessionRepository,
    IProgressBackupRepository
{
  private readonly topicProgress = new Map<string, TopicProgressDto>();
  private readonly wrongAnswers = new Map<string, WrongAnswerDto>();
  private readonly srItems = new Map<string, SrItemDto>();
  private readonly srReviews: Array<{
    id: string;
    userId: string;
    srItemId: string;
    reviewedAt: string;
    result: string;
    stepBefore: number;
    stepAfter: number;
  }> = [];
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

  async listWrongAnswers(
    userId: string,
    options?: { status?: string; subjectId?: string; limit?: number; ids?: string[] },
  ): Promise<WrongAnswerDto[]> {
    let items = Array.from(this.wrongAnswers.values()).filter((w) => w.userId === userId);

    if (options?.ids) {
      const set = new Set(options.ids);
      return items.filter((w) => set.has(w.id));
    }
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

  async setPhotoPath(userId: string, id: string, photoPath: string | null): Promise<boolean> {
    const existing = this.wrongAnswers.get(id);
    if (!existing || existing.userId !== userId) return false;
    this.wrongAnswers.set(id, { ...existing, photoPath, updatedAt: new Date().toISOString() });
    return true;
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

  async listActiveTopicIds(userId: string): Promise<string[]> {
    const ids = new Set<string>();
    for (const item of this.srItems.values()) {
      if (item.userId === userId && item.refType === "konu" && item.status === "aktif" && item.topicId) {
        ids.add(item.topicId);
      }
    }
    return [...ids];
  }

  async getSrItem(userId: string, id: string): Promise<SrItemDto | null> {
    const item = this.srItems.get(id);
    if (!item || item.userId !== userId) return null;
    return item;
  }

  private markTopicDirty(userId: string, topicId: string): void {
    const key = `${userId}:${topicId}`;
    const existing = this.topicProgress.get(key);
    if (existing) {
      existing.masteryCalculatedAt = null;
      existing.masteryInputVersion = (existing.masteryInputVersion ?? 0) + 1;
      existing.updatedAt = new Date().toISOString();
    } else {
      this.topicProgress.set(key, {
        id: randomUUID(),
        userId,
        topicId,
        isCompleted: false,
        masteryScore: 0,
        masteryComponents: null,
        masteryCalculatedAt: null,
        masteryInputVersion: 1,
        updatedAt: new Date().toISOString(),
      });
    }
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
    if (input.refType === "konu" && input.topicId) {
      this.markTopicDirty(userId, input.topicId);
    }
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
    if (item.refType === "konu" && item.topicId) {
      this.markTopicDirty(userId, item.topicId);
    }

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

  async listStudySessions(
    userId: string,
    options?: { limit?: number; date?: string; taskId?: string },
  ): Promise<StudySessionDto[]> {
    let items = Array.from(this.studySessions.values()).filter((s) => s.userId === userId);

    if (options?.date) {
      items = items.filter((s) => s.date === options.date);
    }
    if (options?.taskId) {
      items = items.filter((s) => s.taskId === options.taskId);
    }
    if (options?.limit && options.limit > 0) {
      items = items.slice(0, options.limit);
    }

    return items;
  }

  async getTaskQuestionCount(userId: string, taskId: string): Promise<number> {
    const list = Array.from(this.studySessions.values()).filter(
      (s) => s.userId === userId && s.taskId === taskId,
    );
    return list.reduce((sum, s) => sum + s.questionCount, 0);
  }

  async getBatchTaskQuestionCounts(userId: string, taskIds: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    for (const s of this.studySessions.values()) {
      if (s.userId === userId && s.taskId && taskIds.includes(s.taskId)) {
        result.set(s.taskId, (result.get(s.taskId) ?? 0) + s.questionCount);
      }
    }
    return result;
  }

  async getDailyActivity(
    userId: string,
    throughDate: string,
  ): Promise<{ date: string; totalQuestions: number }[]> {
    const byDate = new Map<string, number>();
    for (const s of this.studySessions.values()) {
      const date = typeof s.date === "string" ? s.date : "";
      if (s.userId === userId && date && date <= throughDate) {
        byDate.set(date, (byDate.get(date) ?? 0) + s.questionCount);
      }
    }
    return [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, totalQuestions]) => ({ date, totalQuestions }));
  }

  async getDaySessionTotals(userId: string, date: string) {
    const sessions = Array.from(this.studySessions.values()).filter(
      (s) => s.userId === userId && s.date === date,
    );
    const perSubject: Record<
      string,
      { questionCount: number; correct: number; wrong: number; blank: number }
    > = {};
    let totalQuestions = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalBlank = 0;
    let studyMinutes = 0;
    for (const s of sessions) {
      totalQuestions += s.questionCount;
      totalCorrect += s.correct;
      totalWrong += s.wrong;
      totalBlank += s.blank;
      studyMinutes += s.durationMin ?? 0;
      const cur = perSubject[s.subjectId] ?? { questionCount: 0, correct: 0, wrong: 0, blank: 0 };
      cur.questionCount += s.questionCount;
      cur.correct += s.correct;
      cur.wrong += s.wrong;
      cur.blank += s.blank;
      perSubject[s.subjectId] = cur;
    }
    return { totalQuestions, totalCorrect, totalWrong, totalBlank, studyMinutes, perSubject };
  }

  async createStudySession(
    userId: string,
    input: CreateStudySessionRequest,
    nowDate?: Date,
  ): Promise<CreateStudySessionResponse> {
    const id = randomUUID();
    const nowIso = nowDate ? nowDate.toISOString() : new Date().toISOString();
    const sessionDate = input.date || getIstanbulDate(nowDate);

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
      createdAt: nowIso,
    };

    this.studySessions.set(id, session);
    this.markTopicDirty(userId, input.topicId);

    const summary: StudySessionSummaryDto = {
      id,
      subjectId: input.subjectId,
      topicId: input.topicId,
      taskId: input.taskId ?? null,
      questionCount: input.questionCount,
      correct: input.correct,
      wrong: input.wrong,
      blank: input.blank,
    };

    const impact: StudySessionMutationImpact = {
      affectedTaskIds: input.taskId ? [input.taskId] : [],
      affectedDates: [sessionDate],
    };

    return { summary, impact };
  }

  async updateStudySession(
    userId: string,
    input: UpdateStudySessionRequest,
  ): Promise<StudySessionMutationImpact> {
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
    this.markTopicDirty(userId, existing.topicId);
    this.markTopicDirty(userId, input.topicId);

    const affectedTaskIds = Array.from(
      new Set([existing.taskId, updated.taskId].filter(Boolean) as string[]),
    );
    const affectedDates = Array.from(
      new Set([existing.date, updated.date].filter(Boolean) as string[]),
    );

    return { affectedTaskIds, affectedDates };
  }

  async deleteStudySession(userId: string, id: string): Promise<StudySessionMutationImpact> {
    const existing = this.studySessions.get(id);
    if (!existing || existing.userId !== userId) {
      throw new Error("Kayıt bulunamadı.");
    }
    this.studySessions.delete(id);
    this.markTopicDirty(userId, existing.topicId);

    const affectedTaskIds = existing.taskId ? [existing.taskId] : [];
    const affectedDates = existing.date ? [existing.date] : [];

    return { affectedTaskIds, affectedDates };
  }

  // ==========================================
  // CRON / MASTERY & SR DEBT
  // ==========================================

  async runCronMastery(userId: string): Promise<ProgressCronMasteryResponse> {
    const dirtyTopicIds = new Set<string>();
    for (const p of this.topicProgress.values()) {
      if (p.userId === userId && !p.masteryCalculatedAt) dirtyTopicIds.add(p.topicId);
    }

    const topicIds = Array.from(dirtyTopicIds);
    const results: ProgressCronMasteryTopicResultDto[] = [];

    for (const topicId of topicIds) {
      const sessions = Array.from(this.studySessions.values())
        .filter((s) => s.userId === userId && s.topicId === topicId)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 50);

      const totalQuestions = sessions.reduce((sum, s) => sum + s.questionCount, 0);
      const totalCorrect = sessions.reduce((sum, s) => sum + s.correct, 0);
      const last50AccuracyPct = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

      const srItem = Array.from(this.srItems.values()).find(
        (i) => i.userId === userId && i.refType === "konu" && i.topicId === topicId,
      );
      const srLevelScore = srItem ? srStepToLevelScore(srItem.currentStep, srItem.status) : 0;

      const { score, components } = calculateMasteryScore({
        last50AccuracyPct,
        srLevelScore,
        examNormPerf: null,
      });

      const key = `${userId}:${topicId}`;
      const existing = this.topicProgress.get(key);
      this.topicProgress.set(key, {
        id: existing?.id ?? randomUUID(),
        userId,
        topicId,
        isCompleted: existing?.isCompleted ?? false,
        masteryScore: score,
        masteryComponents: components,
        masteryCalculatedAt: new Date().toISOString(),
        masteryInputVersion: (existing?.masteryInputVersion ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      });

      results.push({ topicId, masteryScore: score, accumulatedQuestions: totalQuestions, last50AccuracyPct });
    }

    return { evaluatedTopicIds: topicIds, results };
  }

  /** INSIGHT-RULE-RESTORE-A — see `IProgressBackupRepository.getCronInsightInputs`. */
  async getCronInsightInputs(userId: string, today: string): Promise<ProgressCronInsightInputsResponse> {
    const cutoff = new Date(`${today}T00:00:00.000Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 14);
    const cutoffIso = cutoff.toISOString();

    const bySubject = new Map<string, Record<string, number>>();
    for (const w of this.wrongAnswers.values()) {
      if (w.userId !== userId || w.createdAt < cutoffIso) continue;
      const counts = bySubject.get(w.subjectId) ?? {};
      counts[w.mistakeReason] = (counts[w.mistakeReason] ?? 0) + 1;
      bySubject.set(w.subjectId, counts);
    }

    const totals = new Map<string, number>();
    for (const s of this.studySessions.values()) {
      if (s.userId !== userId || !s.subjectId) continue;
      totals.set(s.subjectId, (totals.get(s.subjectId) ?? 0) + s.questionCount);
    }

    return {
      behavioralBySubject: [...bySubject.entries()].map(([subjectId, reasonCounts]) => ({ subjectId, reasonCounts })),
      subjectQuestionTotals: [...totals.entries()].map(([subjectId, totalQuestions]) => ({ subjectId, totalQuestions })),
    };
  }

  /** Test-only — drop every row for one user (harness `afterEach` isolation). */
  resetUserForTests(userId: string): void {
    for (const [k, v] of this.topicProgress) if (v.userId === userId) this.topicProgress.delete(k);
    for (const [k, v] of this.wrongAnswers) if (v.userId === userId) this.wrongAnswers.delete(k);
    for (const [k, v] of this.srItems) if (v.userId === userId) this.srItems.delete(k);
    for (const [k, v] of this.studySessions) if (v.userId === userId) this.studySessions.delete(k);
    for (let i = this.srReviews.length - 1; i >= 0; i--) {
      if (this.srReviews[i].userId === userId) this.srReviews.splice(i, 1);
    }
  }

  async getSrDebt(userId: string, today: string): Promise<ProgressCronSrDebtResponse> {
    const active = Array.from(this.srItems.values()).filter((i) => i.userId === userId && i.status === "aktif");
    const overdueSrCount = active.filter((i) => i.nextReviewDate < today).length;
    const dueTodaySrCount = active.filter((i) => i.nextReviewDate === today).length;
    return { overdueSrCount, dueTodaySrCount };
  }

  // ==========================================
  // BACKUP EXPORT & IMPORT
  // ==========================================

  async exportBackup(userId: string): Promise<ProgressBackupDto> {
    return {
      userId,
      exportedAt: new Date().toISOString(),
      userTopicProgress: Array.from(this.topicProgress.values()).filter((p) => p.userId === userId),
      wrongAnswers: Array.from(this.wrongAnswers.values()).filter((w) => w.userId === userId),
      srItems: Array.from(this.srItems.values()).filter((i) => i.userId === userId),
      srReviews: this.srReviews.filter((r) => r.userId === userId),
      studySessions: Array.from(this.studySessions.values()).filter((s) => s.userId === userId),
    };
  }

  async importBackup(userId: string, data: ProgressImportRequest): Promise<ProgressImportResponse> {
    const counts = {
      userTopicProgress: 0,
      wrongAnswers: 0,
      srItems: 0,
      srReviews: 0,
      studySessions: 0,
    };

    // Clean existing
    for (const [k, p] of this.topicProgress.entries()) {
      if (p.userId === userId) this.topicProgress.delete(k);
    }
    for (const [k, w] of this.wrongAnswers.entries()) {
      if (w.userId === userId) this.wrongAnswers.delete(k);
    }
    for (const [k, i] of this.srItems.entries()) {
      if (i.userId === userId) this.srItems.delete(k);
    }
    for (const [k, s] of this.studySessions.entries()) {
      if (s.userId === userId) this.studySessions.delete(k);
    }
    for (let idx = this.srReviews.length - 1; idx >= 0; idx--) {
      if (this.srReviews[idx].userId === userId) this.srReviews.splice(idx, 1);
    }

    // Insert new
    for (const p of data.userTopicProgress ?? []) {
      this.topicProgress.set(`${userId}:${p.topicId}`, { ...p, userId, id: p.id ?? randomUUID() });
      counts.userTopicProgress++;
    }
    for (const s of data.studySessions ?? []) {
      const id = s.id ?? randomUUID();
      this.studySessions.set(id, { ...s, id, userId });
      counts.studySessions++;
    }
    for (const w of data.wrongAnswers ?? []) {
      const id = w.id ?? randomUUID();
      this.wrongAnswers.set(id, { ...w, id, userId });
      counts.wrongAnswers++;
    }
    for (const i of data.srItems ?? []) {
      const id = i.id ?? randomUUID();
      this.srItems.set(id, { ...i, id, userId });
      counts.srItems++;
    }
    for (const r of data.srReviews ?? []) {
      this.srReviews.push({ ...r, id: r.id ?? randomUUID(), userId });
      counts.srReviews++;
    }

    return { success: true, counts };
  }

  // ==========================================
  // AI CONTEXT & PRIORITY CANDIDATES
  // ==========================================

  async getAiContext(userId: string, today: string): Promise<ProgressAiContextDto> {
    const userSessions = Array.from(this.studySessions.values()).filter((s) => s.userId === userId);
    const todaySessions = userSessions.filter((s) => s.date === today);

    const todayQuestions = todaySessions.reduce((sum, s) => sum + s.questionCount, 0);
    const todayStudyMinutes = todaySessions.reduce((sum, s) => sum + (s.durationMin ?? 0), 0);

    const userSr = Array.from(this.srItems.values()).filter((i) => i.userId === userId && i.status === "aktif");
    const dueReviewsCount = userSr.filter((i) => i.nextReviewDate <= today).length;
    const srBacklogCount = userSr.filter((i) => i.nextReviewDate < today).length;

    const openWa = Array.from(this.wrongAnswers.values()).filter((w) => w.userId === userId && w.status === "acik");
    const waCountByTopic = new Map<string, number>();
    for (const wa of openWa) {
      waCountByTopic.set(wa.topicId, (waCountByTopic.get(wa.topicId) ?? 0) + 1);
    }

    const sortedTopics = Array.from(waCountByTopic.entries())
      .map(([topicId, wrongCount]) => ({ topicId, wrongCount }))
      .sort((a, b) => b.wrongCount - a.wrongCount);

    const priorityTopics = sortedTopics.slice(0, 5);
    const weakTopics = sortedTopics.slice(0, 10);

    const totalQuestions = userSessions.reduce((sum, s) => sum + s.questionCount, 0);
    const correctCount = userSessions.reduce((sum, s) => sum + s.correct, 0);
    const wrongCount = userSessions.reduce((sum, s) => sum + s.wrong, 0);
    const blankCount = userSessions.reduce((sum, s) => sum + s.blank, 0);
    const totalStudyMinutes = userSessions.reduce((sum, s) => sum + (s.durationMin ?? 0), 0);

    return {
      todayQuestions,
      todayStudyMinutes,
      dueReviewsCount,
      priorityTopics,
      weakTopics,
      srBacklogCount,
      waBacklogCount: openWa.length,
      studySummary: {
        totalQuestions,
        correctCount,
        wrongCount,
        blankCount,
        totalStudyMinutes,
      },
    };
  }

  async getPriorityCandidates(today: string): Promise<string[]> {
    const userIds = new Set<string>();
    for (const p of this.topicProgress.values()) {
      if (!p.masteryCalculatedAt) userIds.add(p.userId);
    }
    for (const i of this.srItems.values()) {
      if (i.status === "aktif" && i.nextReviewDate <= today) userIds.add(i.userId);
    }
    for (const s of this.studySessions.values()) {
      if (s.date === today) userIds.add(s.userId);
    }
    return Array.from(userIds);
  }

  clear(): void {
    this.topicProgress.clear();
    this.wrongAnswers.clear();
    this.srItems.clear();
    this.srReviews.length = 0;
    this.studySessions.clear();
  }
}

export function createInMemoryProgressRepositories(): ProgressRepositories {
  const repo = new InMemoryProgressRepository();
  return {
    progress: repo,
    wrongAnswers: repo,
    sr: repo,
    studySessions: repo,
    backup: repo,
    system: repo,
  };
}


