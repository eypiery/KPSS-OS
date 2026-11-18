import { MAX_AI_IMAGE_BYTES } from "./coach-config.js";
import { AiInvalidMessageError } from "./errors.js";

/**
 * W10-A1 — coach photo input validation, ported from Core `src/application/ai/image-input.ts` together with the two
 * helpers it uses from `src/domain/photo-validation.ts` (a service may not import Core).
 *
 * Defence in depth: the declared MIME alone is not trusted; the real magic bytes must match it. Only JPEG/PNG are
 * accepted — `image/svg+xml` and every other `image/*` type are deliberately refused. Nothing is stored; only a
 * `data:` URI request body is validated before it is handed to the vision provider.
 */

const DATA_URL_PATTERN = /^data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/;

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export const ALLOWED_PHOTO_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export function isAllowedPhotoMimeType(mimeType: string): mimeType is AllowedPhotoMimeType {
  return (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(mimeType);
}

function matchesSignature(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((expected, index) => bytes[index] === expected);
}

export function matchesDeclaredImageSignature(mimeType: AllowedPhotoMimeType, bytes: Uint8Array): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return matchesSignature(bytes, JPEG_SIGNATURE);
    case "image/png":
      return matchesSignature(bytes, PNG_SIGNATURE);
  }
}

export function validateAiImageDataUrl(dataUrl: string): string {
  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (!match) {
    throw new AiInvalidMessageError("Fotoğraf formatı geçersiz.");
  }

  const [, mimeType, base64Payload] = match;
  if (!isAllowedPhotoMimeType(mimeType)) {
    throw new AiInvalidMessageError(`Yalnızca ${ALLOWED_PHOTO_MIME_TYPES.join(" veya ")} formatında fotoğraf kabul edilir.`);
  }

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(Buffer.from(base64Payload, "base64"));
  } catch {
    throw new AiInvalidMessageError("Fotoğraf çözümlenemedi.");
  }

  if (bytes.length === 0 || bytes.length > MAX_AI_IMAGE_BYTES) {
    throw new AiInvalidMessageError(`Fotoğraf boyutu ${Math.floor(MAX_AI_IMAGE_BYTES / (1024 * 1024))} MB'ı aşamaz.`);
  }

  if (!matchesDeclaredImageSignature(mimeType, bytes)) {
    throw new AiInvalidMessageError("Fotoğraf içeriği bildirilen türle eşleşmiyor.");
  }

  return dataUrl.trim();
}
