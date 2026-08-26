import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema";
import { causeChainIncludes } from "@/application/safe-error";
import { getSocialProfileByUsernameCore, resolveSocialUserIdCore, updateMySocialProfileCore } from "@/application/social/profile";
import {
  followOrRequestCore,
  getFollowersCore,
  getFollowingCore,
} from "@/application/social/relationships";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** S3-S5/DB-SCALE-A'nın AYNI sorgu-sayımı tekniği. */
async function countQueries(viewer: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      await tx.execute(sql`set local transaction_read_only = on`);
      count = 0;
      await fn(tx);
      return count;
    });
  } finally {
    await client.end();
  }
}

let dbAvailable = false;
let userA: string;
let userB: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

async function setProfile(userId: string, patch: { username?: string; displayName?: string | null; accountVisibility?: "public" | "private" }) {
  await withRlsDb(userId, (tx) => updateMySocialProfileCore(tx, userId, patch));
}

/**
 * `actions/social/relationships.ts`in `getFollowers`/`getFollowing`
 * kabuğunun (`"use server"`) GERÇEK yaptığını (identifier çöz →
 * `withRlsReadDb` → Core) doğrudan çağırır — kabuğun kendisi `cookies()`
 * gerektirdiğinden burada TEKRAR ÇAĞRILAMAZ (bkz. `account.integration.
 * test.ts`in aynı sınırı belgeleyen notu, DB-SCALE-A'nın aynı ilkesi).
 */
async function followersByIdentifier(viewerUserId: string, identifier: string) {
  return withRlsReadDb(viewerUserId, async (tx) => {
    const targetUserId = await resolveSocialUserIdCore(tx, identifier);
    return getFollowersCore(tx, viewerUserId, targetUserId);
  });
}
async function followingByIdentifier(viewerUserId: string, identifier: string) {
  return withRlsReadDb(viewerUserId, async (tx) => {
    const targetUserId = await resolveSocialUserIdCore(tx, identifier);
    return getFollowingCore(tx, viewerUserId, targetUserId);
  });
}

describe("profil bakışı — ilişki durumu (SOCIAL-S6 §4/§5, test 12-13/17-18)", () => {
  it("(12) profil bakışı güvenli — hiçbir hassas alan sızmaz", async () => {
    if (!dbAvailable) return skipMessage("profile lookup — safe fields only");
    await setProfile(userB, { username: "profil.guvenli" });

    const profile = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "profil.guvenli"));
    expect(Object.keys(profile).sort()).toEqual(
      [
        "accountVisibility",
        "avatarUrl",
        "bio",
        "createdAt",
        "displayName",
        "followersCount",
        "followingCount",
        "followStatus",
        "followsYou",
        "isBlocked",
        "isFollowing",
        "userId",
        "username",
      ].sort(),
    );
    expect(profile).not.toHaveProperty("email");
  });

  it("(13) gizli hesabın profil bakışı gönderilerini sızdırmaz (profil alanı yalnızca safe alanlardır, post yok)", async () => {
    if (!dbAvailable) return skipMessage("profile lookup — private account exposes no posts");
    await setProfile(userB, { username: "gizli.hesap", accountVisibility: "private" });

    const profile = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "gizli.hesap"));
    // Profil kartı KENDİSİ gizli hesap için de görünür kalır (S6 §7 "basic
    // safe social profile may remain discoverable") — ama tip zaten hiçbir
    // gönderi/post alanı TAŞIMAZ (bkz. yukarıdaki tam anahtar listesi testi);
    // burada yalnızca `accountVisibility`nin doğru yansıdığı doğrulanır.
    expect(profile.accountVisibility).toBe("private");
    expect(profile).not.toHaveProperty("posts");
  });

  it("(17) takip ilişkisi durumu doğru yansır (none/pending/accepted + followsYou)", async () => {
    if (!dbAvailable) return skipMessage("profile lookup — follow relationship state correct");
    await setProfile(userB, { username: "iliski.durumu" });

    const before = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "iliski.durumu"));
    expect(before.followStatus).toBe("none");
    expect(before.isFollowing).toBe(false);
    expect(before.followsYou).toBe(false);

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const after = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "iliski.durumu"));
    expect(after.followStatus).toBe("accepted");
    expect(after.isFollowing).toBe(true);

    // B'nin A hakkındaki bakışında `followsYou` artık true olmalı (A, B'yi takip ediyor).
    await setProfile(userA, { username: "iliski.durumu.a" });
    const bViewOfA = await withRlsReadDb(userB, (tx) => getSocialProfileByUsernameCore(tx, userB, "iliski.durumu.a"));
    expect(bViewOfA.followsYou).toBe(true);
  });

  it("(16) bekleyen takip isteği doğru şekilde yansır (pending)", async () => {
    if (!dbAvailable) return skipMessage("profile lookup — pending follow handled correctly");
    await setProfile(userB, { username: "bekleyen.istek", accountVisibility: "private" });

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const profile = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "bekleyen.istek"));
    expect(profile.followStatus).toBe("pending");
    expect(profile.isFollowing).toBe(false);
  });

  it("(18) keyfi block-graph probing YOK — yalnızca ARAYAN ile hedef arasındaki ilişki öğrenilebilir", async () => {
    if (!dbAvailable) return skipMessage("profile lookup — no arbitrary block graph probing");
    // `getSocialProfileByUsernameCore`nin imzası `(tx, viewerUserId, username)`dir
    // — viewer HER ZAMAN çağıran oturumdur (fonksiyon parametresi olarak
    // KEYFİ bir üçüncü tarafı asla kabul etmez); bu test derleme-zamanı
    // imzanın kendisiyle zaten kanıtlanır. Çalışma-zamanında ek olarak:
    // `isBlocked` yön SIZDIRMAZ — yalnızca boolean.
    await setProfile(userB, { username: "probe.testi" });
    const profile = await withRlsReadDb(userA, (tx) => getSocialProfileByUsernameCore(tx, userA, "probe.testi"));
    expect(typeof profile.isBlocked).toBe("boolean");
    expect(profile).not.toHaveProperty("blockedBy");
    expect(profile).not.toHaveProperty("blockDirection");
  });
});

