import { and, eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { insights } from "@/db/schema";

/**
 * P1-A: `actions/insights.ts`'teki `"use server"` adaptöründen taşındı —
 * davranış değişmedi.
 */

/** Bölüm 22 yaşam döngüsü: `aktif → okundu`. Yalnızca kullanıcının kendi içgörüsünde çalışır (RLS ikinci hat). */
export async function markInsightReadCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [updated] = await tx
    .update(insights)
    .set({ status: "okundu" })
    .where(and(eq(insights.id, id), eq(insights.userId, userId)))
    .returning({ id: insights.id });
  if (!updated) throw new Error("İçgörü bulunamadı.");
}

/** Bölüm 22 yaşam döngüsü: herhangi bir durumdan `arsiv`e. */
export async function archiveInsightCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [updated] = await tx
    .update(insights)
    .set({ status: "arsiv" })
    .where(and(eq(insights.id, id), eq(insights.userId, userId)))
    .returning({ id: insights.id });
  if (!updated) throw new Error("İçgörü bulunamadı.");
}
