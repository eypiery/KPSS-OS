"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { importDataJsonCore, importSchema, type LegacyExportedData } from "@/application/data-import";
import type { ActionResult } from "./study-sessions";

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 6.13/21.2 (RT2-01) — JSON içe aktarım.
 *
 * P1-A: iş mantığı `@/application/data-import`'a taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
export async function importDataJson(input: unknown): Promise<ActionResult<null>> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz JSON yapısı." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => importDataJsonCore(tx, userId, parsed.data as unknown as LegacyExportedData));

    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "İçe aktarım başarısız." };
  }
}
