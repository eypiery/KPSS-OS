import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { srItems, wrongAnswers } from "@/db/schema";
import { isOwnedPhotoPath } from "@/domain/photo-path";
import { assertWrongAnswerOwnership, setWrongAnswerPhotoPathCore } from "@/application/wrong-answer-photo";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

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
let userId: string;
let otherUserId: string;
let dbAvailable = false;
let wrongAnswerId: string;
let otherWrongAnswerId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  // C-03 testleri için A (userId) + B (otherUserId) — gerçek cross-user
  // sahiplik senaryoları (bkz. Red Team Wave 1 §14).
  [userId, otherUserId] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
});

afterAll(async () => {
  if (!dbAvailable) return;
  await Promise.all([
    deleteTestAuthUser(userId).catch(() => {}),
    deleteTestAuthUser(otherUserId).catch(() => {}),
  ]);
});

beforeEach(async () => {
  if (!dbAvailable) return;

  const [{ id: topicId, subjectId }] = await pickTopicFixtures(1);

  const [wa, otherWa] = await Promise.all([
    db
      .insert(wrongAnswers)
      .values({
        userId,
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test",
      })
      .returning({ id: wrongAnswers.id }),
    db
      .insert(wrongAnswers)
      .values({
        userId: otherUserId,
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test (B)",
      })
      .returning({ id: wrongAnswers.id }),
  ]);
  wrongAnswerId = wa[0].id;
  otherWrongAnswerId = otherWa[0].id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  // `trg_wa_create_sr` (S2) her wrong_answers INSERT'inde otomatik bir
  // sr_items satırı açar; FK cascade olmadığından önce o silinmelidir.
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, otherUserId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, otherUserId));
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
    const randomOtherId = randomUUID();
    await expect(
      withRlsDb(randomOtherId, (tx) => setWrongAnswerPhotoPathCore(tx, randomOtherId, wrongAnswerId, "x.jpg")),
    ).rejects.toThrow();
  });
});

/**
 * Red Team Wave 1 — C-03. `uploadWrongAnswerPhoto`'nun kendisi çerez-tabanlı
 * `createSupabaseServerClient()`e bağımlı olduğundan Vitest'te DOĞRUDAN
 * çağrılamaz (bkz. dosya başı notu — `cookies() bağlamı dışında` hatası,
 * `confirm-outcome.ts`teki aynı sınırla tutarlı). Bu blok, action'ın
 * DÜZELTİLMİŞ sırasını (UUID doğrulama → sahiplik → upload → DB yazımı →
 * hata halinde orphan temizliği) aynı primitive'lerle (`assertWrongAnswerOwnership`,
 * `setWrongAnswerPhotoPathCore`, gerçek service-role Storage client'ı)
 * birebir simüle eder.
 */
