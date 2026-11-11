"use server";

import { revalidatePath } from "next/cache";
import { causalWriteOf, type CausalWriteToken } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import {
  createExamSchema,
  updateExamSchema,
  type CreateExamInput,
  type UpdateExamInput,
} from "@/application/exams.schema";
import type { ActionResult } from "./study-sessions";

export type { CreateExamInput, UpdateExamInput };

/**
 * EXAMS-CUTOVER-A: Practice exams mutations routed through Standalone Exams API.
 * Uses verified JWT sub for actor identity and atomic PostgreSQL transaction.
 */
export async function createExam(input: CreateExamInput): Promise<ActionResult<{ id: string }>> {
  const parsed = createExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "exam_write");

    const result = await examsServiceClient.createExam(token, {
      date: parsed.data.date,
      name: parsed.data.name,
      publisher: parsed.data.publisher ?? null,
      type: parsed.data.type,
      durationMin: parsed.data.durationMin ?? null,
      totalQuestions: parsed.data.totalQuestions,
      note: parsed.data.note ?? null,
      subjectResults: parsed.data.subjectResults,
      topicResults: parsed.data.topicResults ?? [],
    });

    if (!result) {
      return { ok: false, error: "Deneme servisine ulaşılamadı veya kayıt başarısız." };
    }
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(user.id, causalWriteOf(result));

    // PLANNER-CUTOVER-A: add today's "deneme_analizi" task through the Planner
    // service (Bölüm 6.9). Best-effort — a program day may not exist yet.
    const appended = await plannerServiceClient
      .appendTask(token, { type: "deneme_analizi", title: `${parsed.data.name} — Analiz` })
      .catch(() => undefined);
    // W4-R — the append changes TODAY's tasks (planner.days): its position joins the highwater too, so the dashboard
    // never serves today's tasks from a projection that has not applied the task this action just caused.
    await recordCausalWrite(user.id, causalWriteOf(appended));

    revalidatePath("/denemeler");
    revalidatePath("/program");
    // The causal position stays on the server: the client receives exactly the new id.
    return { ok: true, data: { id: result.id } };
  } catch (err) {
    return toActionResultError(err, "Kayıt başarısız.", "createExam");
  }
}

export async function updateExam(input: UpdateExamInput): Promise<ActionResult<null>> {
  const parsed = updateExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "exam_write");

    let causal: CausalWriteToken | undefined;
    const success = await examsServiceClient.updateExam(token, parsed.data.id, {
      date: parsed.data.date,
      name: parsed.data.name,
      publisher: parsed.data.publisher ?? null,
      type: parsed.data.type,
      durationMin: parsed.data.durationMin ?? null,
      totalQuestions: parsed.data.totalQuestions,
      note: parsed.data.note ?? null,
      subjectResults: parsed.data.subjectResults,
      topicResults: parsed.data.topicResults ?? [],
    }, (position) => {
      causal = position;
    });

    if (!success) {
      return { ok: false, error: "Deneme güncellenemedi." };
    }
    await recordCausalWrite(user.id, causal);

    revalidatePath("/denemeler");
    revalidatePath(`/denemeler/${parsed.data.id}/analiz`);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Güncelleme başarısız.", "updateExam");
  }
}

export async function deleteExam(id: string): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "exam_write");

    let causal: CausalWriteToken | undefined;
    const success = await examsServiceClient.deleteExam(token, id, (position) => {
      causal = position;
    });
    if (!success) {
      return { ok: false, error: "Deneme silinemedi." };
    }
    await recordCausalWrite(user.id, causal);

    revalidatePath("/denemeler");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Silme başarısız.", "deleteExam");
  }
}
