/**
 * Strix MEDIUM bulgusu (SVG Stored XSS / unsafe file upload) — `wrong-answer-
 * photo.ts`teki `file.type.startsWith("image/")` denetimi `image/svg+xml`i
 * de kabul ediyordu; depolama yolu `.jpg` uzantısı taşısa bile baytlar
 * gerçekten JPEG'e dönüştürülmüyordu — bir saldırgan aktif SVG içeriğini
 * `.jpg` maskesi altında yükleyip signed URL üzerinden servis ettirebilirdi.
 *
 * Çözüm iki katmanlıdır: (1) istemcinin bildirdiği MIME, dar bir izin
 * listesiyle (SADECE JPEG/PNG) karşılaştırılır — `image/` ÖN EKİ ARTIK
 * YETERLİ SAYILMAZ; (2) baytların GERÇEK sihirli imzası, bildirilen MIME
 * ile eşleşmelidir — MIME/bayt uyuşmazlığı (ör. `image/jpeg` MIME + SVG
 * baytları) reddedilir. Sunucu tarafında yeniden kodlama (decode/re-encode)
 * KASITLI OLARAK YAPILMAZ — `sharp` yalnızca `next`in kendi (bildirilmemiş,
 * uygulama tarafından asla import edilmeyen) `optionalDependencies`
 * girdisidir; yeni bir üretim bağımlılığı bu görevin kapsamı DIŞINDADIR
 * (bkz. teslim raporu — re-encoding, defense-in-depth olarak NOT DÜŞÜLÜR).
 *
 * Bu dosya saf/IO'suzdur (dosya sistemi, ağ, DOM yok) — doğrudan test
 * edilebilir, `photo-path.ts`teki AYNI saflık ilkesi.
 */

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Yalnızca gerçek raster görsel formatları — `image/svg+xml` ve diğer tüm `image/*` türleri BİLEREK DIŞARIDA. */
export const ALLOWED_PHOTO_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export function isAllowedPhotoMimeType(mimeType: string): mimeType is AllowedPhotoMimeType {
  return (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(mimeType);
}

function matchesSignature(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((expected, index) => bytes[index] === expected);
}

/**
 * `mimeType`in İZİN LİSTESİNDE olduğu ÖNCEDEN doğrulanmış olmalıdır
 * (`isAllowedPhotoMimeType`) — bu fonksiyon yalnızca baytların o bildirilen
 * türle GERÇEKTEN eşleştiğini denetler (MIME'ın kendisinin geçerliliğini
 * DEĞİL). Fail-closed: taşma/tanımsız bir durum yoktur, `switch` her
 * `AllowedPhotoMimeType` üyesini kapsar.
 */
export function matchesDeclaredImageSignature(mimeType: AllowedPhotoMimeType, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return matchesSignature(bytes, JPEG_SIGNATURE);
    case "image/png":
      return matchesSignature(bytes, PNG_SIGNATURE);
  }
}
