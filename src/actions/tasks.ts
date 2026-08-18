"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { setTaskStatusCore, setTaskStatusSchema, type SetTaskStatusInput } from "@/application/tasks";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { SetTaskStatusInput };

/**
 * P1-A: iş mantığı `@/application/tasks`'e taşındı (yeni çıkarılan
 * `setTaskStatusCore` — davranış birebir korunmuştur, bkz. application/tasks.ts
 * dosya başı notu). Bu dosya artık yalnızca adapter'dır.
 */
export async function setTaskStatus(input: SetTaskStatusInput): Promise<ActionResult<null>> {
  const parsed = setTaskStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  }

  try {
    const user = await getAuthenticatedUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    await withRlsDb(user.id, (tx) => setTaskStatusCore(tx, user.id, parsed.data));

    revalidatePath("/gunluk");
    revalidatePath("/program");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Durum güncellenemedi.", "setTaskStatus") };
  }
}