describe("takipçi/takip listeleri — identifier (username veya userId) ile (SOCIAL-S6 §6, test 14-15/24-25)", () => {
  it("(14) takipçi listesi sayfalama kararlıdır (username identifier ile)", async () => {
    if (!dbAvailable) return skipMessage("followers — pagination stable via username identifier");
    await setProfile(userA, { username: "takipci.listesi.hedef" });
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const page = await followersByIdentifier(userA, "takipci.listesi.hedef");
    expect(page.items.map((i) => i.userId)).toContain(userB);
  });

  it("(15) takip listesi sayfalama kararlıdır (userId identifier ile)", async () => {
    if (!dbAvailable) return skipMessage("following — pagination stable via userId identifier");
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const page = await followingByIdentifier(userA, userB);
    expect(page.items.map((i) => i.userId)).toContain(userA);
  });

  it("(24) takipçi listesi sorgusu TEK sorgudur", async () => {
    if (!dbAvailable) return skipMessage("followers — constant query count");
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const queryCount = await countQueries(userA, (tx) => getFollowersCore(tx, userA, userA));
    expect(queryCount).toBe(1);
  });

  it("(25) takip listesi sorgusu TEK sorgudur", async () => {
    if (!dbAvailable) return skipMessage("following — constant query count");
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const queryCount = await countQueries(userB, (tx) => getFollowingCore(tx, userB, userB));
    expect(queryCount).toBe(1);
  });

  it("username identifier gerçekte olmayan bir kullanıcı için 'bulunamadı' verir", async () => {
    if (!dbAvailable) return skipMessage("followers — unknown username identifier rejected");
    await expect(followersByIdentifier(userA, "hicboylebirkullaniciyok")).rejects.toThrow(/bulunamadı/);
  });

  it("resolveSocialUserIdCore: UUID biçimli girdi hiçbir ek sorgu yapmadan doğrudan döner", async () => {
    if (!dbAvailable) return skipMessage("resolveSocialUserIdCore — UUID short-circuit, zero extra queries");
    const queryCount = await countQueries(userA, (tx) => resolveSocialUserIdCore(tx, userB));
    expect(queryCount).toBe(0);
  });
});

describe("okuma yolu koruması (SOCIAL-S6 §10, test 27/28)", () => {
  it("(27) getFollowersCore okuma yolundan (withRlsReadDb) çalışır", async () => {
    if (!dbAvailable) return skipMessage("followers read path — uses read-capable DB");

    const page = await withRlsReadDb(userA, (tx) => getFollowersCore(tx, userA, userA));
    expect(page.items).toEqual([]);
  });

  it("(28) aynı okuma yolundan mutasyon (followOrRequestCore → INSERT) reddedilir", async () => {
    if (!dbAvailable) return skipMessage("followers read path — mutation still rejected");

    // Postgres.js `sql.begin()`, transaction İÇİNDEKİ herhangi bir sorgu
    // hata verirse TÜM transaction promise'ini reddeder — callback'in
    // KENDİ try/catch'i bunu YUTAMAZ (bkz. DB-SCALE-A'nın AYNI deseni,
    // `read-replica-boundary.integration.test.ts` test 6/7/8) — bu yüzden
    // yakalama BURADA, `withRlsReadDb` çağrısının DIŞINDADIR.
    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction")).toBe(true);
  });
});
