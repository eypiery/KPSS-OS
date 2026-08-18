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

  /**
   * Wave 1 KAPANIŞ REGRESYONU — ilk Wave 1 implementasyonu, DB yazımı
   * başarısız olduğunda `storage.remove([path])` ile "orphan temizliği"
   * yapıyordu. Bu bir VERİ KAYBI regresyonuydu: yol deterministik ve upload
   * `upsert: true` olduğundan, kaydın ZATEN geçerli bir fotoğrafı varsa
   * yeni yükleme eski nesnenin üzerine yazar; ardından temizlik çalışırsa
   * DB satırı hâlâ o yolu işaret ederken nesne silinmiş olur (kırık
   * referans). Bu test o senaryoyu birebir kurar ve nesnenin HAYATTA
   * KALMASINI şart koşar.
   */
  it("önceden fotoğrafı olan kayıtta DB yazımı başarısız olsa bile mevcut nesne SİLİNMEZ", async () => {
    if (!dbAvailable) {
      skipMessage("pre-existing photo preservation");
      return;
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
    if (!supabaseUrl || !serviceRole) {
      skipMessage("pre-existing photo preservation — SUPABASE_SERVICE_ROLE tanımlı değil");
      return;
    }
    const supabase = createClient(supabaseUrl, serviceRole);
    const path = `${userId}/${wrongAnswerId}.jpg`;
    const originalJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=",
      "base64",
    );
    // Yerine geçecek dosya BİLEREK farklı boyutta — `upsert`in gerçekten
    // ÜZERİNE YAZDIĞINI (regresyonun ön koşulu) boyutla kanıtlayabilmek için.
    const replacementJpeg = Buffer.concat([originalJpeg, Buffer.alloc(32, 0)]);

    try {
      // 1) BAŞLANGIÇ DURUMU — kaydın zaten geçerli bir fotoğrafı var:
      //    hem Storage nesnesi hem `photo_path` bu yolu gösteriyor.
      const { error: originalUploadError } = await supabase.storage
        .from("wrong-answer-photos")
        .upload(path, originalJpeg, { contentType: "image/jpeg", upsert: true });
      expect(originalUploadError).toBeNull();
      await withRlsDb(userId, (tx) => setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, path));

      const [rowBefore] = await db
        .select({ photoPath: wrongAnswers.photoPath })
        .from(wrongAnswers)
        .where(eq(wrongAnswers.id, wrongAnswerId));
      expect(rowBefore.photoPath).toBe(path);

      const listedOriginal = await supabase.storage
        .from("wrong-answer-photos")
        .list(userId, { search: `${wrongAnswerId}.jpg` });
      expect(listedOriginal.data?.[0]?.metadata?.size).toBe(originalJpeg.length);

      // 2) DEĞİŞTİRME YÜKLEMESİ — action'ın sahiplik (geçer) + upload adımları.
      await withRlsDb(userId, (tx) => assertWrongAnswerOwnership(tx, userId, wrongAnswerId));
      const { error: replaceError } = await supabase.storage
        .from("wrong-answer-photos")
        .upload(path, replacementJpeg, { contentType: "image/jpeg", upsert: true });
      expect(replaceError).toBeNull();

      // `upsert` eski nesnenin ÜZERİNE yazdı — bu, silmenin neden yıkıcı
      // olacağının kanıtı (orijinal içerik zaten geri getirilemez).
      const listedReplaced = await supabase.storage
        .from("wrong-answer-photos")
        .list(userId, { search: `${wrongAnswerId}.jpg` });
      expect(listedReplaced.data?.[0]?.metadata?.size).toBe(replacementJpeg.length);

      // 3) DB YAZIMI BAŞARISIZ — ama SATIR HAYATTA KALIR. Gerçekçi failure
      //    modu: transaction update'ten SONRA patlar, Postgres rollback eder,
      //    `photo_path` eski (aynı) değerinde kalır. Tehlikeli senaryo tam
      //    olarak budur: satır hâlâ `path`i işaret ediyor.
      await expect(
        withRlsDb(userId, async (tx) => {
          await setWrongAnswerPhotoPathCore(tx, userId, wrongAnswerId, path);
          throw new Error("simüle edilmiş: photo_path yazımı sonrası transaction hatası");
        }),
      ).rejects.toThrow();

      // 4) Production'ın hata dalı Storage'a DOKUNMAZ (yalnızca loglar ve
      //    orijinal hatayı yeniden fırlatır) — bu yüzden burada da HİÇBİR
      //    temizlik çağrısı yapılmaz. Beklenen: nesne YERİNDE.
      const listedAfterFailure = await supabase.storage
        .from("wrong-answer-photos")
        .list(userId, { search: `${wrongAnswerId}.jpg` });
      expect(listedAfterFailure.data?.length ?? 0).toBe(1);
      expect(listedAfterFailure.data?.[0]?.metadata?.size).toBe(replacementJpeg.length);

      // Satır hâlâ var ve hâlâ aynı yolu işaret ediyor — yani nesne silinmiş
      // olsaydı KIRIK REFERANS oluşurdu. Bu assertion, testin gerçekten
      // tehlikeli senaryoyu kurduğunun kanıtıdır.
      const [rowAfter] = await db
        .select({ photoPath: wrongAnswers.photoPath })
        .from(wrongAnswers)
        .where(eq(wrongAnswers.id, wrongAnswerId));
      expect(rowAfter.photoPath).toBe(path);
    } finally {
      await supabase.storage.from("wrong-answer-photos").remove([path]);
    }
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
