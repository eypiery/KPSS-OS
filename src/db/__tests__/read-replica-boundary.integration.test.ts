import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { pgClient, pgReadClient } from "@/db/pg-client";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPostComments, socialPosts } from "@/db/schema/legacy";
import { causeChainIncludes } from "@/application/safe-error";
import { createManualPostCore, getUserPostsCore } from "@/application/social/posts";
import { getHomeFeedCore } from "@/application/social/feed";
import { createCommentCore, getPostCommentsCore } from "@/application/social/comments";
import { followOrRequestCore } from "@/application/social/relationships";
import { getNotificationsCore, getUnreadNotificationCountCore } from "@/application/social/notifications";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * DB-SCALE-A §12 — PRIMARY/READ-REPLICA sınırının kanıtı. Bu dosya
 * bilerek `withRlsReadDb`'yi (server action katmanı DEĞİL) doğrudan
 * `Core` fonksiyonlarıyla çağırır — repodaki HİÇBİR test "use server"
 * kabuğunu (`getAuthenticatedUser()` → `cookies()`) doğrudan çağırmaz
 * (bkz. `account.integration.test.ts`in aynı sınırı belgeleyen notu);
 * action dosyalarındaki `withRlsDb` → `withRlsReadDb` değişikliği bu
 * yüzden kod incelemesiyle (tek satırlık, mekanik, `withRlsDb` ile birebir
 * aynı çağrı şekli) doğrulanır, ayrı bir action-seviyeli test GEREKMEZ.
 */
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

describe("bağlantı sınırı — DATABASE_READ_URL yoksa", () => {
  it("(1) pgReadClient, pgClient İLE AYNI havuza düşer (yeni bir TCP havuzu AÇILMAZ)", () => {
    // TEST ortamında DATABASE_READ_URL tanımlı DEĞİL (bkz. .env.test.local) —
    // §2 "read connection must safely fall back to DATABASE_URL".
    expect(pgReadClient).toBe(pgClient);
  });

  it("(14) tekrarlanan withRlsReadDb çağrıları AYNI havuz nesnesini yeniden kullanır (istek-başı yeni havuz YOK)", async () => {
    if (!dbAvailable) return skipMessage("read-replica boundary — repeated calls reuse the same pool");

    const before = pgReadClient;
    await withRlsReadDb(userA, (tx) => getHomeFeedCore(tx, userA));
    await withRlsReadDb(userA, (tx) => getHomeFeedCore(tx, userA));
    expect(pgReadClient).toBe(before);
  });
});

describe("yazma yolu — withRlsDb (değişmedi)", () => {
  it("(3) writeDb beklenen TEST mutasyonuna hâlâ izin verir", async () => {
    if (!dbAvailable) return skipMessage("write path — writeDb still permits TEST mutation");

    // `createManualPostCore` BİLEREK service-role `db.transaction`la
    // oluşturulur (S2 — `authenticated`in `social_posts`e INSERT policy'si
    // yok); asıl kanıt, `authenticated` altında GERÇEKTEN yazılabilir bir
    // mutasyonun (yorum oluşturma) `withRlsDb` üzerinden hâlâ çalıştığıdır.
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yazma yolu", visibility: "public" }));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yazma yolu hâlâ çalışıyor"));
    expect(comment.id).toBeDefined();

    const [row] = await db.select().from(socialPostComments).where(sql`${socialPostComments.id} = ${comment.id}`);
    expect(row.body).toBe("yazma yolu hâlâ çalışıyor");
  });
});

