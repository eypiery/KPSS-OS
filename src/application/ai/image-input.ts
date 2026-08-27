import { ALLOWED_PHOTO_MIME_TYPES, isAllowedPhotoMimeType, matchesDeclaredImageSignature } from "@/domain/photo-validation";
import { MAX_AI_IMAGE_BYTES } from "@/application/input-limits";
import { AiInvalidMessageError } from "./errors";

/**
 * AI-COACH-MULTI-MODEL-A — Görsel Koç girdisi doğrulaması.
 *
 * `wrong-answer-photo.ts`teki AYNI savunma-derinliği ilkesini uygular
 * (Strix MEDIUM düzeltmesi, bkz. `domain/photo-validation.ts`): istemcinin
 * bildirdiği MIME tek başına GÜVENİLMEZ; gerçek baytların sihirli imzası
 * bildirilen türle eşleşmelidir. Yalnızca JPEG/PNG kabul edilir —
 * `image/svg+xml` gibi aktif içerik taşıyabilecek türler KASITLI olarak dışarıda.
 *
 * Büyük dosya pipeline'ı YOKTUR (henüz Storage'a yazılmaz) — yalnızca
 * `data:` URI olarak sağlayıcıya iletilecek bir istek gövdesi doğrulanır.
 */

const DATA_URL_PATTERN = /^data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/;

export function validateAiImageDataUrl(dataUrl: string): string {
  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (!match) {
    throw new AiInvalidMessageError("Fotoğraf formatı geçersiz.");
  }

  const [, mimeType, base64Payload] = match;
  if (!isAllowedPhotoMimeType(mimeType)) {
    throw new AiInvalidMessageError(
      `Yalnızca ${ALLOWED_PHOTO_MIME_TYPES.join(" veya ")} formatında fotoğraf kabul edilir.`,
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(Buffer.from(base64Payload, "base64"));
  } catch {
    throw new AiInvalidMessageError("Fotoğraf çözümlenemedi.");
  }

  if (bytes.length === 0 || bytes.length > MAX_AI_IMAGE_BYTES) {
    throw new AiInvalidMessageError(
      `Fotoğraf boyutu ${Math.floor(MAX_AI_IMAGE_BYTES / (1024 * 1024))} MB'ı aşamaz.`,
    );
  }

  if (!matchesDeclaredImageSignature(mimeType, bytes)) {
    throw new AiInvalidMessageError("Fotoğraf içeriği bildirilen türle eşleşmiyor.");
  }

  return dataUrl.trim();
}
