"use server";

import { revalidatePath } from "next/cache";
import type { CausalWriteToken } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import {
  createWrongAnswerSchema,
  updateWrongAnswerSchema,
  type CreateWrongAnswerInput,
  type UpdateWrongAnswerInput,
} from "@/application/wrong-answers.schema";
import type { ActionResult } from "./study-sessions";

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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    // W4-R — the create inserts the wrong answer's review item (a dashboard review input once due): its causal position
    // joins the session's highwater (never blocks: the command already committed).
    let causal: CausalWriteToken | undefined;
    const result = await progressServiceClient.createWrongAnswer(
      token,
      {
        subjectId: parsed.data.subjectId,
        topicId: parsed.data.topicId,
        source: parsed.data.source ?? null,
        difficulty: parsed.data.difficulty,
        mistakeReason: parsed.data.mistakeReason,
        correctReasoning: parsed.data.correctReasoning,
        tags: parsed.data.tags,
      },
      (position) => {
        causal = position;
      },
    );

    if (!result) return { ok: false, error: "İlerleme servisine ulaşılamadı." };
    await recordCausalWrite(user.id, causal);

    revalidatePath("/yanlislar");
    return { ok: true, data: { id: result.id } };
  } catch (err) {
    return toActionResultError(err, "Kayıt başarısız.", "createWrongAnswer");
  }
}

export async function updateWrongAnswer(
  input: UpdateWrongAnswerInput,
): Promise<ActionResult<null>> {
  const parsed = updateWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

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
    return toActionResultError(err, "Güncelleme başarısız.", "updateWrongAnswer");
  }
}

export async function deleteWrongAnswer(id: string): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    // W4-R — the delete removes the wrong answer's review items (the dashboard's at-risk and review-count inputs):
    // its causal position joins the session's highwater (never blocks: the command already committed).
    let causal: CausalWriteToken | undefined;
    const ok = await progressServiceClient.deleteWrongAnswer(token, id, (position) => {
      causal = position;
    });
    if (!ok) return { ok: false, error: "İlerleme servisine ulaşılamadı." };
    await recordCausalWrite(user.id, causal);

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Silme başarısız.", "deleteWrongAnswer");
  }
}