describe("okuma yolu — withRlsReadDb", () => {
  it("(4) SELECT'e izin verir", async () => {
    if (!dbAvailable) return skipMessage("read path — permits SELECT");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "okunabilir", visibility: "public" }));
    const page = await withRlsReadDb(userA, (tx) => getUserPostsCore(tx, userA, userA));
    expect(page.items).toHaveLength(1);
    expect(page.items[0].caption).toBe("okunabilir");
  });

  it("(5/9) RLS'i korur — A, B'nin ÖZEL gönderisini okuma yolundan GÖREMEZ", async () => {
    if (!dbAvailable) return skipMessage("read path — RLS preserved, cannot read another user's private data");

    const privatePost = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B'nin özel notu", visibility: "private" }));

    const bOwnPage = await withRlsReadDb(userB, (tx) => getUserPostsCore(tx, userB, userB));
    expect(bOwnPage.items.map((p) => p.id)).toContain(privatePost.id);

    const aViewOfB = await withRlsReadDb(userA, (tx) => getUserPostsCore(tx, userA, userB));
    expect(aViewOfB.items.map((p) => p.id)).not.toContain(privatePost.id);

    const aFeed = await withRlsReadDb(userA, (tx) => getHomeFeedCore(tx, userA));
    expect(aFeed.items.map((p) => p.id)).not.toContain(privatePost.id);
  });

  it("(6) INSERT'i REDDEDER (transaction_read_only — RLS'e varmadan)", async () => {
    if (!dbAvailable) return skipMessage("read path — rejects INSERT");

    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) =>
        tx.insert(socialPosts).values({ userId: userA, postType: "manual", caption: "okuma yolundan yazım denemesi", visibility: "public" }),
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction")).toBe(true);
  });

  it("(7) UPDATE'i REDDEDER", async () => {
    if (!dbAvailable) return skipMessage("read path — rejects UPDATE");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "güncellenecek", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) => tx.update(socialPosts).set({ caption: "değiştirildi" }).where(sql`${socialPosts.id} = ${post.id}`));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction")).toBe(true);

    const [unchanged] = await db.select().from(socialPosts).where(sql`${socialPosts.id} = ${post.id}`);
    expect(unchanged.caption).toBe("güncellenecek");
  });

  it("(8) DELETE'i REDDEDER", async () => {
    if (!dbAvailable) return skipMessage("read path — rejects DELETE");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinmeyecek", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsReadDb(userA, (tx) => tx.delete(socialPosts).where(sql`${socialPosts.id} = ${post.id}`));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction")).toBe(true);

    const [stillThere] = await db.select().from(socialPosts).where(sql`${socialPosts.id} = ${post.id}`);
    expect(stillThere).toBeDefined();
  });

  it("(10) akış (feed) davranışı değişmedi", async () => {
    if (!dbAvailable) return skipMessage("read path — feed behavior unchanged");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "akış gönderisi", visibility: "public" }));
    const page = await withRlsReadDb(userA, (tx) => getHomeFeedCore(tx, userA));
    expect(page.items.map((p) => p.caption)).toContain("akış gönderisi");
  });

  it("(11) yorum okuma davranışı değişmedi", async () => {
    if (!dbAvailable) return skipMessage("read path — comments read behavior unchanged");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yorumlanacak", visibility: "public" }));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "güzel gönderi"));

    const page = await withRlsReadDb(userA, (tx) => getPostCommentsCore(tx, post.id));
    expect(page.items).toHaveLength(1);
    expect(page.items[0].body).toBe("güzel gönderi");
  });

  it("(12) bildirim okuma davranışı değişmedi", async () => {
    if (!dbAvailable) return skipMessage("read path — notification read behavior unchanged");

    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));

    const page = await withRlsReadDb(userA, (tx) => getNotificationsCore(tx, userA));
    expect(page.items).toHaveLength(1);
    expect(page.items[0].type).toBe("follow");

    const unread = await withRlsReadDb(userA, (tx) => getUnreadNotificationCountCore(tx, userA));
    expect(unread).toBe(1);
  });
});

/**
 * §13 — "no extra 'which DB?' SQL call per request", feed TEK sorgu kalmalı.
 * S3/S4/S5'in AYNI tekniği: ayrı, `debug` kancalı bağlantı; `withRlsReadDb`'nin
 * KENDİ kurulum adımlarını (claims + role + read-only, 3 ifade) manuel
 * tekrarlar, sayaç YALNIZCA Core çağrısından SONRA sıfırlanır — ölçülen
 * sayı yalnızca Core'un kendi sorgu sayısını yansıtır.
 */
async function countCoreQueriesOverReadPath(viewer: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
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

describe("performans — okuma yolu ekstra sorgu üretmez", () => {
  it("(§13) akış (feed) okuma yolundan da TEK sorgu kalır", async () => {
    if (!dbAvailable) return skipMessage("read path performance — feed stays 1 query");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sorgu sayımı", visibility: "public" }));
    const queryCount = await countCoreQueriesOverReadPath(userA, (tx) => getHomeFeedCore(tx, userA));
    expect(queryCount).toBe(1);
  });
});
