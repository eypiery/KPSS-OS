import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialProfiles } from "@/db/schema/legacy";
import { causeChainIncludes } from "@/application/safe-error";
import { clampLimit } from "@/application/social/pagination";
import { searchSocialProfilesCore } from "@/application/social/discovery";
import { blockUserCore } from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** S3-S5/DB-SCALE-A'nın AYNI tekniği — ayrı, `debug` kancalı bağlantı, `withRlsReadDb`nin kurulum adımlarını (claims+role+read-only) manuel tekrarlar. */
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

/**
 * SOCIAL-S6 §15 — ARAMA (1-11) + sorgu sayısı (23) + okuma yolu (27/28).
 * `searchSocialProfilesCore` her zaman `withRlsReadDb` üzerinden çağrılır —
 * bu, (27) "read path uses read-capable DB" gereksinimini HER testte
 * dolaylı olarak kanıtlar (ayrı bir "read path kullanıyor mu" testi yerine).
 */
let dbAvailable = false;

async function setProfile(userId: string, patch: { username?: string; displayName?: string | null }) {
  await withRlsDb(userId, (tx) => updateMySocialProfileCore(tx, userId, patch));
}

describe("arama — temel eşleşme", () => {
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

  it("(1) kullanıcı adına göre arama çalışır", async () => {
    if (!dbAvailable) return skipMessage("search — username match");
    await setProfile(userB, { username: "aramaci.kullanici" });

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "aramaci"));
    expect(page.items.map((i) => i.userId)).toContain(userB);
  });

  it("(2) görünen ada göre arama çalışır", async () => {
    if (!dbAvailable) return skipMessage("search — display name match");
    await setProfile(userB, { username: "farkli.kadi", displayName: "Zeynep Yıldız" });

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "Zeynep"));
    expect(page.items.map((i) => i.userId)).toContain(userB);
  });

  it("(3) büyük/küçük harf doğru işlenir (case-insensitive)", async () => {
    if (!dbAvailable) return skipMessage("search — case-insensitive");
    await setProfile(userB, { username: "kucukharf.testi", displayName: "Büyük Harf" });

    const byUsernameUpper = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "KUCUKHARF"));
    expect(byUsernameUpper.items.map((i) => i.userId)).toContain(userB);

    const byDisplayNameLower = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "büyük"));
    expect(byDisplayNameLower.items.map((i) => i.userId)).toContain(userB);
  });

  it("(4) boş/çok kısa sorgu reddedilir", async () => {
    if (!dbAvailable) return skipMessage("search — empty/too-short query rejected");

    await expect(withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, ""))).rejects.toThrow();
    await expect(withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "  "))).rejects.toThrow();
    await expect(withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "a"))).rejects.toThrow();
  });

  it("(5) üst sorgu uzunluğu sınırı zorlanır", async () => {
    if (!dbAvailable) return skipMessage("search — max query length enforced");

    await expect(withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "a".repeat(51)))).rejects.toThrow();
  });

  it("(6) sonuç limiti en fazla 50 ile sınırlıdır", async () => {
    if (!dbAvailable) return skipMessage("search — result limit capped at 50");

    // `clampLimit` (paylaşılan, S3'ten beri her sayfalamalı Core'da kullanılan
    // AYNI fonksiyon) 10000 istense bile 50'ye sabitler — 51+ GERÇEK eşleşen
    // `auth.users` satırı oluşturmak (her sonuç satırı `social_profiles`
    // aracılığıyla 1:1 bir gerçek kullanıcıya FK'lidir, S5'in bildirim
    // fixture'larındaki gibi ucuza çoğaltılamaz) bu tek gerçeği kanıtlamak
    // için orantısız bir maliyet olurdu; doğrudan sınır kontrolü yeterlidir.
    expect(clampLimit(10_000)).toBe(50);

    await setProfile(userB, { username: "limit.testi" });
    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "limit.testi", { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(7) e-posta hiçbir zaman sızmaz", async () => {
    if (!dbAvailable) return skipMessage("search — no email leakage");
    await setProfile(userB, { username: "eposta.sizmaz" });

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "eposta.sizmaz"));
    const hit = page.items.find((i) => i.userId === userB);
    expect(hit).toBeDefined();
    expect(hit).not.toHaveProperty("email");
  });

  it("(8) yalnızca beklenen alanlar döner (internal/hassas alan yok)", async () => {
    if (!dbAvailable) return skipMessage("search — no internal fields");
    await setProfile(userB, { username: "alan.testi" });

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "alan.testi"));
    const hit = page.items.find((i) => i.userId === userB)!;
    expect(Object.keys(hit).sort()).toEqual(["avatarUrl", "displayName", "userId", "username"].sort());
  });
});

describe("arama — engelleme gizliliği", () => {
  let userA: string;
  let userB: string;
  let userC: string;

  beforeEach(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
    if (dbAvailable) {
      await Promise.all([
        setProfile(userA, { username: "engel.a" }),
        setProfile(userB, { username: "engel.b" }),
        setProfile(userC, { username: "engel.c" }),
      ]);
    }
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
  });

  it("(9) A, B'yi engellerse B, A'nın arama sonuçlarında görünmez", async () => {
    if (!dbAvailable) return skipMessage("search — blocked A→B hidden from A's results");
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "engel."));
    expect(page.items.map((i) => i.userId)).not.toContain(userB);
  });

  it("(10) A, B'yi engellerse A, B'nin arama sonuçlarında görünmez (ters yön)", async () => {
    if (!dbAvailable) return skipMessage("search — blocked B→A hidden from B's results");
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const page = await withRlsReadDb(userB, (tx) => searchSocialProfilesCore(tx, userB, "engel."));
    expect(page.items.map((i) => i.userId)).not.toContain(userA);
  });

  it("(11) ilgisiz kullanıcı engellemeden etkilenmez", async () => {
    if (!dbAvailable) return skipMessage("search — unrelated user unaffected");
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const page = await withRlsReadDb(userA, (tx) => searchSocialProfilesCore(tx, userA, "engel."));
    expect(page.items.map((i) => i.userId)).toContain(userC);
  });
});

describe("arama — sorgu sayısı ve okuma-yolu koruması", () => {
  let userA: string;
  let userB: string;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
    if (dbAvailable) await setProfile(userB, { username: "sorgu.sayaci" });
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await Promise.all([userA, userB].map((id) => deleteTestAuthUser(id).catch(() => {})));
  });

  it("(23) arama TEK sorgudur, sonuç sayısıyla ölçeklenmez", async () => {
    if (!dbAvailable) return skipMessage("search — constant query count");

    const queryCount = await countQueries(userA, (tx) => searchSocialProfilesCore(tx, userA, "sorgu.sayaci"));
    expect(queryCount).toBe(1);
  });

  it("(28) okuma yolundan social_profiles'e INSERT denemesi reddedilir", async () => {
    if (!dbAvailable) return skipMessage("search read path — INSERT still rejected under withRlsReadDb");

    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) =>
        tx.insert(socialProfiles).values({ userId: userA, username: "okuma.yolu.denemesi" }),
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction")).toBe(true);
  });
});
