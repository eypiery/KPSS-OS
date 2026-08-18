import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { RlsTx } from "@/db/rls-client";
import { tasks } from "@/db/schema";
import { MAX_NOTE_LENGTH } from "./input-limits";

/**
 * Bölüm 6.6 — Görev durum makinesi (S1 kapsamı): `bekliyor → tamamlandi`,
 * `→ iptal` (gerekçe notu zorunlu). `devredildi` yalnızca nightly cron'un
 * ürettiği bir geçiştir (S2) — kullanıcı eylemiyle burada YOKTUR.
 * `completed_at`, `trg_task_completed_at` (S1 migration) tarafından yazılır/
 * null'lanır; bu use-case onu elle set etmez.
 */
export const setTaskStatusSchema = z.discriminatedUnion("status", [
  z.object({ taskId: z.string().uuid("Geçersiz görev kimliği."), status: z.literal("tamamlandi") }),
  z.object({ taskId: z.string().uuid("Geçersiz görev kimliği."), status: z.literal("bekliyor") }),
  z.object({
    taskId: z.string().uuid("Geçersiz görev kimliği."),
    status: z.literal("iptal"),
    cancelNote: z.string().trim().min(1, "İptal gerekçesi zorunlu.").max(MAX_NOTE_LENGTH, `İptal gerekçesi en fazla ${MAX_NOTE_LENGTH} karakter olabilir.`),
  }),
]);

export type SetTaskStatusInput = z.infer<typeof setTaskStatusSchema>;

/**
 * P1-A: Bu fonksiyon önceden `actions/tasks.ts`teki `setTaskStatus`
 * "use server" fonksiyonunun İÇİNDE, ayrı bir `*Core` fonksiyonu OLMADAN
 * satır içi yazılıydı — repodaki diğer tüm action dosyalarında zaten var
 * olan `*Core(tx, userId, data)` deseniyle tutarlı olması için burada
 * YENİ bir fonksiyon olarak çıkarıldı. DB sorgusu ve mantığı birebir
 * korunmuştur (davranış değişmedi); tek fark bu mantığın artık adı olan,
 * doğrudan test edilebilir bir fonksiyon olmasıdır.
 */
export async function setTaskStatusCore(
  tx: RlsTx,
  userId: string,
  data: SetTaskStatusInput,
): Promise<void> {
  await tx
    .update(tasks)
    .set({
      status: data.status,
      cancelNote: data.status === "iptal" ? data.cancelNote : null,
    })
    .where(and(eq(tasks.id, data.taskId), eq(tasks.userId, userId)));
}
