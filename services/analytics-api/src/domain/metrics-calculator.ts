/**
 * @fileoverview Pure Learning Metrics and Read-Model Calculator for KPSS-OS Analytics.
 * Preserves all established mathematical formulas without drift.
 */

import type {
  AnalyticsSummaryDto,
  HeatmapDayDto,
  LearningInsightDto,
  LearningInsightsResponse,
  MistakeReasonSliceDto,
  PhaseReportMetricsDto,
  SrItemDto,
  StudySessionDto,
  SubjectAccuracyComparisonDto,
  SubjectHealthCardDto,
  TopicDetailDto,
  TopicMasteryAnalysisDto,
  TopicProgressDto,
  TrendMetricsDto,
  UserProgressOverviewDto,
  WeeklyReportMetricsDto,
  WrongAnswerDto,
} from "@kpss/contracts";

export interface CanonicalSubjectInfo {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

export const CANONICAL_SUBJECTS: CanonicalSubjectInfo[] = [
  { id: "turkce", name: "Türkçe", color: "#ef4444", sortOrder: 1 },
  { id: "matematik", name: "Matematik", color: "#3b82f6", sortOrder: 2 },
  { id: "tarih", name: "Tarih", color: "#f59e0b", sortOrder: 3 },
  { id: "cografya", name: "Coğrafya", color: "#10b981", sortOrder: 4 },
  { id: "vatandaslik", name: "Vatandaşlık", color: "#8b5cf6", sortOrder: 5 },
  { id: "guncel-bilgiler", name: "Güncel Bilgiler", color: "#ec4899", sortOrder: 6 },
];

export function getSubjectInfo(id: string): CanonicalSubjectInfo {
  const s = CANONICAL_SUBJECTS.find((sub) => sub.id.toLowerCase() === id.toLowerCase());
  if (s) return s;
  return {
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    color: "#6b7280",
    sortOrder: 99,
  };
}

/**
 * Calculates high-level summary metrics.
 */
export function calculateAnalyticsSummary(
  userId: string,
  overview: UserProgressOverviewDto | null,
  topicProgress: TopicProgressDto[],
  wrongAnswers: WrongAnswerDto[],
  dueReviews: SrItemDto[],
  studySessions: StudySessionDto[],
): AnalyticsSummaryDto {
  const totalQuestions = studySessions.reduce((acc, s) => acc + s.questionCount, 0);
  const totalCorrect = studySessions.reduce((acc, s) => acc + s.correct, 0);

  const overallAccuracyPct =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 1000) / 10 : null;

  const completedTopicsCount =
    overview?.totalCompletedTopics ??
    topicProgress.filter((t) => t.isCompleted).length;

  let overallMasteryScore = overview?.overallMasteryScore ?? 0;
  if (!overview && topicProgress.length > 0) {
    const sum = topicProgress.reduce((acc, t) => acc + t.masteryScore, 0);
    overallMasteryScore = Math.round(sum / topicProgress.length);
  }

  const openWrongs = wrongAnswers.filter((w) => w.status !== "cozuldu").length;
  const activeReviews = dueReviews.length;

  // Calculate daily streak from session dates
  const distinctDates = Array.from(new Set(studySessions.map((s) => s.date))).sort().reverse();
  const dailyStreak = calculateConsecutiveStreak(distinctDates);

  return {
    userId,
    totalQuestionsSolved: totalQuestions,
    overallAccuracyPct,
    overallMasteryScore,
    totalCompletedTopics: completedTopicsCount,
    openWrongAnswersCount: openWrongs,
    activeSrReviewsCount: activeReviews,
    dailyStreak,
  };
}

export function resolveSubjectId(topicId: string, subjectId?: string): string {
  if (subjectId) return subjectId.toLowerCase();
  const lower = topicId.toLowerCase();
  if (lower.startsWith("mat")) return "matematik";
  if (lower.startsWith("trk") || lower.startsWith("tur")) return "turkce";
  if (lower.startsWith("tar")) return "tarih";
  if (lower.startsWith("cog")) return "cografya";
  if (lower.startsWith("vat")) return "vatandaslik";
  if (lower.startsWith("gun")) return "guncel-bilgiler";
  return "matematik";
}

