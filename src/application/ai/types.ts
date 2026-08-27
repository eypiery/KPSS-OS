/**
 * AI-COACH-BACKEND-A — AI Sağlayıcı ve Koç Tip Tanımları.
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

export type AiProviderUsage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
};

export type AiProviderResponse = {
  content: string;
  provider: string;
  model: string;
  usage?: AiProviderUsage;
  latencyMs: number;
  /** Ultra/DeepSeek gibi `enable_thinking`/`reasoning_effort` destekleyen modellerden gelen isteğe bağlı akıl yürütme izi. Kullanıcıya gösterilmez, tanılama/log amaçlıdır. */
  reasoningContent?: string;
};

export interface AiProvider {
  generateText(input: AiProviderInput): Promise<AiProviderResponse>;
}

export type AiCoachThread = {
  id: string;
  userId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
};

export type AiCoachMessage = {
  id: string;
  threadId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
};

export type AiCoachUsageStatus =
  | "success"
  | "provider_error"
  | "timeout"
  | "rate_limited"
  | "invalid_response";

export type AiCoachUsageRecord = {
  id: string;
  userId: string;
  threadId: string | null;
  provider: string;
  model: string;
  requestedAt: Date;
  latencyMs: number;
  status: AiCoachUsageStatus;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  errorMessage?: string | null;
};

export type AskAiCoachInput = {
  threadId?: string;
  message: string;
  /**
   * AI-COACH-MULTI-MODEL-A — isteğe bağlı soru fotoğrafı (`data:image/jpeg|png;base64,...`).
   * Yalnızca kullanıcı NİYETİ taşır; hangi modelin çağrılacağına sunucu (router) karar verir.
   */
  imageDataUrl?: string;
};

export type AskAiCoachResult = {
  threadId: string;
  message: AiCoachMessage;
  usage?: {
    totalTokens?: number;
  };
};

/**
 * AI Koç bağlam anlık görüntüsü (KPSS-OS öğrenci durumu).
 * Hassas kimlik ve güvenlik verileri içermez.
 */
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

/**
 * AI-COACH-LATENCY-A — FAST_CONTEXT / VISION_CONTEXT: rutin sohbet ve
 * fotoğraf-açıklama istekleri için HAFİF profil. `AiCoachContext`in
 * (DEEP_CONTEXT) tam kopyası DEĞİLDİR — 14 günlük özet, ders bazlı
 * performans, denemeler ve yanlış defteri detayı gibi rutin bir soru için
 * gereksiz alanlar BİLEREK ÇIKARILMIŞTIR (prompt token hacmini azaltmak
 * için). Yalnızca "bugün ne yapmalıyım" tarzı sorulara yetecek kadar veri
 * taşır. `buildCoachSystemPrompt` her iki tipi de kabul eder (yalnızca
 * `JSON.stringify` eder, alan adlarına bağımlı değildir).
 */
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
