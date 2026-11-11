"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { reconcilePlannerTasks } from "@/lib/temporary-progress-planner-reconcile";
import { causalWriteOf, type StudySessionMutationImpact } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import {
  quickLogSchema,
  updateQuickLogSchema,
  type QuickLogInput,
  type StudySessionSummary,
  type UpdateQuickLogInput,
} from "@/application/study-sessions";

export type { QuickLogInput, StudySessionSummary, UpdateQuickLogInput };

/**
 * PUBLIC-WRITE-RATE-LIMIT-A — `code` opsiyoneldir ve geriye dönük uyumludur:
 * mevcut tüketiciler yalnızca `ok`/`error` okur. `RATE_LIMITED` istemcinin
 * 429 benzeri bir durumu ayırt etmesini sağlar (bkz. `toActionResultError`).
 */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: "RATE_LIMITED" | "AUTH_ERROR" | "VALIDATION_ERROR" };

/**
 * DAILY-METRICS-NONCRON-CUTOVER-A: after a Progress study-session mutation,
 * reconcile the affected Planner tasks through the Planner service. Core
 * `daily_metrics` is no longer resnapshotted from this (non-cron) path — any
 * consumer needing a same-day derived snapshot reads it live via
 * `getTodayComputedMetrics` (`lib/derived-daily-metrics.ts`); the nightly cron
 * (`application/cron.ts`, out of this workstream's scope) still resnapshots
 * `daily_metrics` for its own compatibility purposes.
 */
async function orchestrateStudySessionSideEffects(
  token: string,
  impact: StudySessionMutationImpact | null | undefined,
): Promise<void> {
  if (!impact) return;
  await reconcilePlannerTasks(token, impact.affectedTaskIds);
}
export async function createStudySession(
  input: QuickLogInput,
): Promise<ActionResult<StudySessionSummary>> {
  const parsed = quickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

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
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(user.id, causalWriteOf(result));

    // Planner task-completion reconciliation only (Core daily_metrics no longer resnapshotted here (DAILY-METRICS-NONCRON-CUTOVER-A))
    await orchestrateStudySessionSideEffects(token, result.impact);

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
    return toActionResultError(err, "Kayıt başarısız.", "createStudySession");
  }
}

export async function updateStudySession(
  input: UpdateQuickLogInput,
): Promise<ActionResult<null>> {
  const parsed = updateQuickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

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
    await recordCausalWrite(user.id, causalWriteOf(result));

    // Planner task-completion reconciliation only (Core daily_metrics no longer resnapshotted here (DAILY-METRICS-NONCRON-CUTOVER-A))
    await orchestrateStudySessionSideEffects(token, result.impact);

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Güncelleme başarısız.", "updateStudySession");
  }
}

export async function deleteStudySession(id: string): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    const result = await progressServiceClient.deleteStudySession(token, id);
    if (!result || !result.success) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };
    await recordCausalWrite(user.id, causalWriteOf(result));

    // Planner task-completion reconciliation only (Core daily_metrics no longer resnapshotted here (DAILY-METRICS-NONCRON-CUTOVER-A))
    await orchestrateStudySessionSideEffects(token, result.impact);

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Silme başarısız.", "deleteStudySession");
  }
}
