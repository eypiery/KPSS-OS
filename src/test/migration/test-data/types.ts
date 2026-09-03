/**
 * @fileoverview Schema definitions for the Wave 0 sanitized production-like test dataset (W0-G2).
 *
 * Requirements (§M10 / §FTA42):
 * 1. Sanitized, PII-free, versioned test dataset representing realistic current learner state.
 * 2. Strictly adheres to current legacy data model (profiles, settings, user_topic_progress,
 *    study_sessions, sr_items, sr_reviews, wrong_answers, program_days, tasks, exams,
 *    exam_subject_results, exam_topic_results).
 * 3. NO future canonical concepts (no preparation_id, no ExamVersion, no CurriculumVersion,
 *    no fake attempt engine).
 * 4. Deterministic IDs and timestamps; restartable and reloadable in TEST environments.
 */

export const DATASET_FORMAT_VERSION = "1.0.0" as const;

export interface DatasetMetadata {
  readonly datasetVersion: typeof DATASET_FORMAT_VERSION;
  readonly environment: "test";
  readonly isSynthetic: true;
  readonly sanitized: true;
  readonly containsPii: false;
  readonly description: string;
  readonly createdAt: string; // ISO 8601 deterministic timestamp
  readonly totalUsers: number;
}

export type LearnerArchetype = "newbie" | "mid_progress" | "mature";

export interface SyntheticUserProfile {
  readonly id: string; // UUID v4 deterministic
  readonly email: string; // Safe synthetic email (*@test.local)
  readonly displayName: string; // Safe non-PII synthetic name
  readonly archetype: LearnerArchetype;
  readonly keRole: "none" | "author" | "reviewer" | "admin";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticUserSettings {
  readonly id: string;
  readonly userId: string;
  readonly targetExamDate: string; // YYYY-MM-DD
  readonly dailyStudyHours: number;
  readonly weeklyRestDay: number; // 0=Sunday..6=Saturday
  readonly targetNetTotal: number;
  readonly theme: "system" | "light" | "dark";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticUserTopicProgress {
  readonly id: string;
  readonly userId: string;
  readonly topicId: string;
  readonly isCompleted: boolean;
  readonly masteryScore: number;
  readonly masteryComponents: {
    readonly accuracy: number;
    readonly srLevel: number;
    readonly exam: number | null;
    readonly weights: {
      readonly ws: number;
      readonly wr: number;
      readonly wd: number;
    };
  } | null;
  readonly masteryCalculatedAt: string | null;
  readonly masteryInputVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticStudySession {
  readonly id: string;
  readonly userId: string;
  readonly taskId: string | null;
  readonly topicId: string;
  readonly questionCount: number;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly date: string; // YYYY-MM-DD
  readonly durationMinutes: number;
  readonly source: "quick_log" | "task_session" | "deneme_analizi";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticSrItem {
  readonly id: string;
  readonly userId: string;
  readonly refType: "konu" | "yanlis";
  readonly topicId: string | null;
  readonly wrongAnswerId: string | null;
  readonly currentStep: 1 | 3 | 7 | 14 | 30;
  readonly nextReviewDate: string; // YYYY-MM-DD
  readonly status: "aktif" | "kalici" | "donduruldu";
  readonly lapseCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticSrReview {
  readonly id: string;
  readonly userId: string;
  readonly srItemId: string;
  readonly reviewDate: string; // YYYY-MM-DD
  readonly result: "unuttum" | "kismen" | "hatirladim";
  readonly stepBefore: 1 | 3 | 7 | 14 | 30;
  readonly stepAfter: 1 | 3 | 7 | 14 | 30;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticWrongAnswer {
  readonly id: string;
  readonly userId: string;
  readonly topicId: string;
  readonly examId: string | null;
  readonly questionNumber: number | null;
  readonly photoPath: string | null;
  readonly notes: string | null;
  readonly resolvedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticProgramDay {
  readonly id: string;
  readonly userId: string;
  readonly date: string; // YYYY-MM-DD
  readonly isRestDay: boolean;
  readonly notes: string | null;
  readonly plannedHours: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticTask {
  readonly id: string;
  readonly userId: string;
  readonly programDayId: string;
  readonly subjectId: string;
  readonly topicId: string | null;
  readonly type:
    | "konu_calisma"
    | "soru_cozumu"
    | "tekrar"
    | "deneme"
    | "deneme_analizi"
    | "yanlis_analizi";
  readonly title: string;
  readonly targetQuestions: number | null;
  readonly status: "bekliyor" | "tamamlandi" | "devredildi" | "iptal";
  readonly carriedFromTaskId: string | null;
  readonly carryCount: number;
  readonly sortOrder: number;
  readonly completedAt: string | null;
  readonly cancelNote: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticExam {
  readonly id: string;
  readonly userId: string;
  readonly title: string;
  readonly examDate: string; // YYYY-MM-DD
  readonly totalQuestions: number;
  readonly durationMinutes: number;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticExamSubjectResult {
  readonly id: string;
  readonly userId: string;
  readonly examId: string;
  readonly subjectId: string;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly net: number; // generated column value in DB
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticExamTopicResult {
  readonly id: string;
  readonly userId: string;
  readonly examId: string;
  readonly topicId: string;
  readonly correct: number;
  readonly wrong: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SyntheticLearnerState {
  readonly profile: SyntheticUserProfile;
  readonly settings: SyntheticUserSettings;
  readonly topicProgress: readonly SyntheticUserTopicProgress[];
  readonly studySessions: readonly SyntheticStudySession[];
  readonly srItems: readonly SyntheticSrItem[];
  readonly srReviews: readonly SyntheticSrReview[];
  readonly wrongAnswers: readonly SyntheticWrongAnswer[];
  readonly programDays: readonly SyntheticProgramDay[];
  readonly tasks: readonly SyntheticTask[];
  readonly exams: readonly SyntheticExam[];
  readonly examSubjectResults: readonly SyntheticExamSubjectResult[];
  readonly examTopicResults: readonly SyntheticExamTopicResult[];
}

export interface SyntheticDataset {
  readonly meta: DatasetMetadata;
  readonly referenceCatalog: {
    readonly subjects: readonly {
      readonly id: string;
      readonly name: string;
      readonly category: "gy" | "gk";
      readonly examQuestionCount: number;
      readonly sortOrder: number;
    }[];
    readonly topics: readonly {
      readonly id: string;
      readonly subjectId: string;
      readonly name: string;
      readonly sortOrder: number;
    }[];
  };
  readonly learners: readonly SyntheticLearnerState[];
}
