"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSupabaseServerClient,
  getAuthenticatedUser,
  getAuthenticatedUserToken,
} from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import { isAllowedPhotoMimeType, matchesDeclaredImageSignature } from "@/domain/photo-validation";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

/**
 * Bölüm 12 madde 4 / RT2-14 — foto pipeline (Should). Boyut ≤ 5 MB; MIME
 * SADECE JPEG/PNG. İstemci sıkıştırması UI'dadır ama GÜVENLİK SINIRI DEĞİLDİR:
 * Server Action doğrudan çağrılabilir, bu yüzden sunucu-taraflı MIME allowlist +
 * gerçek bayt imzası (magic-byte) doğrulaması son savunma hattıdır. Dosya yolu
 * `{user_id}/{wrong_answer_id}.jpg` — Storage RLS politikası (migration 0008)
 * bununla eşleşir.
 *
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — `wrong_answers` (sahiplik okuması + tek
 * kolon `photo_path` yazımı) artık Standalone Progress API üzerinden yapılır.
 * Core `wrong_answers` erişimi YOK, Core fallback YOK. Storage yükleme / silme /
 * signed-URL çağrıları Next.js'in cookie-bağlamlı Supabase client'ına bağımlı
 * olduğundan burada (adapter) kalır.
 */
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const BUCKET = "wrong-answer-photos";

/** Red Team Wave 1 — C-03: geçersiz formatlı bir id Storage'a hiç ulaşmamalı. */
const wrongAnswerIdSchema = z.string().uuid("Geçersiz kayıt kimliği.");

async function requireToken(): Promise<string> {
  const token = await getAuthenticatedUserToken();
  if (!token) throw new Error("Oturum bulunamadı.");
  return token;
}

/**
 * Red Team Wave 1 — C-03: sıra kesin olarak
 *   1) UUID format doğrulaması (I/O yok)
 *   2) sahiplik doğrulaması (Progress API `getWrongAnswer`, Storage DEVREDE DEĞİL)
 *   3) yalnızca 1 ve 2 geçerse Storage upload
 *   4) Progress API `photo_path` yazımı.
 *
 * Wave 1 kapanış düzeltmesi — (4) BAŞARISIZ OLURSA NESNE SİLİNMEZ (yol
 * deterministik + `upsert: true`; kaydın zaten geçerli bir fotoğrafı varsa
 * silmek veri kaybı + kırık referans üretir). Yalnızca yapılandırılmış log,
 * ardından hata yeniden fırlatılır. Progress API erişilemezse hiçbir Core
 * fallback denenmez — kontrollü hata döner.
 */
export async function uploadWrongAnswerPhoto(
  formData: FormData,
): Promise<ActionResult<{ photoPath: string }>> {
  try {
    const rawWrongAnswerId = formData.get("wrongAnswerId");
    const file = formData.get("file");
    if (typeof rawWrongAnswerId !== "string" || !(file instanceof File)) {
      return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
    }
    const parsedId = wrongAnswerIdSchema.safeParse(rawWrongAnswerId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? "Geçersiz kayıt kimliği.", code: "VALIDATION_ERROR" };
    }
    if (!isAllowedPhotoMimeType(file.type)) {
      return { ok: false, error: "Yalnızca JPEG veya PNG resim dosyaları kabul edilir.", code: "VALIDATION_ERROR" };
    }
    if (file.size > MAX_SIZE_BYTES) {
      return { ok: false, error: "Dosya boyutu 5 MB'ı aşamaz.", code: "VALIDATION_ERROR" };
    }
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesDeclaredImageSignature(file.type, fileBytes)) {
      return { ok: false, error: "Dosya içeriği bildirilen resim türüyle eşleşmiyor.", code: "VALIDATION_ERROR" };
    }
    const wrongAnswerId = parsedId.data;

    const user = await getAuthenticatedUser();
    if (!user) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "photo_upload");

    const token = await requireToken();

    // C-03 — sahiplik, Storage'a hiçbir bayt yazılmadan ÖNCE Progress API'den
    // doğrulanır. Bulunamazsa (başkasına ait / yok) hata fırlatılır.
    const owned = await progressServiceClient.getWrongAnswer(token, wrongAnswerId);
    if (!owned) throw new Error("Kayıt bulunamadı.");

    const path = `${user.id}/${wrongAnswerId}.jpg`;
    const supabase = await createSupabaseServerClient();
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, fileBytes, { upsert: true, contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    try {
      await progressServiceClient.setWrongAnswerPhoto(token, wrongAnswerId, path);
    } catch (dbErr) {
      // Nesne BİLEREK silinmez (bkz. yukarıdaki "Wave 1 kapanış düzeltmesi").
      console.error("[wrong-answer-photo] yükleme başarılı ancak photo_path yazımı başarısız", {
        path,
        error: dbErr instanceof Error ? dbErr.message : String(dbErr),
      });
      throw dbErr;
    }

    revalidatePath("/yanlislar");
    return { ok: true, data: { photoPath: path } };
  } catch (err) {
    return toActionResultError(err, "Foto yükleme başarısız.", "uploadWrongAnswerPhoto");
  }
}

export async function deleteWrongAnswerPhoto(wrongAnswerId: string): Promise<ActionResult<null>> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "photo_upload");

    const token = await requireToken();

    const path = `${user.id}/${wrongAnswerId}.jpg`;
    const supabase = await createSupabaseServerClient();
    await supabase.storage.from(BUCKET).remove([path]);
    await progressServiceClient.setWrongAnswerPhoto(token, wrongAnswerId, null);

    revalidatePath("/yanlislar");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Foto silme başarısız.", "deleteWrongAnswerPhoto");
  }
}

/** Private bucket — görüntüleme yalnızca kısa ömürlü signed URL ile (Bölüm 12 madde 4). */
export async function getWrongAnswerPhotoSignedUrl(photoPath: string): Promise<ActionResult<string>> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) throw new Error("Oturum bulunamadı.");
    if (!isOwnedPhotoPath(photoPath, user.id)) {
      return { ok: false, error: "Bu fotoğrafa erişim yetkiniz yok." };
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(photoPath, 60);
    if (error || !data) throw new Error(error?.message ?? "Signed URL üretilemedi.");
    return { ok: true, data: data.signedUrl };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Signed URL üretilemedi.", "getWrongAnswerPhotoSignedUrl") };
  }
}
