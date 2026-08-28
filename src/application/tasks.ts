import { and, eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { tasks } from "@/db/schema/legacy";
import { setTaskStatusSchema, type SetTaskStatusInput } from "./task-schemas";

/**
 * @deprecated LEGACY (PLANNER-CUTOVER-A) — the normal runtime path routes task
 * status transitions through the Standalone Planner API (see `actions/tasks.ts`).
 * This Core-DB implementation is retained only as rollback / data-migration debt
 * and for the gated `tasks.integration.test.ts` coverage. It is NOT reachable
 * from any normal runtime entry point.
 */
export { setTaskStatusSchema };
export type { SetTaskStatusInput };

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
