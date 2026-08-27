/**
 * @fileoverview Safe image input validation for multimodal AI requests.
 */

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export function validateAiImageDataUrl(dataUrl: string): { valid: boolean; error?: string } {
  if (!dataUrl || typeof dataUrl !== "string") {
    return { valid: false, error: "Image data URL is empty" };
  }

  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { valid: false, error: "Invalid data URL format" };
  }

  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    return { valid: false, error: `Unsupported image MIME type: ${mimeType}` };
  }

  const base64Data = match[2];
  const approximateBytes = Math.floor((base64Data.length * 3) / 4);
  if (approximateBytes > MAX_IMAGE_BYTES) {
    return { valid: false, error: "Image size exceeds 5MB limit" };
  }

  return { valid: true };
}
