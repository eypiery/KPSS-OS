"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import {
  createWrongAnswerCore,
  deleteWrongAnswerCore,
  updateWrongAnswerCore,
} from "@/application/wrong-answers";
import {
  createWrongAnswerSchema,
  updateWrongAnswerSchema,
  type CreateWrongAnswerInput,
  type UpdateWrongAnswerInput,
} from "@/application/wrong-answers.schema";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { CreateWrongAnswerInput, UpdateWrongAnswerInput };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/wrong-answers`'a taşındı — bu dosya
 * artık yalnızca adapter'dır.
 */
export async function createWrongAnswer(
  input: CreateWrongAnswerInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWrongAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => createWrongAnswerCore(tx, userId, parsed.data));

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
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateWrongAnswerCore(tx, userId, parsed.data));

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateWrongAnswer") };
  }
}

export async function deleteWrongAnswer(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteWrongAnswerCore(tx, userId, id));

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteWrongAnswer") };
  }
}
