"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  createStudySessionCore,
  deleteStudySessionCore,
  quickLogSchema,
  updateQuickLogSchema,
  updateStudySessionCore,
  type QuickLogInput,
  type StudySessionSummary,
  type UpdateQuickLogInput,
} from "@/application/study-sessions";

export type { QuickLogInput, StudySessionSummary, UpdateQuickLogInput };

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 20 — Quick Log kaydı: Zod parse → transaction:
 *   a) study_sessions INSERT (date = app_today(), kolon default'u)
 *   b) bağlı task varsa SUM(question_count) hedefe ulaştıysa status='tamamlandi'
 * `daily_metrics` burada YENİDEN TÜRETİLMEZ — yalnızca düzeltme/silme akışı
 * bunu yapar (RT2-04); taze kayıt S2 nightly cron'unda snapshot'lanır.
 *
 * P1-A: iş mantığı `@/application/study-sessions`'a taşındı — bu dosya
 * artık yalnızca adapter'dır (Zod parse → auth → application çağrısı →
 * revalidatePath).
 */
export async function createStudySession(
  input: QuickLogInput,
): Promise<ActionResult<StudySessionSummary>> {
  const parsed = quickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const summary = await withRlsDb(userId, (tx) => createStudySessionCore(tx, userId, parsed.data));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: summary };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kayıt başarısız.", "createStudySession") };
  }
}

/**
 * Düzelt — RT2-04: kayıt güncellenir, bağlı görevin tamamlanma durumu SUM
 * üzerinden yeniden değerlendirilir (aşağı da dönebilir), ve ilgili günün
 * `daily_metrics` snapshot'ı yeniden türetilip upsert edilir.
 */
export async function updateStudySession(
  input: UpdateQuickLogInput,
): Promise<ActionResult<null>> {
  const parsed = updateQuickLogSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateStudySessionCore(tx, userId, parsed.data));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateStudySession") };
  }
}

/**
 * Sil / Geri Al — RT2-04: gerçek DELETE (tek kullanıcı, soft-delete gerekmez,
 * Bölüm 8 ilke 4). "Geri Al" da bu action'ı çağırır (aynı kayıt id'siyle).
 */
export async function deleteStudySession(id: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, id));

    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteStudySession") };
  }
}
