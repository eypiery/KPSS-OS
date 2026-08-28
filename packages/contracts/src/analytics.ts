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
// TOPIC MASTERY & TOPIC DETAIL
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

export interface TopicDetailWrongAnswerDto {
  id: string;
  mistakeReason: string;
  correctReasoning: string;
  status: string;
}

export interface TopicDetailSrReviewDto {
  id: string;
  reviewedAt: string;
  result: string;
  stepBefore: number;
  stepAfter: number;
}

export interface TopicDetailDto {
  id: string;
  name: string;
  subjectName: string;
  isCompleted: boolean;
  masteryScore: number;
  masteryComponents: { accuracy: number; srLevel: number; exam: number | null } | null;
  wrongAnswers: TopicDetailWrongAnswerDto[];
  srReviews: TopicDetailSrReviewDto[];
}

// ============================================================================
// REPORTS READ-MODELS
// ============================================================================

export interface WeeklyReportSubjectProgressDto {
  subjectId: string;
  subjectName: string;
  questionCount: number;
  accuracyPct: number | null;
}

export interface WeeklyReportTopicItemDto {
  id: string;
  name: string;
  subjectName: string;
  masteryScore: number;
}

export interface WeeklyReportMetricsDto {
  isoHafta: string;
  startDate: string;
  endDate: string;
  subjectProgress: WeeklyReportSubjectProgressDto[];
  bestTopics: WeeklyReportTopicItemDto[];
  worstTopics: WeeklyReportTopicItemDto[];
  wrongOpened: number;
  wrongResolved: number;
}

export interface PhaseReportMetricsDto {
  faz: string;
  questionsActual: number;
  actualBySubject: { subjectId: string; total: number }[];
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

export type InsightSeverity = "bilgi" | "uyari" | "kritik";
export type InsightStatus = "aktif" | "okundu" | "cozuldu" | "arsiv";
export type InsightType =
  | "zayif_konu"
  | "dusus_trendi"
  | "yukselis_trendi"
  | "tekrar_birikimi"
  | "davranissal"
  | "sure_yonetimi"
  | "agirlik_sapmasi"
  | "devir_tikanmasi";

export interface InsightDto {
  id: string;
  userId: string;
  type: InsightType;
  severity: InsightSeverity;
  title: string;
  body: string;
  subjectId: string | null;
  topicId: string | null;
  status: InsightStatus;
  ruleKey: string;
  dedupeKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInsightInput {
  id?: string;
  type: InsightType;
  severity: InsightSeverity;
  title: string;
  body: string;
  subjectId?: string | null;
  topicId?: string | null;
  status?: InsightStatus;
  ruleKey: string;
  dedupeKey: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InsightsBackupDto {
  userId: string;
  exportedAt: string;
  insights: InsightDto[];
}

export interface InsightsImportRequest {
  insights?: InsightDto[];
}

export interface InsightsImportResponse {
  success: boolean;
  counts: {
    insights: number;
  };
}

// ----------------------------------------------------------------------------
// INSIGHTS-CUTOVER-A — HTTP request/response DTOs
// ----------------------------------------------------------------------------

/** User-facing persisted-insight list (dashboard strip / report feed). */
export interface InsightsListResponse {
  insights: InsightDto[];
}

export interface InsightMutationResponse {
  ok: boolean;
}

/**
 * Internal (service-authenticated) nightly-cron insight reconcile. One
 * transaction: resolve active insights whose condition no longer fires
 * (respecting the R1 dirty-topic exception), then dedupe-insert the freshly
 * triggered signals.
 */
export interface InsightsReconcileInternalRequest {
  userId: string;
  signals: CreateInsightInput[];
  /** Topic ids `stepMastery` actually re-evaluated tonight (R1/R9 exception). */
  evaluatedTopicIds: string[];
}

export interface InsightsReconcileInternalResponse {
  created: number;
  resolved: number;
}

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
