"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import {
  createWrongAnswerSchema,
  updateWrongAnswerSchema,
  type CreateWrongAnswerInput,
  type UpdateWrongAnswerInput,
} from "@/application/wrong-answers.schema";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { CreateWrongAnswerInput, UpdateWrongAnswerInput };

/**
 * PROGRESS-CUTOVER-A: Wrong answers traffic routed through Standalone Progress API.
 * Uses verified JWT sub for actor identity.
 */
export async function createWrongAnswer(
  input: CreateWrongAnswerInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const result = await progressServiceClient.createWrongAnswer(token, {
      subjectId: parsed.data.subjectId,
      topicId: parsed.data.topicId,
      source: parsed.data.source ?? null,
      difficulty: parsed.data.difficulty,
      mistakeReason: parsed.data.mistakeReason,
      correctReasoning: parsed.data.correctReasoning,
      tags: parsed.data.tags,
    });

    if (!result) return { ok: false, error: "İlerleme servisine ulaşılamadı." };

    revalidatePath("/yanlislar");
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kayıt başarısız.", "createWrongAnswer") };
  }
}

export async function updateWrongAnswer(
  input: UpdateWrongAnswerInput,
): Promise<ActionResult<null>> {
  const parsed = updateWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const ok = await progressServiceClient.updateWrongAnswer(token, parsed.data.id, {
      subjectId: parsed.data.subjectId,
      topicId: parsed.data.topicId,
      source: parsed.data.source ?? null,
      difficulty: parsed.data.difficulty,
      mistakeReason: parsed.data.mistakeReason,
      correctReasoning: parsed.data.correctReasoning,
      tags: parsed.data.tags,
    });

    if (!ok) return { ok: false, error: "İlerleme servisine ulaşılamadı." };

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateWrongAnswer") };
  }
}

export async function deleteWrongAnswer(id: string): Promise<ActionResult<null>> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const ok = await progressServiceClient.deleteWrongAnswer(token, id);
    if (!ok) return { ok: false, error: "İlerleme servisine ulaşılamadı." };

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteWrongAnswer") };
  }
}