/**
 * Calculates 6-subject health cards.
 */
export function calculateSubjectHealthCards(
  topicProgress: TopicProgressDto[],
  wrongAnswers: WrongAnswerDto[],
  studySessions: StudySessionDto[],
  today = new Date().toISOString().slice(0, 10),
): SubjectHealthCardDto[] {
  const todayMs = new Date(today).getTime();
  const fourteenDaysAgoStr = new Date(todayMs - 14 * 86400000).toISOString().slice(0, 10);

  const totalAllQuestions = studySessions.reduce((acc, s) => acc + s.questionCount, 0);

  return CANONICAL_SUBJECTS.map((sub): SubjectHealthCardDto => {
    const subTopics = topicProgress.filter(
      (t) => resolveSubjectId(t.topicId, t.subjectId) === sub.id.toLowerCase(),
    );
    const subSessions = studySessions.filter((s) => s.subjectId.toLowerCase() === sub.id.toLowerCase());
    const subSessionsLast14 = subSessions.filter((s) => s.date >= fourteenDaysAgoStr);
    const subWrongs = wrongAnswers.filter(
      (w) => w.subjectId.toLowerCase() === sub.id.toLowerCase() && w.status !== "cozuldu",
    );

    const totalQuestions = subSessions.reduce((acc, s) => acc + s.questionCount, 0);
    const totalCorrect = subSessions.reduce((acc, s) => acc + s.correct, 0);
    const accuracyOverall =
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 1000) / 10 : null;

    const questionsLast14 = subSessionsLast14.reduce((acc, s) => acc + s.questionCount, 0);
    const correctLast14 = subSessionsLast14.reduce((acc, s) => acc + s.correct, 0);
    const accuracyLast14 =
      questionsLast14 > 0 ? Math.round((correctLast14 / questionsLast14) * 1000) / 10 : null;

    const weakTopics = subTopics.filter((t) => t.masteryScore < 40).map((t) => t.topicId);
    const strongTopics = subTopics.filter((t) => t.masteryScore > 70).map((t) => t.topicId);

    // Group last 14 days volume
    const dailyVolumeMap = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(todayMs - i * 86400000).toISOString().slice(0, 10);
      dailyVolumeMap.set(d, 0);
    }
    for (const s of subSessionsLast14) {
      if (dailyVolumeMap.has(s.date)) {
        dailyVolumeMap.set(s.date, (dailyVolumeMap.get(s.date) ?? 0) + s.questionCount);
      }
    }
    const dailyVolume = Array.from(dailyVolumeMap.values());

    const actualSharePct =
      totalAllQuestions > 0 ? Math.round((totalQuestions / totalAllQuestions) * 1000) / 10 : null;

    return {
      id: sub.id,
      name: sub.name,
      color: sub.color,
      totalTopics: subTopics.length,
      completedTopics: subTopics.filter((t) => t.isCompleted).length,
      totalQuestions,
      accuracyOverall,
      accuracyLast14,
      openWrongCount: subWrongs.length,
      weakTopics,
      strongTopics,
      last5ExamNets: [],
      dailyVolume,
      weightTargetSharePct: null,
      weightActualSharePct: actualSharePct,
    };
  });
}

/**
 * Calculates topic mastery list.
 */
