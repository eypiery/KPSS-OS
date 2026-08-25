"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { assertWrongAnswerOwnership, setWrongAnswerPhotoPathCore } from "@/application/wrong-answer-photo";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import { isAllowedPhotoMimeType, matchesDeclaredImageSignature } from "@/domain/photo-validation";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

/**
 * Bölüm 12 madde 4 / RT2-14 — foto pipeline (Should). Boyut ≤ 5 MB; MIME
 * artık SADECE JPEG/PNG (Strix MEDIUM düzeltmesi, bkz. `photo-validation.ts`
 * doc'u — eski geniş `image/*` ön-ek denetimi `image/svg+xml`i de kabul
 * ediyordu). İstemcide sıkıştırma (hedef ≤ 300 KB) UI katmanında yapılır
 * (`photo-field.tsx`/`compressImageToJpeg`), ama BU BİR GÜVENLİK SINIRI
 * DEĞİLDİR — Server Action doğrudan çağrılabilir (tarayıcı UI'ı atlanabilir),
 * bu yüzden burada sunucu-taraflı MIME allowlist + gerçek bayt imzası
 * (magic-byte) doğrulaması son savunma hattıdır. Dosya yolu
 * `{user_id}/{wrong_answer_id}.jpg` konvansiyonu — Storage RLS politikası
 * (migration 0008) bununla eşleşir.
 *
 * P1-A: yalnızca DB use-case'i (`setWrongAnswerPhotoPathCore`) `@/application/
 * wrong-answer-photo`'ya taşındı. Bu dosyadaki Storage yükleme/silme/signed-URL
 * çağrıları kalıcı olarak burada kalır — bunlar Next.js'in cookie-bağlamlı
 * Supabase client'ına bağımlı, gerçek adapter/dış-sistem entegrasyon kodudur
 * (application katmanına taşınamaz, çünkü application katmanı Supabase
 * client'a bağımlı olamaz — mimari sınır, bkz. Boundary Rules).
 */
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const BUCKET = "wrong-answer-photos";

/** Red Team Wave 1 — C-03: geçersiz formatlı bir id Storage'a hiç ulaşmamalı. */
const wrongAnswerIdSchema = z.string().uuid("Geçersiz kayıt kimliği.");

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Red Team Wave 1 — C-03: sıra artık kesin olarak
 *   1) UUID format doğrulaması (I/O yok)
 *   2) sahiplik doğrulaması (`assertWrongAnswerOwnership`, DB-only, Storage
 *      henüz DEVREDE DEĞİL)
 *   3) yalnızca 1 ve 2 geçerse Storage upload
 *   4) DB `photo_path` yazımı.
 * Eskiden (2) ve (4) aynı sorguydu ve upload'tan SONRA çalışıyordu —
 * geçersiz/başkasına-ait/var-olmayan id'ler her zaman en az bir Storage
 * yazımına neden oluyordu (sınırsız orphan nesne / depolama DoS yüzeyi).
 *
 * Wave 1 kapanış düzeltmesi — (4) BAŞARISIZ OLURSA NESNE SİLİNMEZ.
 * İlk Wave 1 implementasyonu burada "best-effort orphan temizliği"
 * (`storage.remove([path])`) yapıyordu; bu bir VERİ KAYBI regresyonuydu:
 * yol deterministik (`{user}/{wrongAnswer}.jpg`) ve upload `upsert: true`
 * olduğundan, kaydın ZATEN geçerli bir fotoğrafı varsa yeni yükleme eski
 * nesnenin ÜZERİNE yazar — ardından DB yazımı başarısız olup temizlik
 * çalışırsa, DB satırı hâlâ o yolu işaret ederken nesne SİLİNMİŞ olur
 * (kullanıcının mevcut fotoğrafı yok edilir, kırık referans kalır).
 * Özellikle `photo_path` zaten `path`e eşitken (4) semantik olarak bir
 * no-op'tur — başarısız olması durumunda nesneyi OLDUĞU GİBİ bırakmak
 * zaten DOĞRU son durumdur.
 *
 * Silmemenin bedeli sınırlı ve kabul edilmiş bir orphan ihtimalidir:
 * (2) sahipliği ZORUNLU kıldığından yol yalnızca çağıranın GERÇEKTEN
 * sahip olduğu bir kayıt için üretilebilir ve deterministiktir — yani
 * orphan sayısı O(kullanıcının kendi wrong_answers sayısı) ile sınırlıdır
 * ve tekrar denemeler aynı yolu upsert ettiği için çoğalmaz. C-03'ün
 * asıl exploit'i (keyfi id ile sınırsız nesne üretimi) UUID doğrulaması +
 * upload-öncesi sahiplik kontrolüyle zaten kapalıdır. Veri korunması,
 * agresif orphan temizliğine tercih edilir.
 */
