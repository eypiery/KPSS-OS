import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { socialProfiles } from "@/db/schema/legacy";
import {
  getMySocialProfileCore,
  getSocialProfileByUsernameCore,
  updateMySocialProfileCore,
} from "@/application/social/profile";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S1 §20 — Profile test grubu (test 1-9, 27, 29). Her test dosyası
 * (bu proje genelindeki desen) kendi gerçek `auth.users` satırlarını
 * `createTestAuthUser`/`deleteTestAuthUser` ile oluşturur/siler — leftover
 * hedefi 0.
 */
let dbAvailable = false;
let userA: string;
let userB: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterEach(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userA).catch(() => {});
  await deleteTestAuthUser(userB).catch(() => {});
});

describe("social profile — CRUD + validation", () => {
  it("(1) kullanıcı kendi sosyal profilini güncelleyebilir", async () => {
    if (!dbAvailable) return skipMessage("social profile — kendi profilini güncelleme");

    const updated = await withRlsDb(userA, (tx) =>
      updateMySocialProfileCore(tx, userA, {
        username: "eyup.ensar_34",
        displayName: "Eyüp Ensar",
        bio: "KPSS hazırlığı sürüyor.",
        accountVisibility: "private",
      }),
    );

    expect(updated.username).toBe("eyup.ensar_34");
    expect(updated.displayName).toBe("Eyüp Ensar");
    expect(updated.bio).toBe("KPSS hazırlığı sürüyor.");
    expect(updated.accountVisibility).toBe("private");
  });

  it("(3) kullanıcı adı normalize edilir (trim + küçük harf) ve kanonik biçimde saklanır", async () => {
    if (!dbAvailable) return skipMessage("social profile — username normalize");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "  Eyup.Ensar  " }));

    const [row] = await db.select({ username: socialProfiles.username }).from(socialProfiles).where(eq(socialProfiles.userId, userA));
    expect(row.username).toBe("eyup.ensar");
  });

  it("(4) kullanıcı adı büyük/küçük harften bağımsız (case-insensitive) benzersizdir", async () => {
    if (!dbAvailable) return skipMessage("social profile — case-insensitive uniqueness");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "AyniIsim" }));

    // Karışık büyük/küçük harfle girilse bile normalize edilip AYNI kanonik
    // satırla çakışır (uygulama her zaman `normalizeUsername` ile küçük
    // harfe çevirip yazar — DB'de ayrıca bir `lower()` functional index'e
    // gerek kalmaz, bkz. schema/social/profile.ts dosya-üstü yorumu).
    await expect(
      withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { username: "AYNIISIM" })),
    ).rejects.toThrow(/zaten kullanılıyor/);
  });

  it("(5) eşzamanlı iki farklı kullanıcının AYNI kullanıcı adını istemesi yalnızca birine başarı verir", async () => {
    if (!dbAvailable) return skipMessage("social profile — concurrent duplicate claim");

    const [resultA, resultB] = await Promise.allSettled([
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "yaris.kullanici" })),
      withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { username: "yaris.kullanici" })),
    ]);

    const outcomes = [resultA.status, resultB.status];
    expect(outcomes.filter((s) => s === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((s) => s === "rejected")).toHaveLength(1);

    const rejected = resultA.status === "rejected" ? resultA : (resultB as PromiseRejectedResult);
    expect(String((rejected as PromiseRejectedResult).reason)).toMatch(/zaten kullanılıyor/);
  });

  it("(6) rezerve edilmiş kullanıcı adı reddedilir", async () => {
    if (!dbAvailable) return skipMessage("social profile — reserved username");

    await expect(withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "admin" }))).rejects.toThrow(
      /kullanılamaz/,
    );
  });

  it("(7) geçersiz biçimli kullanıcı adı reddedilir (karakter seti/uzunluk)", async () => {
    if (!dbAvailable) return skipMessage("social profile — invalid username");

    await expect(
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "ab" })),
    ).rejects.toThrow(/karakter/);
    await expect(
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "geçersiz kullanıcı" })),
    ).rejects.toThrow(/küçük harf/);
  });

  it("(8) displayName/bio sınırları zorlanır", async () => {
    if (!dbAvailable) return skipMessage("social profile — displayName/bio limits");

    await expect(
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { displayName: "" })),
    ).rejects.toThrow(/Görünen ad/);
    await expect(
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { displayName: "a".repeat(51) })),
    ).rejects.toThrow(/Görünen ad/);
    await expect(
      withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { bio: "a".repeat(161) })),
    ).rejects.toThrow(/Biyografi/);
  });

  it("(9) sosyal profil okuması email/internal alan sızdırmaz — dönen tip yalnızca beklenen anahtarları taşır", async () => {
    if (!dbAvailable) return skipMessage("social profile — no sensitive leakage");

    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { username: "gizlilik.testi" }));
    const profile = await withRlsDb(userA, (tx) => getMySocialProfileCore(tx, userA));

    expect(Object.keys(profile).sort()).toEqual(
      [
        "accountVisibility",
        "avatarUrl",
        "bio",
        "createdAt",
        "displayName",
        "followersCount",
        "followingCount",
        "userId",
        "username",
      ].sort(),
    );
    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("keRole");

    const byUsername = await withRlsDb(userB, (tx) => getSocialProfileByUsernameCore(tx, userB, "Gizlilik.Testi"));
    expect(byUsername.userId).toBe(userA);
    expect(byUsername).not.toHaveProperty("email");
  });

  it("(27/29) kullanıcı A, kullanıcı B'nin profilini doğrudan UPDATE edemez (RLS)", async () => {
    if (!dbAvailable) return skipMessage("social profile RLS — cross-user UPDATE");

    const updated = await withRlsDb(userA, (tx) =>
      tx.update(socialProfiles).set({ displayName: "Ele Geçirilmiş" }).where(eq(socialProfiles.userId, userB)).returning(),
    );
    expect(updated).toHaveLength(0);

    const [row] = await db.select({ displayName: socialProfiles.displayName }).from(socialProfiles).where(eq(socialProfiles.userId, userB));
    expect(row.displayName).toBeNull();
  });
});
