"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { tasks } from "@/db/schema";
import type { ActionResult } from "./study-sessions";

/**
 * Bölüm 6.6 — Görev durum makinesi (S1 kapsamı): `bekliyor → tamamlandi`,
 * `→ iptal` (gerekçe notu zorunlu). `devredildi` yalnızca nightly cron'un
 * ürettiği bir geçiştir (S2) — kullanıcı eylemiyle burada YOKTUR.
 * `completed_at`, `trg_task_completed_at` (S1 migration) tarafından yazılır/
 * null'lanır; bu action onu elle set etmez.
 */
const setTaskStatusSchema = z.discriminatedUnion("status", [
  z.object({ taskId: z.string().uuid(), status: z.literal("tamamlandi") }),
  z.object({ taskId: z.string().uuid(), status: z.literal("bekliyor") }),
  z.object({
    taskId: z.string().uuid(),
    status: z.literal("iptal"),
    cancelNote: z.string().trim().min(1, "İptal gerekçesi zorunlu."),
  }),
]);

export type SetTaskStatusInput = z.infer<typeof setTaskStatusSchema>;

export async function setTaskStatus(input: SetTaskStatusInput): Promise<ActionResult<null>> {
  const parsed = setTaskStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  }
  const data = parsed.data;

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    await withRlsDb(user.id, async (tx) => {
      await tx
        .update(tasks)
        .set({
          status: data.status,
          cancelNote: data.status === "iptal" ? data.cancelNote : null,
        })
        .where(and(eq(tasks.id, data.taskId), eq(tasks.userId, user.id)));
    });

    revalidatePath("/gunluk");
    revalidatePath("/program");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Durum güncellenemedi." };
  }
}