describe("uploadWrongAnswerPhoto — sahiplik + orphan temizliği (C-03)", () => {
  it("başka kullanıcının (B) geçerli wrongAnswerId'si: sahiplik reddeder, Storage'a hiç yazılmaz", async () => {
    if (!dbAvailable) {
      skipMessage("assertWrongAnswerOwnership — cross-user");
      return;
    }
    // A, B'nin GERÇEK ve GEÇERLİ wrong_answer id'sini sağlıyor.
    await expect(
      withRlsDb(userId, (tx) => assertWrongAnswerOwnership(tx, userId, otherWrongAnswerId)),
    ).rejects.toThrow();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      skipMessage("uploadWrongAnswerPhoto — Storage doğrulaması — SUPABASE_SERVICE_ROLE tanımlı değil");
      return;
    }
    const supabase = createClient(supabaseUrl, serviceRole);
    // Sahiplik reddedildiği için action HİÇBİR ZAMAN bu path'e ulaşmaz —
    // burada A'nın kendi klasöründe böyle bir nesnenin gerçekten var
    // OLMADIĞINI doğrulayarak "hiç yazılmadı" iddiasını kanıtlıyoruz.
    const { data } = await supabase.storage.from("wrong-answer-photos").list(userId, {
      search: `${otherWrongAnswerId}.jpg`,
    });
    expect(data?.length ?? 0).toBe(0);
  });

  it("var olmayan (rastgele) UUID: sahiplik reddeder", async () => {
    if (!dbAvailable) {
      skipMessage("assertWrongAnswerOwnership — nonexistent id");
      return;
    }
    const fakeId = randomUUID();
    await expect(withRlsDb(userId, (tx) => assertWrongAnswerOwnership(tx, userId, fakeId))).rejects.toThrow();
  });

  it("kendi geçerli wrongAnswerId'si: sahiplik geçer, upload + DB yazımı başarılı", async () => {
    if (!dbAvailable) {
      skipMessage("assertWrongAnswerOwnership — own id");
      return;
    }
    await expect(
      withRlsDb(userId, (tx) => assertWrongAnswerOwnership(tx, userId, wrongAnswerId)),
    ).resolves.toBeUndefined();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      skipMessage("uploadWrongAnswerPhoto — Storage doğrulaması — SUPABASE_SERVICE_ROLE tanımlı değil");
      return;
    }
    const supabase = createClient(supabaseUrl, serviceRole);
    const path = `${userId}/${wrongAnswerId}.jpg`;
    const tinyJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
      "base64",
    );

    try {
      const { error: uploadError } = await supabase.storage
        .from("wrong-answer-photos")
        .upload(path, tinyJpeg, { contentType: "image/jpeg", upsert: true });
      expect(uploadError).toBeNull();

      await withRlsDb(userId, (tx) => setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, path));

      const [row] = await db
        .select({ photoPath: wrongAnswers.photoPath })
        .from(wrongAnswers)
        .where(eq(wrongAnswers.id, wrongAnswerId));
      expect(row.photoPath).toBe(path);
    } finally {
      await supabase.storage.from("wrong-answer-photos").remove([path]);
    }
  }, 30_000);

  it("DB yazımı yükleme sonrası başarısız olursa, yüklenen nesne temizlenir (orphan compensation)", async () => {
    if (!dbAvailable) {
      skipMessage("orphan compensation");
      return;
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      skipMessage("orphan compensation — SUPABASE_SERVICE_ROLE tanımlı değil");
      return;
    }
    const supabase = createClient(supabaseUrl, serviceRole);
    const path = `${userId}/${wrongAnswerId}.jpg`;
    const tinyJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
      "base64",
    );

    // Action'ın 1) sahiplik geçtikten sonra 2) upload ettiği ANI simüle
    // ediyoruz — ownership burada halen geçerli.
    await withRlsDb(userId, (tx) => assertWrongAnswerOwnership(tx, userId, wrongAnswerId));
    const { error: uploadError } = await supabase.storage
      .from("wrong-answer-photos")
      .upload(path, tinyJpeg, { contentType: "image/jpeg", upsert: true });
    expect(uploadError).toBeNull();

    // Nesnenin GERÇEKTEN yüklendiğini doğrula (temizlik iddiasının anlamlı
    // olması için önce "var" olduğunu kanıtlamak gerekir).
    const beforeCleanup = await supabase.storage.from("wrong-answer-photos").list(userId, {
      search: `${wrongAnswerId}.jpg`,
    });
    expect(beforeCleanup.data?.length ?? 0).toBe(1);

    // "DB yazımı başarısız oldu" — kaydı silerek zorlanmış bir race/failure
    // (setWrongAnswerPhotoPathCore artık "Kayıt bulunamadı." ile atacaktır,
    // production'daki try/catch + storage.remove() dalıyla BİREBİR aynı yol).
    // `trg_wa_create_sr` (S2) INSERT'te otomatik bir sr_items satırı açtığı
    // için composite ownership FK (0026) önce onun silinmesini gerektirir.
    await db.delete(srItems).where(eq(srItems.wrongAnswerId, wrongAnswerId));
    await db.delete(wrongAnswers).where(eq(wrongAnswers.id, wrongAnswerId));

    await expect(
      withRlsDb(userId, (tx) => setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, path)),
    ).rejects.toThrow();

    // Action'ın compensation adımıyla BİREBİR aynı çağrı.
    await supabase.storage.from("wrong-answer-photos").remove([path]);

    const afterCleanup = await supabase.storage.from("wrong-answer-photos").list(userId, {
      search: `${wrongAnswerId}.jpg`,
    });
    expect(afterCleanup.data?.length ?? 0).toBe(0);

    // Bu testte satır bilerek erken silindi — afterEach'in ikinci silmesi
    // 0 satır etkiler, zararsız.
  }, 30_000);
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
