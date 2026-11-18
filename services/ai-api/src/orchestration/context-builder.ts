/**
 * @fileoverview W10-A1 — the `owner` learner-context source (AI_CONTEXT_SOURCE=owner, the default).
 *
 * A behaviour-parity port of Core `src/application/ai/context.ts` (`buildAiCoachContext` / `buildFastAiCoachContext`)
 * over ai-api's own owner clients (`sources/**`, caller `ai-api`), with two deliberate differences in the new path only:
 *  - "today" is the Europe/Istanbul date ai-api computes (D-W10-7) instead of Core's `select app_today()` Core-DB read
 *    (C1/C7): ai-api opens no Core database connection;
 *  - progress receives that date explicitly as `today=` (C8).
 * Everything else is carried verbatim (D-W10-13): the hard-coded streak heuristic, the always-empty
 * `subjectPerformance` / `dueItemsPreview` / `recentReasons`, and `recentStudySummary.periodDays` = the legacy label 14
 * over ALL-TIME sums (D-W10-19, C20). Topic and subject names come from `@kpss/curriculum` exactly as in Core.
 *
 * Owner reads per profile (identical to Core):
 *   deep: settings user, progress ai-context, exams ai-context (limit 5), planner today
 *   fast: progress ai-context, planner today
 * Degrade (identical to Core): a failed progress or settings read → `null` → the zero/empty defaults below; a failed
 * exams read → no recent exams; a failed planner read → no program. An owner failure never fails the ask.
 */

import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import type { AiOrchestrationConfig } from "../config.js";
import { createExamsAiContextClient, EXAMS_AI_CONTEXT_TIMEOUT_MS, type ExamsAiContextClient } from "../sources/exams-ai-context-client.js";
import { createOwnerHttpClient } from "../sources/owner-http.js";
import { createPlannerTodayClient, PLANNER_TODAY_TIMEOUT_MS, type PlannerTodayClient } from "../sources/planner-today-client.js";
import {
  createProgressAiContextClient,
  PROGRESS_AI_CONTEXT_TIMEOUT_MS,
  type ProgressAiContextClient,
} from "../sources/progress-ai-context-client.js";
import { createSettingsUserClient, SETTINGS_USER_TIMEOUT_MS, type SettingsUserClient } from "../sources/settings-user-client.js";
import {
  AI_COACH_CONTEXT_DAYS,
  AI_COACH_CONTEXT_MAX_EXAMS,
  AI_COACH_CONTEXT_MAX_WEAK_TOPICS,
  AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS,
} from "./coach-config.js";
import type { CoachContextProfile, LearnerContextSource, LoadedLearnerContext } from "./ports.js";
import type { AiCoachContext, FastAiCoachContext } from "./types.js";

export interface OwnerContextClients {
  readonly progress: ProgressAiContextClient;
  readonly exams: ExamsAiContextClient;
  readonly planner: PlannerTodayClient;
  readonly settings: SettingsUserClient;
}

function getCurriculumCatalogMap(): Map<string, { topicName: string; subjectName: string }> {
  const map = new Map<string, { topicName: string; subjectName: string }>();
  for (const t of CANONICAL_TOPICS) {
    const subj = getSubjectByKey(t.subjectKey);
    const subjName = subj?.name ?? "Ders";
    map.set(t.key, { topicName: t.name, subjectName: subjName });
    map.set(t.name, { topicName: t.name, subjectName: subjName });
  }
  return map;
}

/** FAST_CONTEXT / VISION_CONTEXT (Core `buildFastAiCoachContext`). */
export async function buildOwnerFastAiCoachContext(
  clients: OwnerContextClients,
  userId: string,
  today: string,
): Promise<FastAiCoachContext> {
  const [progressContext, plannerToday] = await Promise.all([
    clients.progress.getAiContext(userId, today),
    clients.planner.getToday(userId),
  ]);

  const catalogMap = getCurriculumCatalogMap();

  const priorityTopics = (progressContext?.priorityTopics ?? [])
    .slice(0, AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS)
    .map((pt) => {
      const cat = catalogMap.get(pt.topicId);
      return {
        topicName: cat?.topicName ?? pt.topicId,
        subjectName: cat?.subjectName ?? "Ders",
      };
    });

  return {
    snapshotDate: today,
    todayQuestions: progressContext?.todayQuestions ?? 0,
    todayStudyMinutes: progressContext?.todayStudyMinutes ?? 0,
    dueReviewsCount: progressContext?.dueReviewsCount ?? 0,
    priorityTopics,
    todayTasks: (plannerToday?.programDay?.tasks ?? []).map((t) => ({
      title: t.title,
      subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
      isCompleted: t.status === "tamamlandi",
    })),
  };
}

