import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { causeChainIncludes } from "@/application/safe-error";
import { blockUserCore, followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore, getUserPostsCore } from "@/application/social/posts";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S2.1 §6 — Block Privacy Helper Hardening doğrulaması. Migration
 * 0039'un keyfi-çift `social_has_block(user_a, user_b)`'si, `authenticated`
 * bir kullanıcının KENDİSİYLE ilgisi olmayan iki taraf arasındaki engelleme
 * durumunu RPC ile sorgulayabilmesine izin veriyordu. Migration 0040 bunu
 * caller-bound `social_has_block_with_current_user(other_user)` ile
 * değiştirdi — "kendisi" her zaman `auth.uid()`den gelir, parametre olarak
 * ASLA kabul edilmez; bu yüzden "userB ↔ userC?" sorusu artık fonksiyon
 * imzasında bile İFADE EDİLEMEZ.
 */
let dbAvailable = false;
let userA: string;
let userB: string;
let userC: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

async function callHelper(actorUserId: string, otherUser: string): Promise<boolean> {
  const [row] = await withRlsDb(actorUserId, (tx) =>
    tx.execute<{ result: boolean }>(sql`select public.social_has_block_with_current_user(${otherUser}::uuid) as result`),
  );
  return row.result;
}

describe("social posts — engelleme gizliliği (helper hardening)", () => {
  it("(1-4) A, B'yi engeller: B A'nın gönderisini göremez, A B'ninkini göremez, engelleme satırı B'den gizli kalır", async () => {
    if (!dbAvailable) return skipMessage("block privacy — bidirectional post hiding + incoming block hidden");

    const postByA = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    const postByB = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    const pageAsB = await withRlsDb(userB, (tx) => getUserPostsCore(tx, userB, userA));
    expect(pageAsB.items.map((p) => p.id)).not.toContain(postByA.id); // (2)

    const pageAsA = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userB));
    expect(pageAsA.items.map((p) => p.id)).not.toContain(postByB.id); // (3)

    const seenByB = await withRlsDb(userB, (tx) =>
      tx.execute<{ blocker_user_id: string }>(sql`select blocker_user_id from social_blocks where blocker_user_id = ${userA}::uuid`),
    );
    expect(seenByB).toHaveLength(0); // (4) — S1'in aynı garantisi, regresyon yok
  });

  it("(5) A, doğrudan yardımcıyı çağırıp yalnızca KENDİ A↔B durumunu öğrenebilir", async () => {
    if (!dbAvailable) return skipMessage("block privacy — caller can learn own relation only");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    expect(await callHelper(userA, userB)).toBe(true);
    expect(await callHelper(userA, userC)).toBe(false);
  });

  it("(6) C, yardımcıyı A ile çağırarak A↔B'yi ÖĞRENEMEZ — fonksiyon yalnızca çağıranın KENDİ ilişkisini cevaplar", async () => {
    if (!dbAvailable) return skipMessage("block privacy — C cannot discover A<->B via helper");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    // C, "A ile aramda engelleme var mı?" diye sorabilir (kendi sorusu) — ki
    // bu FALSE'dur (C hiç karışmıyor); "A ile B arasında ne var?" sorusunu
    // İMZADA hiç SORAMAZ (parametre olarak yalnızca TEK bir taraf verilebilir,
    // o taraf da her zaman auth.uid()'e karşı değerlendirilir).
    expect(await callHelper(userC, userA)).toBe(false);
    expect(await callHelper(userC, userB)).toBe(false);
  });

  it("(7) A, yardımcıyı çağırarak B↔C'yi ÖĞRENEMEZ", async () => {
    if (!dbAvailable) return skipMessage("block privacy — A cannot discover B<->C via helper");

    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userC));

    // A'nın sorabileceği TEK soru "A ile B/C arasında ne var" — B↔C'nin
    // kendisi asla parametreleştirilemez (fonksiyon iki keyfi taraf almaz).
    expect(await callHelper(userA, userB)).toBe(false);
    expect(await callHelper(userA, userC)).toBe(false);
  });

  it("(8/9) anon rolü yardımcıyı hiç ÇALIŞTIRAMAZ (EXECUTE grant'ı yok) — kimliksiz çağrı engelleme durumunu sızdırmaz", async () => {
    if (!dbAvailable) return skipMessage("block privacy — anon cannot execute helper");

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    let caught: unknown;
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`set local role anon`);
        return tx.execute(sql`select public.social_has_block_with_current_user(${userB}::uuid)`);
      });
    } catch (err) {
      caught = err;
    }
    expect(caught, "anon rolünün fonksiyonu çalıştırması reddedilmeliydi").toBeDefined();
    expect(causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(9b) authenticated bağlamında auth.uid() NULL ise yardımcı fail-closed (true) döner", async () => {
    if (!dbAvailable) return skipMessage("block privacy — fail-closed when auth.uid() is null");

    const [row] = await db.transaction(async (tx) => {
      await tx.execute(sql`set local role authenticated`); // request.jwt.claims BİLEREK set edilmez
      return tx.execute<{ result: boolean }>(sql`select public.social_has_block_with_current_user(${userB}::uuid) as result`);
    });
    expect(row.result).toBe(true);
  });

  it("(10/11) engelleme yokken public/followers/private davranışı değişmedi (regresyon)", async () => {
    if (!dbAvailable) return skipMessage("block privacy — unaffected visibility regression");

    const publicPost = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "herkese açık", visibility: "public" }));
    const followersPost = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "takipçilere", visibility: "followers" }));
    const privatePost = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli", visibility: "private" }));

    const beforeFollow = await withRlsDb(userB, (tx) => getUserPostsCore(tx, userB, userA));
    const idsBefore = beforeFollow.items.map((p) => p.id);
    expect(idsBefore).toContain(publicPost.id);
    expect(idsBefore).not.toContain(followersPost.id);
    expect(idsBefore).not.toContain(privatePost.id);

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const afterFollow = await withRlsDb(userB, (tx) => getUserPostsCore(tx, userB, userA));
    const idsAfter = afterFollow.items.map((p) => p.id);
    expect(idsAfter).toContain(publicPost.id);
    expect(idsAfter).toContain(followersPost.id);
    expect(idsAfter).not.toContain(privatePost.id);
  });

  it("(12) doğrudan RPC probu, üçüncü taraf engelleme graf verisini ifşa edemez — fonksiyon imzası bunu yapısal olarak imkânsız kılar", async () => {
    if (!dbAvailable) return skipMessage("block privacy — direct RPC probe cannot expose third-party graph");

    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userC));

    // C, KENDİ engellendiği bilgisini (B tarafından) doğrudan sorgulayabilir
    // (bu zaten kendi bilgisidir — meşru) ama A'nın bunu B/C'yi hedefleyerek
    // ÖĞRENMESİNİN hiçbir yolu yoktur (fonksiyon imzası ikinci bir "hedef
    // taraf" parametresi almaz, yalnızca auth.uid() + tek other_user alır).
    expect(await callHelper(userC, userB)).toBe(true);
    expect(await callHelper(userA, userB)).toBe(false);
    expect(await callHelper(userA, userC)).toBe(false);
  });
});
