"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { reconcilePlannerTasks } from "@/lib/temporary-progress-planner-reconcile";
import { resnapshotDailyMetrics } from "@/lib/temporary-daily-metrics-compat";
import type { StudySessionMutationImpact } from "@kpss/contracts";
import { toSafeError } from "@/application/safe-error";
import {
  quickLogSchema,
  updateQuickLogSchema,
  type QuickLogInput,
  type StudySessionSummary,
  type UpdateQuickLogInput,
} from "@/application/study-sessions";

export type { QuickLogInput, StudySessionSummary, UpdateQuickLogInput };

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * PLANNER-CUTOVER-A: after a Progress study-session mutation, reconcile the
 * affected Planner tasks through the Planner service, then resnapshot the
 * (temporary, Core) daily_metrics for every affected date. The two compat seams
 * are fully separated — reconciliation never writes daily_metrics and vice versa.
 */
async function orchestrateStudySessionSideEffects(
  token: string,
  userId: string,
  impact: StudySessionMutationImpact | null | undefined,
): Promise<void> {
  if (!impact) return;
  const { affectedDates: reconciledDates } = await reconcilePlannerTasks(token, impact.affectedTaskIds);
  const dates = [...new Set([...impact.affectedDates, ...reconciledDates].filter(Boolean))];
  await resnapshotDailyMetrics(userId, token, dates);
}
export async function createStudySession(
  input: QuickLogInput,
): Promise<ActionResult<StudySessionSummary>> {
  const parsed = quickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı." };

    const result = await progressServiceClient.createStudySession(token, {
      subjectId: parsed.data.subjectId,
      topicId: parsed.data.topicId,
      taskId: parsed.data.taskId ?? null,
      questionCount: parsed.data.questionCount,
      correct: parsed.data.correct,
      wrong: parsed.data.wrong,
      blank: parsed.data.blank,
      durationMin: parsed.data.durationMin ?? null,
      source: parsed.data.source ?? null,
    });

    if (!result) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    // Temporary cross-domain side-effect orchestration (Planner task completion & daily_metrics)
    await orchestrateStudySessionSideEffects(token, user.id, result.impact);

    revalidatePath("/gunluk");
    revalidatePath("/");
    return {
      ok: true,
      data: {
        id: result.summary.id,
        subjectId: result.summary.subjectId,
        subjectName: "",
        topicId: result.summary.topicId,
        topicName: "",
        taskId: result.summary.taskId,
        questionCount: result.summary.questionCount,
        correct: result.summary.correct,
        wrong: result.summary.wrong,
        blank: result.summary.blank,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kayıt başarısız.", "createStudySession") };
  }
}

export async function updateStudySession(
  input: UpdateQuickLogInput,
): Promise<ActionResult<null>> {
  const parsed = updateQuickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı." };

    const result = await progressServiceClient.updateStudySession(token, parsed.data.id, {
      subjectId: parsed.data.subjectId,
      topicId: parsed.data.topicId,
      taskId: parsed.data.taskId ?? null,
      questionCount: parsed.data.questionCount,
      correct: parsed.data.correct,
      wrong: parsed.data.wrong,
      blank: parsed.data.blank,
      durationMin: parsed.data.durationMin ?? null,
      source: parsed.data.source ?? null,
    });

    if (!result || !result.success) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    // Temporary cross-domain side-effect orchestration (Planner task completion & daily_metrics)
    await orchestrateStudySessionSideEffects(token, user.id, result.impact);

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateStudySession") };
  }
}

export async function deleteStudySession(id: string): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı." };

    const result = await progressServiceClient.deleteStudySession(token, id);
    if (!result || !result.success) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    // Temporary cross-domain side-effect orchestration (Planner task completion & daily_metrics)
    await orchestrateStudySessionSideEffects(token, user.id, result.impact);

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteStudySession") };
  }
}
