import { and, eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { wrongAnswers } from "@/db/schema";

/**
 * Bölüm 12 madde 4 / RT2-14 — foto pipeline (Should) DB tarafı. Storage
 * yükleme/silme/signed-URL çağrıları (Supabase Storage, cookie-bağlamlı
 * client gerektirir) `actions/wrong-answer-photo.ts`te (adapter) kalır —
 * yalnızca `photo_path` kolonunun DB use-case'i burada yaşar.
 *
 * P1-A: `actions/wrong-answer-photo.ts`'teki `"use server"` adaptöründen
 * taşındı — davranış değişmedi.
 *
 * Red Team Wave 1 — C-03: sahiplik kontrolü `setWrongAnswerPhotoPathCore`nun
 * bir yan etkisi olmaktan çıkarılıp ayrı, tekrar kullanılabilir bir
 * fonksiyona (`assertWrongAnswerOwnership`) taşındı — çağıran (action
 * wrapper), Storage'a HİÇBİR bayt yazmadan ÖNCE bunu çağırabilsin diye
 * (eskiden sahiplik yalnızca upload SONRASI, DB yazımı sırasında
 * doğrulanıyordu — geçersiz/başkasına-ait/var-olmayan id'ler orphan Storage
 * nesnesi üretiyordu).
 */
export async function assertWrongAnswerOwnership(
  tx: RlsTx,
  userId: string,
  wrongAnswerId: string,
): Promise<void> {
  const [existing] = await tx
    .select({ id: wrongAnswers.id })
    .from(wrongAnswers)
    .where(and(eq(wrongAnswers.id, wrongAnswerId), eq(wrongAnswers.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");
}

/** P4-PERF-A: ayrı SELECT+UPDATE yerine tek `UPDATE...RETURNING` — WHERE aynı, sahiplik denetimi zayıflamaz. */
export async function setWrongAnswerPhotoPathCore(
  tx: RlsTx,
  userId: string,
  wrongAnswerId: string,
  photoPath: string | null,
): Promise<void> {
  const [updated] = await tx
    .update(wrongAnswers)
    .set({ photoPath })
    .where(and(eq(wrongAnswers.id, wrongAnswerId), eq(wrongAnswers.userId, userId)))
    .returning({ id: wrongAnswers.id });
  if (!updated) throw new Error("Kayıt bulunamadı.");
}