export async function uploadWrongAnswerPhoto(
  formData: FormData,
): Promise<ActionResult<{ photoPath: string }>> {
  try {
    const rawWrongAnswerId = formData.get("wrongAnswerId");
    const file = formData.get("file");
    if (typeof rawWrongAnswerId !== "string" || !(file instanceof File)) {
      return { ok: false, error: "Geçersiz istek." };
    }
    const parsedId = wrongAnswerIdSchema.safeParse(rawWrongAnswerId);
    if (!parsedId.success) {
      return { ok: false, error: parsedId.error.issues[0]?.message ?? "Geçersiz kayıt kimliği." };
    }
    if (!isAllowedPhotoMimeType(file.type)) {
      return { ok: false, error: "Yalnızca JPEG veya PNG resim dosyaları kabul edilir." };
    }
    if (file.size > MAX_SIZE_BYTES) {
      return { ok: false, error: "Dosya boyutu 5 MB'ı aşamaz." };
    }
    // Strix MEDIUM — istemcinin bildirdiği MIME tek başına güvenilmez;
    // gerçek baytların sihirli imzası bildirilen türle eşleşmelidir (ör.
    // `image/jpeg` MIME + SVG/HTML/rastgele baytlar burada reddedilir).
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesDeclaredImageSignature(file.type, fileBytes)) {
      return { ok: false, error: "Dosya içeriği bildirilen resim türüyle eşleşmiyor." };
    }
    const wrongAnswerId = parsedId.data;

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    // C-03 — sahiplik, Storage'a hiçbir bayt yazılmadan ÖNCE doğrulanır.
    await withRlsDb(user.id, (tx) => assertWrongAnswerOwnership(tx, user.id, wrongAnswerId));

    const path = `${user.id}/${wrongAnswerId}.jpg`;
    // Önceden okunup DOĞRULANMIŞ baytlar yüklenir (`file` yeniden okunmaz) —
    // Storage'a ulaşan içerik, imza denetiminden geçenle BİREBİR aynıdır.
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, fileBytes, { upsert: true, contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    try {
      await withRlsDb(user.id, (tx) => setWrongAnswerPhotoPathCore(tx, user.id, wrongAnswerId, path));
    } catch (dbErr) {
      // Nesne BİLEREK silinmez (bkz. dosya-üstü "Wave 1 kapanış düzeltmesi"):
      // bu yolda önceden geçerli bir fotoğraf bulunabilir ve onu silmek
      // kırık referans + veri kaybı üretir. Yalnızca yapılandırılmış log,
      // ardından orijinal hata olduğu gibi yeniden fırlatılır.
      console.error("[wrong-answer-photo] yükleme başarılı ancak photo_path yazımı başarısız", {
        path,
        error: dbErr instanceof Error ? dbErr.message : String(dbErr),
      });
      throw dbErr;
    }

    revalidatePath("/yanlislar");
    return { ok: true, data: { photoPath: path } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Foto yükleme başarısız.", "uploadWrongAnswerPhoto") };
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
    return { ok: false, error: toSafeError(err, "Foto silme başarısız.", "deleteWrongAnswerPhoto") };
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
    return { ok: false, error: toSafeError(err, "Signed URL üretilemedi.", "getWrongAnswerPhotoSignedUrl") };
  }
}
