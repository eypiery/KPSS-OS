"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { createExamCore, deleteExamCore, updateExamCore } from "@/application/exams";
import {
  createExamSchema,
  updateExamSchema,
  type CreateExamInput,
  type UpdateExamInput,
} from "@/application/exams.schema";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { CreateExamInput, UpdateExamInput };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/exams`'a taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
export async function createExam(input: CreateExamInput): Promise<ActionResult<{ id: string }>> {
  const parsed = createExamSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => createExamCore(tx, userId, parsed.data));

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
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateExamCore(tx, userId, parsed.data));

    revalidatePath("/denemeler");
    revalidatePath(`/denemeler/${parsed.data.id}/analiz`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateExam") };
  }
}

export async function deleteExam(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteExamCore(tx, userId, id));

    revalidatePath("/denemeler");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteExam") };
  }
}
