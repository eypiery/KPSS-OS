import { describe, expect, it } from "vitest";
import { isAllowedPhotoMimeType, matchesDeclaredImageSignature } from "../photo-validation";

/** 1x1 gerçek, geçerli JPEG (aynı fixture `wrong-answer-photo.integration.test.ts`te de kullanılır). */
const TINY_JPEG_BYTES = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
  "base64",
);

/** 1x1 şeffaf, geçerli PNG. */
const TINY_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

const SVG_WITH_SCRIPT_BYTES = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.cookie)</script></svg>',
);

const HTML_BYTES = new TextEncoder().encode("<html><body>merhaba</body></html>");

describe("isAllowedPhotoMimeType", () => {
  it("A/B) image/jpeg ve image/png kabul edilir", () => {
    expect(isAllowedPhotoMimeType("image/jpeg")).toBe(true);
    expect(isAllowedPhotoMimeType("image/png")).toBe(true);
  });

  it("C) image/svg+xml reddedilir", () => {
    expect(isAllowedPhotoMimeType("image/svg+xml")).toBe(false);
  });

  it("`image/` ön eki taşıyan ama izin listesinde olmayan HER tür reddedilir (Strix bulgusu: eski geniş ön-ek denetimi)", () => {
    expect(isAllowedPhotoMimeType("image/gif")).toBe(false);
    expect(isAllowedPhotoMimeType("image/webp")).toBe(false);
    expect(isAllowedPhotoMimeType("image/bmp")).toBe(false);
  });

  it("image/ dışı türler reddedilir", () => {
    expect(isAllowedPhotoMimeType("text/html")).toBe(false);
    expect(isAllowedPhotoMimeType("application/octet-stream")).toBe(false);
    expect(isAllowedPhotoMimeType("")).toBe(false);
  });
});

describe("matchesDeclaredImageSignature", () => {
  it("A) gerçek JPEG baytları + image/jpeg MIME: eşleşir", () => {
    expect(matchesDeclaredImageSignature("image/jpeg", TINY_JPEG_BYTES)).toBe(true);
  });

  it("B) gerçek PNG baytları + image/png MIME: eşleşir", () => {
    expect(matchesDeclaredImageSignature("image/png", TINY_PNG_BYTES)).toBe(true);
  });

  it("D) SVG baytları + image/jpeg MIME: REDDEDİLİR (Strix ana senaryo — .jpg maskesi altında aktif SVG)", () => {
    expect(matchesDeclaredImageSignature("image/jpeg", SVG_WITH_SCRIPT_BYTES)).toBe(false);
  });

  it("E) HTML/metin baytları + image/jpeg MIME: REDDEDİLİR (.jpg olarak yeniden adlandırılmış metin dosyası)", () => {
    expect(matchesDeclaredImageSignature("image/jpeg", HTML_BYTES)).toBe(false);
  });

  it("F) gerçek PNG baytları + image/jpeg MIME: REDDEDİLİR (MIME/bayt uyuşmazlığı)", () => {
    expect(matchesDeclaredImageSignature("image/jpeg", TINY_PNG_BYTES)).toBe(false);
  });

  it("simetrik: gerçek JPEG baytları + image/png MIME: REDDEDİLİR", () => {
    expect(matchesDeclaredImageSignature("image/png", TINY_JPEG_BYTES)).toBe(false);
  });

  it("boş/çok kısa bayt dizisi çökmeden reddedilir", () => {
    expect(matchesDeclaredImageSignature("image/jpeg", new Uint8Array())).toBe(false);
    expect(matchesDeclaredImageSignature("image/png", new Uint8Array([0x89, 0x50]))).toBe(false);
  });
});
