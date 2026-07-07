"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { insights } from "@/db/schema";
import type { ActionResult } from "./study-sessions";

const insightIdSchema = z.object({ id: z.string().uuid() });

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/** Bölüm 22 yaşam döngüsü: `aktif → okundu`. Yalnızca kullanıcının kendi içgörüsünde çalışır (RLS ikinci hat). */
export async function markInsightReadCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [existing] = await tx
    .select({ id: insights.id })
    .from(insights)
    .where(and(eq(insights.id, id), eq(insights.userId, userId)));
  if (!existing) throw new Error("İçgörü bulunamadı.");

  await tx
    .update(insights)
    .set({ status: "okundu" })
    .where(and(eq(insights.id, id), eq(insights.userId, userId)));
}

export async function markInsightRead(
  input: z.infer<typeof insightIdSchema>,
): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => markInsightReadCore(tx, userId, parsed.data.id));

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}

/** Bölüm 22 yaşam döngüsü: herhangi bir durumdan `arsiv`e. */
export async function archiveInsightCore(tx: RlsTx, userId: string, id: string): Promise<void> {
  const [existing] = await tx
    .select({ id: insights.id })
    .from(insights)
    .where(and(eq(insights.id, id), eq(insights.userId, userId)));
  if (!existing) throw new Error("İçgörü bulunamadı.");

  await tx
    .update(insights)
    .set({ status: "arsiv" })
    .where(and(eq(insights.id, id), eq(insights.userId, userId)));
}

export async function archiveInsight(
  input: z.infer<typeof insightIdSchema>,
): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => archiveInsightCore(tx, userId, parsed.data.id));

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}
