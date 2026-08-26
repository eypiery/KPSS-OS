import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema";
import { discoverPeopleCore } from "@/application/social/discovery";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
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

async function setProfile(userId: string, patch: { username?: string; displayName?: string | null }) {
  await withRlsDb(userId, (tx) => updateMySocialProfileCore(tx, userId, patch));
}

/** SOCIAL-S6 §15 — KEŞİF (19-22) + sorgu sayısı (26). */
let dbAvailable = false;
let userA: string;
let userB: string;
let userC: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
  if (dbAvailable) {
    await Promise.all([
      setProfile(userA, { username: "kesif.a" }),
      setProfile(userB, { username: "kesif.b" }),
      setProfile(userC, { username: "kesif.c" }),
    ]);
  }
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

describe("keşif — uygunluk havuzu", () => {
  it("(19) keşif kendisini hariç tutar", async () => {
    if (!dbAvailable) return skipMessage("discovery — excludes self");

    const page = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    expect(page.items.map((i) => i.userId)).not.toContain(userA);
  });

  it("(20) keşif engellenen kullanıcıları hariç tutar (iki yönde de)", async () => {
    if (!dbAvailable) return skipMessage("discovery — excludes blocked users both directions");
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const aView = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    expect(aView.items.map((i) => i.userId)).not.toContain(userB);

    const bView = await withRlsReadDb(userB, (tx) => discoverPeopleCore(tx, userB));
    expect(bView.items.map((i) => i.userId)).not.toContain(userA);
  });

  it("(21) keşif zaten takip edilen kullanıcıları hariç tutar (bekleyen istek dahil)", async () => {
    if (!dbAvailable) return skipMessage("discovery — excludes already-followed and pending users");
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    const page = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    expect(page.items.map((i) => i.userId)).not.toContain(userB);
    // C hâlâ uygun havuzda kalmalı (yalnızca B hariç tutuldu).
    expect(page.items.map((i) => i.userId)).toContain(userC);
  });

  it("(22) keşif deterministiktir — aynı girdiyle tekrarlanan çağrılar aynı sırayı üretir", async () => {
    if (!dbAvailable) return skipMessage("discovery — deterministic ordering");

    // `social_profiles` PAYLAŞILAN bir tablodur (`select_all_authenticated`) —
    // AYNI TEST veritabanına karşı PARALEL çalışan diğer dosyaların kendi
    // `beforeEach` kullanıcıları da havuza girebilir. Belirlenimcilik burada
    // TAM liste eşitliğiyle DEĞİL, YALNIZCA bu testin KENDİ sabit alt-kümesinin
    // (B/C) göreli sırasının iki çağrı arasında DEĞİŞMEDİĞİ ile kanıtlanır —
    // diğer testlerdeki `.toContain()` yaklaşımıyla AYNI dayanıklılık ilkesi.
    const first = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    const second = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));

    const known = new Set([userB, userC]);
    const firstOrder = first.items.filter((i) => known.has(i.userId)).map((i) => i.userId);
    const secondOrder = second.items.filter((i) => known.has(i.userId)).map((i) => i.userId);
    expect(firstOrder).toEqual(secondOrder);
  });

  it("mutual-follow sinyali doğru hesaplanır ve sıralamayı etkiler", async () => {
    if (!dbAvailable) return skipMessage("discovery — mutual-follow signal ranks candidates");
    // A → B (kabul edilir), B → C (kabul edilir) ⇒ C, A'nın 1 mutual bağlantısına sahiptir (B üzerinden).
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userC));

    const page = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    const cItem = page.items.find((i) => i.userId === userC);
    expect(cItem).toBeDefined();
    expect(cItem!.mutualCount).toBe(1);
  });

  it("rastgele sıralama kullanılmaz (ORDER BY random() yok) — sonuçlar mutualCount DESC, username ASC ile tutarlıdır", async () => {
    if (!dbAvailable) return skipMessage("discovery — no random order, stable mutual/username ordering");
    const page = await withRlsReadDb(userA, (tx) => discoverPeopleCore(tx, userA));
    const sorted = [...page.items].sort((a, b) => b.mutualCount - a.mutualCount || a.username.localeCompare(b.username));
    expect(page.items.map((i) => i.userId)).toEqual(sorted.map((i) => i.userId));
  });
});

describe("keşif — sorgu sayısı ve okuma yolu", () => {
  it("(26) keşif sorgusu TEK sorgudur, aday havuzu büyüklüğüyle uygulama-tarafında döngü YOK", async () => {
    if (!dbAvailable) return skipMessage("discovery — constant query count");

    const queryCount = await countQueries(userA, (tx) => discoverPeopleCore(tx, userA));
    expect(queryCount).toBe(1);
  });
});
