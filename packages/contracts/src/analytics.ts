/**
 * @fileoverview Domain Data Transfer Objects (DTOs) for Standalone Analytics & Insights Service.
 * Defines contracts for learning analysis read models, aggregations, and trends.
 *
 * Physical Isolation: Analytics is read-heavy and does NOT own mutation authority over learning state.
 */

// ============================================================================
// SUMMARY DTOS
// ============================================================================

export interface AnalyticsSummaryDto {
  userId: string;
  totalQuestionsSolved: number;
  overallAccuracyPct: number | null;
  overallMasteryScore: number;
  totalCompletedTopics: number;
  openWrongAnswersCount: number;
  activeSrReviewsCount: number;
  dailyStreak: number;
}

// ============================================================================
// SUBJECT HEALTH CARDS
// ============================================================================

export interface SubjectHealthCardDto {
  id: string;
  name: string;
  color: string;
  totalTopics: number;
  completedTopics: number;
  totalQuestions: number;
  accuracyOverall: number | null;
  accuracyLast14: number | null;
  openWrongCount: number;
  weakTopics: string[];
  strongTopics: string[];
  last5ExamNets: number[];
  dailyVolume: number[];
  weightTargetSharePct: number | null;
  weightActualSharePct: number | null;
}

// ============================================================================
// TOPIC MASTERY ANALYSIS
// ============================================================================

export interface TopicMasteryAnalysisDto {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  masteryScore: number;
  questionsSolved: number;
  accuracyPct: number | null;
  openWrongCount: number;
  srStep: number | null;
  lastStudiedDate: string | null;
}

// ============================================================================
// TRENDS & HEATMAP
// ============================================================================

export interface HeatmapDayDto {
  date: string;
  questionCount: number;
}

export interface SubjectAccuracyComparisonDto {
  subjectId: string;
  last14Pct: number | null;
  previous14Pct: number | null;
}

export interface MistakeReasonSliceDto {
  reason: string;
  count: number;
}

export interface TrendMetricsDto {
  heatmap: HeatmapDayDto[];
  dailyVolume: { date: string; [key: string]: number | string }[];
  accuracyComparison: SubjectAccuracyComparisonDto[];
  mistakeReasons: MistakeReasonSliceDto[];
}

// ============================================================================
// INSIGHTS & SUGGESTIONS
// ============================================================================

export interface LearningInsightDto {
  id: string;
  type: "warning" | "opportunity" | "achievement" | "recommendation";
  title: string;
  description: string;
  priority: "yuksek" | "orta" | "dusuk";
  actionable: boolean;
  subjectId?: string;
  topicId?: string;
}

export interface LearningInsightsResponse {
  userId: string;
  insights: LearningInsightDto[];
  generatedAt: string;
}

// ============================================================================
// META & HEALTH
// ============================================================================

export interface AnalyticsMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    summary: boolean;
    subjects: boolean;
    topics: boolean;
    trends: boolean;
    insights: boolean;
  };
}
