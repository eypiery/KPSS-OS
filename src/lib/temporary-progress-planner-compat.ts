/**
 * @fileoverview TEMPORARY_PROGRESS_PLANNER_COMPAT
 * Transitional compatibility seam between Standalone Progress Service and Core Planner / Daily Metrics.
 *
 * PROGRESS-PLANNER-CONSISTENCY-FIX-A:
 * Restores task completion reconciliation and daily_metrics resnapshotting after study session mutations.
 *
 * NOTE: This is explicit transitional orchestration debt. Once Planner and Analytics services
 * are extracted, this compatibility seam will be replaced by event-driven or direct service seams.
 */

import { and, eq } from "drizzle-orm";
import { withRlsDb } from "@/db/rls-client";
import { tasks } from "@/db/schema";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { resnapshotDay, type DaySessionTotals } from "@/application/daily-metrics";
import type { PerSubjectMetric } from "@/domain/report";
import type { StudySessionMutationImpact } from "@kpss/contracts";

export async function orchestrateStudySessionSideEffects(
  authToken: string,
  userId: string,
  impact: StudySessionMutationImpact | null | undefined,
): Promise<void> {
  if (!impact) return;

  const affectedTaskIds = Array.from(new Set(impact.affectedTaskIds.filter(Boolean)));
  const affectedDates = Array.from(new Set(impact.affectedDates.filter(Boolean)));

  if (affectedTaskIds.length === 0 && affectedDates.length === 0) {
    return;
  }

  await withRlsDb(userId, async (tx) => {
    // 1. Reconcile affected Planner tasks
    for (const taskId of affectedTaskIds) {
      const [task] = await tx
        .select({
          id: tasks.id,
          type: tasks.type,
          status: tasks.status,
          targetQuestions: tasks.targetQuestions,
        })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));

      if (!task || task.type !== "soru_cozumu" || task.targetQuestions === null) {
        continue;
      }

      // Query authoritative sum of questions from Progress API
      const taskTotal = await progressServiceClient.getTaskQuestionCount(authToken, taskId);

      const shouldBeCompleted = taskTotal >= task.targetQuestions;
      if (shouldBeCompleted && task.status !== "tamamlandi") {
        await tx
          .update(tasks)
          .set({ status: "tamamlandi" })
          .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
      } else if (!shouldBeCompleted && task.status === "tamamlandi") {
        await tx
          .update(tasks)
          .set({ status: "bekliyor" })
          .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
      }
    }

    // 2. Resnapshot daily_metrics for affected dates
    for (const date of affectedDates) {
      const sessions = await progressServiceClient.listStudySessions(authToken, { date });

      const total_questions = sessions.reduce((acc, s) => acc + s.questionCount, 0);
      const total_correct = sessions.reduce((acc, s) => acc + s.correct, 0);
      const total_wrong = sessions.reduce((acc, s) => acc + s.wrong, 0);
      const total_blank = sessions.reduce((acc, s) => acc + s.blank, 0);
      const study_minutes = sessions.reduce((acc, s) => acc + (s.durationMin ?? 0), 0);

      const per_subject: Record<string, PerSubjectMetric> = {};
      for (const s of sessions) {
        const cur = per_subject[s.subjectId] ?? {
          questionCount: 0,
          correct: 0,
          wrong: 0,
          blank: 0,
        };
        cur.questionCount += s.questionCount;
        cur.correct += s.correct;
        cur.wrong += s.wrong;
        cur.blank += s.blank;
        per_subject[s.subjectId] = cur;
      }

      const sessionTotals: DaySessionTotals = {
        total_questions,
        total_correct,
        total_wrong,
        total_blank,
        study_minutes,
        per_subject,
      };

      await resnapshotDay(tx, userId, date, undefined, sessionTotals);
    }
  });
}
