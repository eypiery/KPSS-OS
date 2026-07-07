import "client-only";

/**
 * Bölüm 12 madde 4 / RT2-14 — "istemcide sıkıştırma (hedef ≤ 300 KB)".
 * Yeni bir bağımlılık eklemeden (Bölüm 23.2 "sıfıra yakın istemci JS")
 * tarayıcının kendi Canvas API'siyle yeniden boyutlandırma + JPEG kalite
 * düşürme. Hedefe ulaşılamazsa (ör. çok karmaşık görsel) en düşük kalite
 * denemesiyle elde edilen en küçük sonuç döndürülür — sunucu tarafı
 * (`wrong-answer-photo.ts`) yine de 5 MB üst sınırını ayrıca doğrular.
 */
const TARGET_BYTES = 300 * 1024;
const MAX_DIMENSION = 1600;
const QUALITY_STEPS = [0.8, 0.6, 0.4, 0.25, 0.15];

export async function compressImageToJpeg(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);

  let bestBlob: Blob | null = null;
  for (const quality of QUALITY_STEPS) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob) continue;
    bestBlob = blob;
    if (blob.size <= TARGET_BYTES) break;
  }

  if (!bestBlob) return file;
  return new File([bestBlob], "yanlis-foto.jpg", { type: "image/jpeg" });
}