export function calculateTopicMasteryList(
  topicProgress: TopicProgressDto[],
  wrongAnswers: WrongAnswerDto[],
  dueReviews: SrItemDto[],
  studySessions: StudySessionDto[],
): TopicMasteryAnalysisDto[] {
  const sessionsByTopic = new Map<string, { total: number; correct: number; lastDate: string | null }>();
  for (const s of studySessions) {
    const existing = sessionsByTopic.get(s.topicId) ?? { total: 0, correct: 0, lastDate: null };
    existing.total += s.questionCount;
    existing.correct += s.correct;
    if (!existing.lastDate || s.date > existing.lastDate) {
      existing.lastDate = s.date;
    }
    sessionsByTopic.set(s.topicId, existing);
  }

  const wrongsByTopic = new Map<string, number>();
  for (const w of wrongAnswers) {
    if (w.status !== "cozuldu") {
      wrongsByTopic.set(w.topicId, (wrongsByTopic.get(w.topicId) ?? 0) + 1);
    }
  }

  const srStepByTopic = new Map<string, number>();
  for (const r of dueReviews) {
    if (r.refType === "konu" && r.topicId) {
      srStepByTopic.set(r.topicId, r.currentStep);
    }
  }

  return topicProgress.map((tp): TopicMasteryAnalysisDto => {
    const subId = resolveSubjectId(tp.topicId, tp.subjectId);
    const subInfo = getSubjectInfo(subId);
    const sessionInfo = sessionsByTopic.get(tp.topicId);
    const totalQ = sessionInfo?.total ?? 0;
    const correctQ = sessionInfo?.correct ?? 0;
    const accuracyPct = totalQ > 0 ? Math.round((correctQ / totalQ) * 1000) / 10 : null;

    return {
      id: tp.topicId,
      name: tp.topicId,
      subjectId: subId,
      subjectName: subInfo.name,
      masteryScore: tp.masteryScore,
      questionsSolved: totalQ,
      accuracyPct,
      openWrongCount: wrongsByTopic.get(tp.topicId) ?? 0,
      srStep: srStepByTopic.get(tp.topicId) ?? null,
      lastStudiedDate: sessionInfo?.lastDate ?? null,
    };
  }).sort((a, b) => a.masteryScore - b.masteryScore);
}

/**
 * Calculates trend metrics, heatmap, and mistake reason distributions.
 */
