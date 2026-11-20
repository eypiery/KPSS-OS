/**
 * @fileoverview W10-A2 — the `projection` learner-context source (AI_CONTEXT_SOURCE=projection; the default stays `owner`
 * until W10-EXT-CUTOVER). WAVE10 D-W10-2 / D-W10-3 / D-W10-15, §4 W10-A2 item 3.
 *
 * Reads, per profile (the request recorder of `context-source-projection.test.ts` pins it):
 *   deep: read-api AI learner context + progress `ai-context` + settings user
 *   fast: read-api AI learner context + progress `ai-context`
 * It NEVER calls exams-api or planner-api: their fields come from the read model only.
 *
 * Field sources (D-W10-3: the Learning fields and the exam date stay on their owner Queries, W10-OWN-1):
 *   read model (when usable)  todayActivity, studySummary, dueReviewsCount, todayProgram, recentExams
 *   progress `ai-context`     weakTopics, priorityTopics, waBacklogCount — always
 *   settings user             the target exam date (deep only) — always
 *
 * The read model is USABLE only when read-api answered a contract-valid `ready` response for the same Europe/Istanbul
 * `today` this source was asked for. Otherwise (no answer, `warming`, another day) each field falls back on its own:
 *   todayActivity / studySummary / dueReviewsCount  → the progress `ai-context` owner Query (as in `owner` mode);
 *   todayProgram / recentExams                      → Core's degrade value for an unavailable owner (no program, no
 *                                                      exams) — the planner and exams owners are never called here.
 * A ready answer that left `todayActivity` or `studySummary` out of v1 (WAVE10 §3.7 risk 4) falls back the same way.
 *
 * Everything else is the `owner` builder's mapping, verbatim (D-W10-13, D-W10-19): the streak heuristic, the empty
 * `subjectPerformance` / `dueItemsPreview` / `recentReasons`, `periodDays` = the legacy label 14 over all-time sums, topic
 * and subject names from `@kpss/curriculum`. The one recorded prompt delta is the exam line (D-W10-15): the read model has
 * no exam name or duration, so an exam renders its type as the name, its date and its net, with no duration.
 */

import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import type { ProgressAiContextDto } from "@kpss/contracts";
import type {
  AiLearnerContextReadModel,
  ProjectionContextClients,
} from "../sources/read-api-ai-context-client.js";
import {
  AI_COACH_CONTEXT_DAYS,
  AI_COACH_CONTEXT_MAX_EXAMS,
  AI_COACH_CONTEXT_MAX_WEAK_TOPICS,
  AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS,
} from "./coach-config.js";
import type { CoachContextProfile, LearnerContextSource, LoadedLearnerContext } from "./ports.js";
import type { AiCoachContext, FastAiCoachContext } from "./types.js";

type ReadyReadModel = AiLearnerContextReadModel & { readonly status: "ready" };

type ProgramTask = { title: string; subjectName?: string; isCompleted: boolean };

const EMPTY_PROGRAM: AiCoachContext["todayProgram"] = Object.freeze({ dayNumber: null, isRestDay: false, tasks: [] }) as AiCoachContext["todayProgram"];

