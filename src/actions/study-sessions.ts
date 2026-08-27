"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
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
 * PROGRESS-CUTOVER-A: Study sessions practice logs routed through Standalone Progress API.
 * Uses verified JWT sub for actor identity.
 */
export async function createStudySession(
  input: QuickLogInput,
): Promise<ActionResult<StudySessionSummary>> {
  const parsed = quickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const summary = await progressServiceClient.createStudySession(token, {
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

    if (!summary) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    revalidatePath("/gunluk");
    revalidatePath("/");
    return {
      ok: true,
      data: {
        id: summary.id,
        subjectId: summary.subjectId,
        subjectName: "",
        topicId: summary.topicId,
        topicName: "",
        taskId: summary.taskId,
        questionCount: summary.questionCount,
        correct: summary.correct,
        wrong: summary.wrong,
        blank: summary.blank,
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
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const ok = await progressServiceClient.updateStudySession(token, parsed.data.id, {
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

    if (!ok) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateStudySession") };
  }
}

export async function deleteStudySession(id: string): Promise<ActionResult<null>> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const ok = await progressServiceClient.deleteStudySession(token, id);
    if (!ok) return { ok: false, error: "Çalışma kaydı servisine ulaşılamadı." };

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteStudySession") };
  }
}