export function calculateTrends(
  wrongAnswers: WrongAnswerDto[],
  studySessions: StudySessionDto[],
  today = new Date().toISOString().slice(0, 10),
): TrendMetricsDto {
  const todayMs = new Date(today).getTime();
  const fourteenDaysAgoStr = new Date(todayMs - 14 * 86400000).toISOString().slice(0, 10);
  const twentyEightDaysAgoStr = new Date(todayMs - 28 * 86400000).toISOString().slice(0, 10);

  // Heatmap
  const heatmapMap = new Map<string, number>();
  for (const s of studySessions) {
    heatmapMap.set(s.date, (heatmapMap.get(s.date) ?? 0) + s.questionCount);
  }
  const heatmap: HeatmapDayDto[] = Array.from(heatmapMap.entries())
    .map(([date, questionCount]) => ({ date, questionCount }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Daily volume by subject
  const dailyVolumeMap = new Map<string, { date: string; [key: string]: number | string }>();
  for (const s of studySessions) {
    const row = dailyVolumeMap.get(s.date) ?? { date: s.date };
    const current = typeof row[s.subjectId] === "number" ? (row[s.subjectId] as number) : 0;
    row[s.subjectId] = current + s.questionCount;
    dailyVolumeMap.set(s.date, row);
  }
  const dailyVolume = Array.from(dailyVolumeMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Accuracy comparisons (last 14 vs previous 14)
  const last14Sessions = studySessions.filter((s) => s.date >= fourteenDaysAgoStr && s.date <= today);
  const prev14Sessions = studySessions.filter(
    (s) => s.date >= twentyEightDaysAgoStr && s.date < fourteenDaysAgoStr,
  );

  const accuracyComparison: SubjectAccuracyComparisonDto[] = CANONICAL_SUBJECTS.map((sub) => {
    const l14Sub = last14Sessions.filter((s) => s.subjectId.toLowerCase() === sub.id.toLowerCase());
    const p14Sub = prev14Sessions.filter((s) => s.subjectId.toLowerCase() === sub.id.toLowerCase());

    const l14Total = l14Sub.reduce((acc, s) => acc + s.questionCount, 0);
    const l14Correct = l14Sub.reduce((acc, s) => acc + s.correct, 0);
    const last14Pct = l14Total > 0 ? Math.round((l14Correct / l14Total) * 1000) / 10 : null;

    const p14Total = p14Sub.reduce((acc, s) => acc + s.questionCount, 0);
    const p14Correct = p14Sub.reduce((acc, s) => acc + s.correct, 0);
    const previous14Pct = p14Total > 0 ? Math.round((p14Correct / p14Total) * 1000) / 10 : null;

    return {
      subjectId: sub.id,
      last14Pct,
      previous14Pct,
    };
  });

  // Mistake reasons distribution
  const mistakeCounts = new Map<string, number>();
  for (const w of wrongAnswers) {
    mistakeCounts.set(w.mistakeReason, (mistakeCounts.get(w.mistakeReason) ?? 0) + 1);
  }
  const mistakeReasons: MistakeReasonSliceDto[] = Array.from(mistakeCounts.entries()).map(
    ([reason, count]) => ({ reason, count }),
  );

  return {
    heatmap,
    dailyVolume,
    accuracyComparison,
    mistakeReasons,
  };
}

/**
 * Derives actionable learning insights from current student progress state.
 */
export function deriveLearningInsights(
  userId: string,
  summary: AnalyticsSummaryDto,
  subjectCards: SubjectHealthCardDto[],
  topicList: TopicMasteryAnalysisDto[],
  wrongAnswers: WrongAnswerDto[],
): LearningInsightsResponse {
  const insights: LearningInsightDto[] = [];

  // 1. Weak topics warning
  const criticalWeakTopics = topicList.filter((t) => t.masteryScore < 35 && t.questionsSolved >= 10);
  for (const wt of criticalWeakTopics.slice(0, 3)) {
    insights.push({
      id: `weak-${wt.id}`,
      type: "warning",
      title: `Zayıf Konu Uyarısı: ${wt.name}`,
      description: `${wt.subjectName} dersinde bu konudaki hakimiyet skorunuz %${wt.masteryScore} seviyesinde. Tekrar ve pekiştirme çözümü önerilir.`,
      priority: "yuksek",
      actionable: true,
      subjectId: wt.subjectId,
      topicId: wt.id,
    });
  }

  // 2. Open wrong answers build-up
  const openCount = wrongAnswers.filter((w) => w.status !== "cozuldu").length;
  if (openCount >= 15) {
    insights.push({
      id: "open-wrongs-accumulation",
      type: "opportunity",
      title: "Yanlış Defteri Birikimi",
      description: `Yanlış defterinizde ${openCount} adet çözülmemiş soru birikti. Aralıklı tekrar turuna başlamak net artışınızı hızlandıracaktır.`,
      priority: "orta",
      actionable: true,
    });
  }

  // 3. Daily streak encouragement
  if (summary.dailyStreak >= 3) {
    insights.push({
      id: `streak-${summary.dailyStreak}`,
      type: "achievement",
      title: `${summary.dailyStreak} Günlük Çalışma Serisi!`,
      description: "Tebrikler! Çalışma disiplininizi harika bir istikrarla sürdürüyorsunuz.",
      priority: "dusuk",
      actionable: false,
    });
  }

  return {
    userId,
    insights,
    generatedAt: new Date().toISOString(),
  };
}

function calculateConsecutiveStreak(datesDesc: string[]): number {
  if (datesDesc.length === 0) return 0;

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  // If latest active date is not today or yesterday, streak is broken
  if (datesDesc[0] !== today && datesDesc[0] !== yesterday) {
    return 0;
  }

  let streak = 1;
  for (let i = 0; i < datesDesc.length - 1; i++) {
    const current = new Date(datesDesc[i]).getTime();
    const next = new Date(datesDesc[i + 1]).getTime();
    const diffDays = Math.round((current - next) / 86400000);
    if (diffDays === 1) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}

/**
 * Calculates full topic detail read model.
 */
export function calculateTopicDetail(
  topicId: string,
  topicProgress: TopicProgressDto | null,
  wrongAnswers: WrongAnswerDto[],
  dueReviews: SrItemDto[],
): TopicDetailDto {
  const subId = resolveSubjectId(topicId, topicProgress?.subjectId);
  const subInfo = getSubjectInfo(subId);

  const topicWrongs = wrongAnswers
    .filter((w) => w.topicId.toLowerCase() === topicId.toLowerCase())
    .map((w) => ({
      id: w.id,
      mistakeReason: w.mistakeReason,
      correctReasoning: w.correctReasoning,
      status: w.status,
    }));

  const topicReviews = dueReviews
    .filter((r) => r.refType === "konu" && r.topicId?.toLowerCase() === topicId.toLowerCase())
    .map((r) => ({
      id: r.id,
      reviewedAt: r.nextReviewDate,
      result: "aktif",
      stepBefore: r.currentStep,
      stepAfter: r.currentStep,
    }));

  return {
    id: topicId,
    name: topicId,
    subjectName: subInfo.name,
    isCompleted: topicProgress?.isCompleted ?? false,
    masteryScore: topicProgress?.masteryScore ?? 0,
    masteryComponents: topicProgress?.masteryComponents
      ? {
          accuracy: topicProgress.masteryComponents.accuracy,
          srLevel: topicProgress.masteryComponents.srLevel,
          exam: topicProgress.masteryComponents.exam,
        }
      : null,
    wrongAnswers: topicWrongs,
    srReviews: topicReviews,
  };
}

/**
 * Calculates weekly report progress metrics.
 */
export function calculateWeeklyReportMetrics(
  options: { isoHafta: string; startDate: string; endDate: string },
  topicProgress: TopicProgressDto[],
  studySessions: StudySessionDto[],
  wrongAnswers: WrongAnswerDto[],
): WeeklyReportMetricsDto {
  const { isoHafta, startDate, endDate } = options;

  // 1. Topic best and worst
  const sortedTopics = [...topicProgress].sort((a, b) => b.masteryScore - a.masteryScore);
  const bestTopics = sortedTopics.slice(0, 3).map((t) => {
    const sub = getSubjectInfo(resolveSubjectId(t.topicId, t.subjectId));
    return {
      id: t.topicId,
      name: t.topicId,
      subjectName: sub.name,
      masteryScore: t.masteryScore,
    };
  });
  const worstTopics = [...sortedTopics].reverse().slice(0, 3).map((t) => {
    const sub = getSubjectInfo(resolveSubjectId(t.topicId, t.subjectId));
    return {
      id: t.topicId,
      name: t.topicId,
      subjectName: sub.name,
      masteryScore: t.masteryScore,
    };
  });

  // 2. Subject progress for the week
  const weekSessions = studySessions.filter((s) => s.date >= startDate && s.date <= endDate);
  const subjectProgress = CANONICAL_SUBJECTS.map((sub) => {
    const subSessions = weekSessions.filter((s) => s.subjectId.toLowerCase() === sub.id.toLowerCase());
    const totalQ = subSessions.reduce((acc, s) => acc + s.questionCount, 0);
    const totalC = subSessions.reduce((acc, s) => acc + s.correct, 0);
    const accuracyPct = totalQ > 0 ? Math.round((totalC / totalQ) * 1000) / 10 : null;

    return {
      subjectId: sub.id,
      subjectName: sub.name,
      questionCount: totalQ,
      accuracyPct,
    };
  });

  // 3. Wrong answers count for the week
  const wrongOpened = wrongAnswers.filter(
    (w) => w.createdAt?.slice(0, 10) >= startDate && w.createdAt?.slice(0, 10) <= endDate,
  ).length;
  const wrongResolved = wrongAnswers.filter(
    (w) => w.status === "cozuldu" && w.updatedAt?.slice(0, 10) >= startDate && w.updatedAt?.slice(0, 10) <= endDate,
  ).length;

  return {
    isoHafta,
    startDate,
    endDate,
    subjectProgress,
    bestTopics,
    worstTopics,
    wrongOpened,
    wrongResolved,
  };
}

/**
 * Calculates phase report progress metrics.
 */
export function calculatePhaseReportMetrics(
  options: { faz: string; startDate: string; endDate: string },
  studySessions: StudySessionDto[],
): PhaseReportMetricsDto {
  const { faz, startDate, endDate } = options;
  const phaseSessions = studySessions.filter((s) => s.date >= startDate && s.date <= endDate);
  const questionsActual = phaseSessions.reduce((acc, s) => acc + s.questionCount, 0);

  const actualMap = new Map<string, number>();
  for (const s of phaseSessions) {
    actualMap.set(s.subjectId, (actualMap.get(s.subjectId) ?? 0) + s.questionCount);
  }

  const actualBySubject = CANONICAL_SUBJECTS.map((sub) => ({
    subjectId: sub.id,
    total: actualMap.get(sub.id) ?? 0,
  }));

  return {
    faz,
    questionsActual,
    actualBySubject,
  };
}