/** The read model, when it may be used for `today`; `null` means every read-model field falls back. */
export function usableReadModel(readModel: AiLearnerContextReadModel | null, today: string): ReadyReadModel | null {
  if (readModel === null || readModel.status !== "ready" || readModel.today !== today) return null;
  return readModel as ReadyReadModel;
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

function programTasks(readModel: ReadyReadModel | null): ProgramTask[] {
  return (readModel?.todayProgram?.tasks ?? []).map((t) => ({
    title: t.title,
    subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
    isCompleted: t.status === "tamamlandi",
  }));
}

function todayActivity(readModel: ReadyReadModel | null, progress: ProgressAiContextDto | null): { questions: number; minutes: number } {
  if (readModel?.todayActivity) {
    return { questions: readModel.todayActivity.questions, minutes: readModel.todayActivity.studyMinutes };
  }
  return { questions: progress?.todayQuestions ?? 0, minutes: progress?.todayStudyMinutes ?? 0 };
}

function dueReviews(readModel: ReadyReadModel | null, progress: ProgressAiContextDto | null): number {
  if (readModel !== null && typeof readModel.dueReviewsCount === "number") return readModel.dueReviewsCount;
  return progress?.dueReviewsCount ?? 0;
}

/** FAST_CONTEXT / VISION_CONTEXT in projection mode. */
export async function buildProjectionFastAiCoachContext(
  clients: Pick<ProjectionContextClients, "readApi" | "progress">,
  userId: string,
  today: string,
): Promise<FastAiCoachContext> {
  const [readModelAnswer, progressContext] = await Promise.all([
    clients.readApi.getAiLearnerContext(userId),
    clients.progress.getAiContext(userId, today),
  ]);
  const readModel = usableReadModel(readModelAnswer, today);
  const catalogMap = getCurriculumCatalogMap();
  const activity = todayActivity(readModel, progressContext);

  const priorityTopics = (progressContext?.priorityTopics ?? []).slice(0, AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS).map((pt) => {
    const cat = catalogMap.get(pt.topicId);
    return { topicName: cat?.topicName ?? pt.topicId, subjectName: cat?.subjectName ?? "Ders" };
  });

  return {
    snapshotDate: today,
    todayQuestions: activity.questions,
    todayStudyMinutes: activity.minutes,
    dueReviewsCount: dueReviews(readModel, progressContext),
    priorityTopics,
    todayTasks: programTasks(readModel),
  };
}

/** DEEP_CONTEXT in projection mode. */
export async function buildProjectionAiCoachContext(
  clients: ProjectionContextClients,
  userId: string,
  today: string,
): Promise<AiCoachContext> {
  const [settingsDto, readModelAnswer, progressContext] = await Promise.all([
    clients.settings.getSettings(userId),
    clients.readApi.getAiLearnerContext(userId),
    clients.progress.getAiContext(userId, today),
  ]);
  const readModel = usableReadModel(readModelAnswer, today);

  const targetExamDate = settingsDto?.examDate ?? null;
  const examCountdownDays = targetExamDate
    ? Math.ceil((Date.parse(`${targetExamDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
    : null;

  const summary = readModel?.studySummary
    ? {
        totalQuestions: readModel.studySummary.totalQuestions,
        correctCount: readModel.studySummary.correct,
        wrongCount: readModel.studySummary.wrong,
        blankCount: readModel.studySummary.blank,
        totalStudyMinutes: readModel.studySummary.studyMinutes,
      }
    : (progressContext?.studySummary ?? {
        totalQuestions: 0,
        correctCount: 0,
        wrongCount: 0,
        blankCount: 0,
        totalStudyMinutes: 0,
      });

  const { totalQuestions, correctCount, wrongCount, blankCount, totalStudyMinutes } = summary;
  const successRatePercentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  // Legacy heuristic, carried verbatim (C18 / D-W10-13).
  const streakDays = Math.min(14, Math.max(0, Math.floor(totalStudyMinutes > 0 ? (totalQuestions > 50 ? 5 : 2) : 0)));

  const catalogMap = getCurriculumCatalogMap();
  const weakestTopics = (progressContext?.weakTopics ?? []).slice(0, AI_COACH_CONTEXT_MAX_WEAK_TOPICS).map((wt) => {
    const cat = catalogMap.get(wt.topicId);
    return { topicName: cat?.topicName ?? wt.topicId, subjectName: cat?.subjectName ?? "Ders", wrongCount: wt.wrongCount };
  });

  // D-W10-15: the read model carries type, date and net only.
  const recentExams = (readModel?.recentExams ?? []).slice(0, AI_COACH_CONTEXT_MAX_EXAMS).map((e) => ({
    examName: e.examType,
    date: e.examDate,
    totalNet: Number(e.totalNet.toFixed(2)),
    durationMinutes: null,
  }));

  const program = readModel?.todayProgram;

  return {
    snapshotDate: today,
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
    recentExams,
    spacedRepetitionBacklog: {
      totalDueCount: dueReviews(readModel, progressContext),
      dueItemsPreview: [],
    },
    wrongAnswersBacklog: {
      unresolvedCount: progressContext?.waBacklogCount ?? 0,
      recentReasons: [],
    },
    todayProgram: program
      ? { dayNumber: program.dayNumber ?? null, isRestDay: Boolean(program.isRestDay), tasks: programTasks(readModel) }
      : { ...EMPTY_PROGRAM, tasks: [] },
  };
}

/** The `projection` {@link LearnerContextSource}. */
export function createProjectionLearnerContextSource(clients: ProjectionContextClients): LearnerContextSource {
  return {
    async load(userId: string, today: string, profile: CoachContextProfile): Promise<LoadedLearnerContext> {
      if (profile === "fast") {
        return { profile: "fast", context: await buildProjectionFastAiCoachContext(clients, userId, today) };
      }
      return { profile: "deep", context: await buildProjectionAiCoachContext(clients, userId, today) };
    },
  };
}
