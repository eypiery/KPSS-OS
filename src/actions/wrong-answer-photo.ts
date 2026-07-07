"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { wrongAnswers } from "@/db/schema";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import type { ActionResult } from "./study-sessions";

/**
 * Bölüm 12 madde 4 / RT2-14 — foto pipeline (Should). Boyut ≤ 5 MB, MIME
 * `image/*`; istemcide sıkıştırma (hedef ≤ 300 KB) UI katmanında yapılır
 * (`yanlislar-client.tsx`), burada yalnızca sunucu-taraflı son savunma
 * hattı (aynı sınırlar) doğrulanır. Dosya yolu `{user_id}/{wrong_answer_id}.jpg`
 * konvansiyonu — Storage RLS politikası (migration 0008) bununla eşleşir.
 */
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_PREFIX = "image/";
const BUCKET = "wrong-answer-photos";

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

export async function setWrongAnswerPhotoPathCore(
  tx: RlsTx,
  userId: string,
  wrongAnswerId: string,
  photoPath: string | null,
): Promise<void> {
  const [existing] = await tx
    .select({ id: wrongAnswers.id })
    .from(wrongAnswers)
    .where(and(eq(wrongAnswers.id, wrongAnswerId), eq(wrongAnswers.userId, userId)));
  if (!existing) throw new Error("Kayıt bulunamadı.");

  await tx
    .update(wrongAnswers)
    .set({ photoPath })
    .where(and(eq(wrongAnswers.id, wrongAnswerId), eq(wrongAnswers.userId, userId)));
}

export async function uploadWrongAnswerPhoto(
  formData: FormData,
): Promise<ActionResult<{ photoPath: string }>> {
  try {
    const wrongAnswerId = formData.get("wrongAnswerId");
    const file = formData.get("file");
    if (typeof wrongAnswerId !== "string" || !(file instanceof File)) {
      return { ok: false, error: "Geçersiz istek." };
    }
    if (!file.type.startsWith(ALLOWED_MIME_PREFIX)) {
      return { ok: false, error: "Yalnızca resim dosyaları kabul edilir." };
    }
    if (file.size > MAX_SIZE_BYTES) {
      return { ok: false, error: "Dosya boyutu 5 MB'ı aşamaz." };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    const path = `${user.id}/${wrongAnswerId}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    await withRlsDb(user.id, (tx) => setWrongAnswerPhotoPathCore(tx, user.id, wrongAnswerId, path));

    revalidatePath("/yanlislar");
    return { ok: true, data: { photoPath: path } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Foto yükleme başarısız." };
  }
}

export async function deleteWrongAnswerPhoto(wrongAnswerId: string): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    const supabase = await createSupabaseServerClient();

    const path = `${userId}/${wrongAnswerId}.jpg`;
    await supabase.storage.from(BUCKET).remove([path]);
    await withRlsDb(userId, (tx) => setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, null));

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Foto silme başarısız." };
  }
}

/** Private bucket — görüntüleme yalnızca kısa ömürlü signed URL ile (Bölüm 12 madde 4). */
export async function getWrongAnswerPhotoSignedUrl(photoPath: string): Promise<ActionResult<string>> {
  try {
    const userId = await getAuthenticatedUserId();
    if (!isOwnedPhotoPath(photoPath, userId)) {
      return { ok: false, error: "Bu fotoğrafa erişim yetkiniz yok." };
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(photoPath, 60);
    if (error || !data) throw new Error(error?.message ?? "Signed URL üretilemedi.");
    return { ok: true, data: data.signedUrl };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Signed URL üretilemedi." };
  }
}
