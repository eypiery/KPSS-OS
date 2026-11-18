/**
 * @fileoverview W10-A1 — coach orchestration types, ported from Core `src/application/ai/types.ts`.
 *
 * `AiCoachContext` (DEEP_CONTEXT) and `FastAiCoachContext` (FAST/VISION_CONTEXT) are carried field-for-field and in the
 * same key order, because the prompt embeds `JSON.stringify(context, null, 2)` and prompt parity is byte-exact
 * (`src/test/w10-orchestration-parity.test.ts`). The provider shapes are the structural union of Core's and ai-api's
 * existing providers, so either family can drive the coach.
 */

export type AiMessageRole = "user" | "assistant" | "system";

export type AiConversationMessage = {
  role: AiMessageRole;
  content: string;
};

export type AiProviderInput = {
  systemPrompt: string;
  messages: AiConversationMessage[];
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
};

/** Token usage as either provider family reports it; the coach only ever reads `totalTokens` (Core behaviour). */
export type AiProviderUsage = {
  inputTokens?: number;
  outputTokens?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type AiProviderResponse = {
  content: string;
  provider: string;
  model: string;
  usage?: AiProviderUsage;
  latencyMs: number;
  /** Optional reasoning trace; never shown to the learner, never streamed. */
  reasoningContent?: string;
};

/** A text-generation provider. `provider` / `model` are read (when present) only for failed-invocation records. */
export interface AiProvider {
  readonly provider?: string;
  readonly model?: string;
  generateText(input: AiProviderInput): Promise<AiProviderResponse>;
}

export type AiCoachMessage = {
  id: string;
  threadId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
};

export type AiCoachUsageStatus = "success" | "provider_error" | "timeout" | "rate_limited" | "invalid_response";

export type AskAiCoachInput = {
  threadId?: string;
  message: string;
  /** Optional question photo (`data:image/jpeg|png;base64,...`); the server router decides the model. */
  imageDataUrl?: string;
};

export type AskAiCoachResult = {
  threadId: string;
  message: AiCoachMessage;
  usage?: {
    totalTokens?: number;
  };
};

/** AI coach context snapshot (DEEP_CONTEXT). Carries no identity or security data. */
export type AiCoachContext = {
  snapshotDate: string; // YYYY-MM-DD
  examCountdownDays: number | null;
  targetExamDate: string | null;
  studyStreakDays: number;
  recentStudySummary: {
    periodDays: number;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    blankCount: number;
    totalStudyMinutes: number;
    successRatePercentage: number;
  };
  subjectPerformance: Array<{
    subjectName: string;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    successRatePercentage: number;
  }>;
  weakestTopics: Array<{
    topicName: string;
    subjectName: string;
    wrongCount: number;
    successRatePercentage?: number;
  }>;
  recentExams: Array<{
    examName: string;
    date: string;
    totalNet: number;
    durationMinutes: number | null;
  }>;
  spacedRepetitionBacklog: {
    totalDueCount: number;
    dueItemsPreview: Array<{
      subjectName: string;
      topicName: string;
      intervalDays: number;
    }>;
  };
  wrongAnswersBacklog: {
    unresolvedCount: number;
    recentReasons: string[];
  };
  todayProgram: {
    dayNumber: number | null;
    isRestDay: boolean;
    tasks: Array<{
      title: string;
      subjectName?: string;
      isCompleted: boolean;
    }>;
  };
};

/** FAST_CONTEXT / VISION_CONTEXT: the light profile for routine and photo questions. */
export type FastAiCoachContext = {
  snapshotDate: string;
  todayQuestions: number;
  todayStudyMinutes: number;
  dueReviewsCount: number;
  priorityTopics: Array<{
    topicName: string;
    subjectName: string;
  }>;
  todayTasks: Array<{
    title: string;
    subjectName?: string;
    isCompleted: boolean;
  }>;
};
