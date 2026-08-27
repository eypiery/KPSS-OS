"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import {
  createExamSchema,
  updateExamSchema,
  type CreateExamInput,
  type UpdateExamInput,
} from "@/application/exams.schema";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { CreateExamInput, UpdateExamInput };

/**
 * EXAMS-CUTOVER-A: Practice exams mutations routed through Standalone Exams API.
 * Uses verified JWT sub for actor identity and atomic PostgreSQL transaction.
 */
export async function createExam(input: CreateExamInput): Promise<ActionResult<{ id: string }>> {
  const parsed = createExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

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

    revalidatePath("/denemeler");
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kayıt başarısız.", "createExam") };
  }
}

export async function updateExam(input: UpdateExamInput): Promise<ActionResult<null>> {
  const parsed = updateExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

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
    });

    if (!success) {
      return { ok: false, error: "Deneme güncellenemedi." };
    }

    revalidatePath("/denemeler");
    revalidatePath(`/denemeler/${parsed.data.id}/analiz`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateExam") };
  }
}

export async function deleteExam(id: string): Promise<ActionResult<null>> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const success = await examsServiceClient.deleteExam(token, id);
    if (!success) {
      return { ok: false, error: "Deneme silinemedi." };
    }

    revalidatePath("/denemeler");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteExam") };
  }
}
