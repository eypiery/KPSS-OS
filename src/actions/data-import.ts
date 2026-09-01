"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { importDataJsonCore, importSchema, type LegacyExportedData } from "@/application/data-import";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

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
    // C-04/C-08 — sınır aşımı mesajları (`boundedRows`, ör. "İçe aktarım çok
    // büyük: görevler en fazla 20000 satır içerebilir.") kullanıcı için
    // GERÇEKTEN yararlı ve tamamen uygulama tarafından yazılmıştır; jenerik
    // "Geçersiz JSON yapısı." bunu gizliyordu. `too_big` dışındaki şema
    // hataları (beklenmeyen/bozuk yapı) jenerik kalır — Zod'un yol/tip
    // ayrıntıları girdi şeklini açığa çıkarabilir.
    const tooBig = parsed.error.issues.find((issue) => issue.code === "too_big");
    return { ok: false, error: tooBig?.message ?? "Geçersiz JSON yapısı.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "account_mutation");

    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };
    await withRlsDb(userId, (tx) =>
      importDataJsonCore(tx, userId, parsed.data as unknown as LegacyExportedData, token),
    );

    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İçe aktarım başarısız.", "importDataJson");
  }
}
