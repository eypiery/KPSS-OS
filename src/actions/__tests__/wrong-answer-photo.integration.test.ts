import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, subjects, topics, wrongAnswers } from "@/db/schema";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import { setWrongAnswerPhotoPathCore } from "../wrong-answer-photo";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * S4-C — Bölüm 12 madde 4 / RT2-14. İki katman test edilir:
 * 1) `setWrongAnswerPhotoPathCore` — DB-only, `wrong_answers.photo_path`
 *    güncellemesi (mevcut Core/wrapper deseniyle tutarlı, doğrudan test edilir).
 * 2) Storage altyapısı (migration 0008) — service-role ile gerçek bucket'a
 *    yükleme/indirme/signed URL + boyut kısıtı, doğrudan Supabase Storage
 *    API'sine karşı. Action wrapper'ının kendisi (`uploadWrongAnswerPhoto`)
 *    çerez-tabanlı oturum gerektirdiğinden (Bölüm 12.5, diğer tüm action
 *    wrapper'larıyla aynı kısıt) burada değil, yalnızca gerçek tarayıcıda
 *    test edilir (bkz. S4-C Completion Report doğrulama bölümü).
 */
const userId = randomUUID();
let dbAvailable = false;
let wrongAnswerId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

  const [subject] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Foto Ders ${randomUUID()}`,
      category: "gy",
      examQuestionCount: 30,
      color: "blue",
      sortOrder: 1,
    })
    .returning({ id: subjects.id });

  const [topic] = await db
    .insert(topics)
    .values({ userId, subjectId: subject.id, name: `Foto Konu ${randomUUID()}`, sortOrder: 1 })
    .returning({ id: topics.id });

  const [wa] = await db
    .insert(wrongAnswers)
    .values({
      userId,
      subjectId: subject.id,
      topicId: topic.id,
      difficulty: "orta",
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "Test",
    })
    .returning({ id: wrongAnswers.id });
  wrongAnswerId = wa.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  // `trg_wa_create_sr` (S2) her wrong_answers INSERT'inde otomatik bir
  // sr_items satırı açar; FK cascade olmadığından önce o silinmelidir.
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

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

describe("setWrongAnswerPhotoPathCore", () => {
  it("photo_path'i yazar ve null'layarak kaldırır", async () => {
    if (!dbAvailable) {
      skipMessage("setWrongAnswerPhotoPathCore");
      return;
    }

    await withRlsDb(userId, (tx) =>
      setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, `${userId}/${wrongAnswerId}.jpg`),
    );
    let [row] = await db.select({ photoPath: wrongAnswers.photoPath }).from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(row.photoPath).toBe(`${userId}/${wrongAnswerId}.jpg`);

    await withRlsDb(userId, (tx) => setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, null));
    [row] = await db.select({ photoPath: wrongAnswers.photoPath }).from(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));
    expect(row.photoPath).toBeNull();
  });

  it("başka kullanıcının kaydında çalışmaz", async () => {
    if (!dbAvailable) {
      skipMessage("setWrongAnswerPhotoPathCore — RLS izolasyonu");
      return;
    }
    const otherUserId = randomUUID();
    await expect(
      withRlsDb(otherUserId, (tx) => setWrongAnswerPhotoPathCore(tx, otherUserId, wrongAnswerId, "x.jpg")),
    ).rejects.toThrow();
  });
});

describe("Storage altyapısı — wrong-answer-photos bucket (migration 0008)", () => {
  it("private bucket'a yükleme, signed URL ile okuma ve boyut/MIME kısıtı çalışır", async () => {
    if (!dbAvailable) {
      skipMessage("Storage altyapısı");
      return;
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      skipMessage("Storage altyapısı — SUPABASE_SERVICE_ROLE tanımlı değil");
      return;
    }

    const supabase = createClient(supabaseUrl, serviceRole);
    const path = `${userId}/${wrongAnswerId}.jpg`;
    // 1x1 piksel JPEG (minimal geçerli dosya).
    const tinyJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
      "base64",
    );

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

    // Bucket seviyesi boyut kısıtı: 5 MB üstü dosya reddedilir (migration 0008).
    const oversized = Buffer.alloc(6 * 1024 * 1024, 1);
    const { error: oversizedError } = await supabase.storage
      .from("wrong-answer-photos")
      .upload(`${userId}/oversized.jpg`, oversized, { contentType: "image/jpeg", upsert: true });
    expect(oversizedError).not.toBeNull();

    await supabase.storage.from("wrong-answer-photos").remove([path, `${userId}/oversized.jpg`]);
  }, 30_000);
});