/** DEEP_CONTEXT (Core `buildAiCoachContext`). */
export async function buildOwnerAiCoachContext(
  clients: OwnerContextClients,
  userId: string,
  today: string,
): Promise<AiCoachContext> {
  const [settingsDto, progressContext, examsContext, programToday] = await Promise.all([
    clients.settings.getSettings(userId),
    clients.progress.getAiContext(userId, today),
    clients.exams.getAiContext(userId, AI_COACH_CONTEXT_MAX_EXAMS),
    clients.planner.getToday(userId),
  ]);

  const todayStr = today;
  const targetExamDate = settingsDto?.examDate ?? null;
  const examCountdownDays = targetExamDate
    ? Math.ceil((Date.parse(`${targetExamDate}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`)) / 86_400_000)
    : null;

  const summary = progressContext?.studySummary ?? {
    totalQuestions: 0,
    correctCount: 0,
    wrongCount: 0,
    blankCount: 0,
    totalStudyMinutes: 0,
  };

  const totalQuestions = summary.totalQuestions;
  const correctCount = summary.correctCount;
  const wrongCount = summary.wrongCount;
  const blankCount = summary.blankCount;
  const totalStudyMinutes = summary.totalStudyMinutes;
  const successRatePercentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  // Legacy heuristic, carried verbatim (C18 / D-W10-13).
  const streakDays = Math.min(14, Math.max(0, Math.floor(totalStudyMinutes > 0 ? (totalQuestions > 50 ? 5 : 2) : 0)));

  const catalogMap = getCurriculumCatalogMap();

  const weakestTopics = (progressContext?.weakTopics ?? []).slice(0, AI_COACH_CONTEXT_MAX_WEAK_TOPICS).map((wt) => {
    const cat = catalogMap.get(wt.topicId);
    return {
      topicName: cat?.topicName ?? wt.topicId,
      subjectName: cat?.subjectName ?? "Ders",
      wrongCount: wt.wrongCount,
    };
  });

  return {
    snapshotDate: todayStr,
    examCountdownDays,
    targetExamDate,
    studyStreakDays: streakDays,
    recentStudySummary: {
      periodDays: AI_COACH_CONTEXT_DAYS,
      totalQuestions,
      correctCount,
      wrongCount,
      blankCount,
      totalStudyMinutes,
      successRatePercentage,
    },
    subjectPerformance: [],
    weakestTopics,
    recentExams: (examsContext?.recentExams ?? []).map((e) => ({
      examName: e.name,
      date: e.date,
      totalNet: Number(e.totalNet.toFixed(2)),
      durationMinutes: e.durationMin,
    })),
    spacedRepetitionBacklog: {
      totalDueCount: progressContext?.dueReviewsCount ?? 0,
      dueItemsPreview: [],
    },
    wrongAnswersBacklog: {
      unresolvedCount: progressContext?.waBacklogCount ?? 0,
      recentReasons: [],
    },
    todayProgram: {
      dayNumber: programToday?.programDay?.dayNumber ?? null,
      isRestDay: Boolean(programToday?.programDay?.isRestDay),
      tasks: (programToday?.programDay?.tasks ?? []).map((t) => ({
        title: t.title,
        subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
        isCompleted: t.status === "tamamlandi",
      })),
    },
  };
}

/** The `owner` {@link LearnerContextSource}. */
export function createOwnerLearnerContextSource(clients: OwnerContextClients): LearnerContextSource {
  return {
    async load(userId: string, today: string, profile: CoachContextProfile): Promise<LoadedLearnerContext> {
      if (profile === "fast") {
        return { profile: "fast", context: await buildOwnerFastAiCoachContext(clients, userId, today) };
      }
      return { profile: "deep", context: await buildOwnerAiCoachContext(clients, userId, today) };
    },
  };
}

/** A required owner endpoint is missing: `config.ts` refuses to start in this state, so this is a wiring error. */
export class OwnerContextConfigurationError extends Error {
  constructor(owner: string) {
    super(`The ${owner} owner endpoint is not configured for the owner context source.`);
    this.name = "OwnerContextConfigurationError";
  }
}

function requireEndpoint(
  config: AiOrchestrationConfig,
  owner: "progress" | "exams" | "planner" | "settings",
): { baseUrl: string; serviceSecret: string } {
  const endpoint = config[owner];
  if (!endpoint.baseUrl || !endpoint.serviceSecret) throw new OwnerContextConfigurationError(owner);
  return { baseUrl: endpoint.baseUrl, serviceSecret: endpoint.serviceSecret };
}

/** Builds the four owner clients from the validated orchestration configuration (one pair credential per owner). */
export function createOwnerContextClients(config: AiOrchestrationConfig): OwnerContextClients {
  const progress = requireEndpoint(config, "progress");
  const exams = requireEndpoint(config, "exams");
  const planner = requireEndpoint(config, "planner");
  const settings = requireEndpoint(config, "settings");
  return {
    progress: createProgressAiContextClient(
      createOwnerHttpClient({ baseUrl: progress.baseUrl, credential: progress.serviceSecret, timeoutMs: PROGRESS_AI_CONTEXT_TIMEOUT_MS }),
    ),
    exams: createExamsAiContextClient(
      createOwnerHttpClient({ baseUrl: exams.baseUrl, credential: exams.serviceSecret, timeoutMs: EXAMS_AI_CONTEXT_TIMEOUT_MS }),
    ),
    planner: createPlannerTodayClient(
      createOwnerHttpClient({ baseUrl: planner.baseUrl, credential: planner.serviceSecret, timeoutMs: PLANNER_TODAY_TIMEOUT_MS }),
    ),
    settings: createSettingsUserClient(
      createOwnerHttpClient({ baseUrl: settings.baseUrl, credential: settings.serviceSecret, timeoutMs: SETTINGS_USER_TIMEOUT_MS }),
    ),
  };
}
