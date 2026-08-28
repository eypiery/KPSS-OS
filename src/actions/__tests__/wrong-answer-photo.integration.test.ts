import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Bölüm 12 madde 4 / RT2-14 — foto pipeline (Should).
 *
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — `wrong_answers` sahiplik okuması + tek
 * kolon `photo_path` yazımı artık Standalone Progress API üzerinden yapılır
 * (`progress-workbook-photo-seam.test.ts` gerçek Progress PostgreSQL'e karşı
 * kanıtlar). Burada geriye kalan iki dikey, cutover'dan BAĞIMSIZ:
 *   1) `isOwnedPhotoPath` — saf yol-sahipliği kontrolü (signed-URL kapısı).
 *   2) Storage altyapısı (migration 0008) — gerçek private bucket + signed URL
 *      + boyut kısıtı.
 * Action wrapper'ının kendisi (`uploadWrongAnswerPhoto`) çerez-bağlamlı
 * Supabase client'a bağımlı olduğundan Vitest'te doğrudan çağrılamaz (yalnızca
 * gerçek tarayıcıda doğrulanır).
 */

describe("isOwnedPhotoPath", () => {
  it("kullanıcının kendi klasöründeki yolu kabul eder", () => {
    const uid = randomUUID();
    expect(isOwnedPhotoPath(`${uid}/some-wrong-answer-id.jpg`, uid)).toBe(true);
  });

  it("başka bir kullanıcının klasöründeki yolu reddeder", () => {
    const uid = randomUUID();
    const otherUid = randomUUID();
    expect(isOwnedPhotoPath(`${otherUid}/some-wrong-answer-id.jpg`, uid)).toBe(false);
  });

  it("prefix-benzeri ama farklı bir kullanıcı klasörünü reddeder (ör. uid+ek karakter)", () => {
    const uid = randomUUID();
    expect(isOwnedPhotoPath(`${uid}-evil/x.jpg`, uid)).toBe(false);
  });
});

describe("Storage altyapısı — wrong-answer-photos bucket (migration 0008)", () => {
  let userId: string;
  let dbAvailable = false;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
  });

  it("private bucket'a yükleme, signed URL ile okuma ve boyut/MIME kısıtı çalışır", async () => {
    if (!dbAvailable) return skipMessage("Storage altyapısı");
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      return skipMessage("Storage altyapısı — SUPABASE_SERVICE_ROLE tanımlı değil");
    }

    const supabase = createClient(supabaseUrl, serviceRole);
    const path = `${userId}/${randomUUID()}.jpg`;
    const tinyJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
      "base64",
    );

    try {
      const { error: uploadError } = await supabase.storage
        .from("wrong-answer-photos")
        .upload(path, tinyJpeg, { contentType: "image/jpeg", upsert: true });
      expect(uploadError).toBeNull();

      const { data: signedData, error: signedError } = await supabase.storage
        .from("wrong-answer-photos")
        .createSignedUrl(path, 60);
      expect(signedError).toBeNull();
      expect(signedData?.signedUrl).toContain("wrong-answer-photos");

      const fetched = await fetch(signedData!.signedUrl);
      expect(fetched.status).toBe(200);

      const oversized = Buffer.alloc(6 * 1024 * 1024, 1);
      const { error: oversizedError } = await supabase.storage
        .from("wrong-answer-photos")
        .upload(`${userId}/oversized.jpg`, oversized, { contentType: "image/jpeg", upsert: true });
      expect(oversizedError).not.toBeNull();
    } finally {
      await supabase.storage.from("wrong-answer-photos").remove([path, `${userId}/oversized.jpg`]);
      await deleteTestAuthUser(userId).catch(() => {});
    }
  }, 30_000);
});
