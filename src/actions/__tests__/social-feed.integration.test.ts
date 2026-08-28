import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { acceptFollowRequestCore, blockUserCore, followOrRequestCore, unblockUserCore, unfollowOrCancelCore } from "@/application/social/relationships";
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { getHomeFeedCore } from "@/application/social/feed";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S3 §18 — home feed (following timeline). `getHomeFeedCore` her
 * zaman `withRlsDb(actor, ...)` altında çağrılır — RLS'in `select_visible`
 * politikası (S2/S2.1) zaten burada da geçerlidir, testler bunu YENİDEN
 * uygulamaz, yalnızca doğru ADAY KÜMENİN (kendi + accepted-takip edilen
 * private-olmayan) oluştuğunu doğrular.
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

async function feedIds(viewer: string, opts: { cursor?: string; limit?: number } = {}) {
  const page = await withRlsDb(viewer, (tx) => getHomeFeedCore(tx, viewer, opts));
  return page;
}

/**
 * §19 — sorgu sayısının POST SAYISIYLA ÖLÇEKLENMEDİĞİNİ kanıtlar. Paylaşılan
 * `pgClient`/`db` singleton'ına dokunmadan, YALNIZCA bu ölçüm için ayrı,
 * `debug` kancalı bir bağlantı açar (kalıcı/gürültülü bir log YOK — bağlantı
 * test sonunda kapatılır).
 */
async function countQueriesForFeed(viewer: string): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, {
    prepare: false,
    debug: () => {
      count++;
    },
  });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0; // yalnızca kurulumdan SONRAKİ (gerçek akış) sorguları say
      await getHomeFeedCore(tx, viewer, {});
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("home feed — içerik dahil etme", () => {
  it("(1) kendi gönderisi kendi akışında görünür", async () => {
    if (!dbAvailable) return skipMessage("feed — own post appears");

    const own = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    const page = await feedIds(userA);
    expect(page.items.map((p) => p.id)).toContain(own.id);
  });

  it("(2/6) accepted takip edilen public-hesap yazarının public gönderisi görünür", async () => {
    if (!dbAvailable) return skipMessage("feed — accepted follow public post appears");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    const page = await feedIds(userA);
    expect(page.items.map((p) => p.id)).toContain(post.id);
  });

  it("(3) takip edilmeyen kullanıcının gönderisi akışta YOK (globalde görünür olsa bile)", async () => {
    if (!dbAvailable) return skipMessage("feed — non-followed user absent even if globally public");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "takip edilmiyorum", visibility: "public" }));
    const page = await feedIds(userA);
    expect(page.items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(4) bekleyen (pending) takip gönderiyi akışa SOKMAZ", async () => {
    if (!dbAvailable) return skipMessage("feed — pending follow post absent");

    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "gizli hesap", visibility: "public" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB)); // private B → pending kalır

    const page = await feedIds(userA);
    expect(page.items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(5) takipten çıkma, gelecekteki akış görünürlüğünü kaldırır", async () => {
    if (!dbAvailable) return skipMessage("feed — unfollow removes future visibility");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userA, (tx) => unfollowOrCancelCore(tx, userA, userB));
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(7) public-hesap yazarının followers-only gönderisi accepted takipçiye görünür", async () => {
    if (!dbAvailable) return skipMessage("feed — public author followers post visible to accepted follower");

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "sadece takipçilere", visibility: "followers" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));

    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);
  });

  it("(8) gizli-hesap yazarının public gönderisi YALNIZCA accepted takipçiye görünür", async () => {
    if (!dbAvailable) return skipMessage("feed — private author public post visible only to accepted follower");

    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "public etiketli", visibility: "public" }));

    await withRlsDb(userC, (tx) => followOrRequestCore(tx, userC, userB)); // C de istek gönderir ama kabul edilmez
    expect((await feedIds(userC)).items.map((p) => p.id)).not.toContain(post.id);

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => acceptFollowRequestCore(tx, userB, userA));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);
  });

  it("(9) gizli-hesap yazarının followers gönderisi accepted takipçiye görünür", async () => {
    if (!dbAvailable) return skipMessage("feed — private author followers post visible to accepted follower");

    await withRlsDb(userB, (tx) => updateMySocialProfileCore(tx, userB, { accountVisibility: "private" }));
    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await withRlsDb(userB, (tx) => acceptFollowRequestCore(tx, userB, userA));

    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "takipçilere", visibility: "followers" }));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);
  });

  it("(10) private gönderi, accepted takipçinin akışında bile YOK", async () => {
    if (!dbAvailable) return skipMessage("feed — private post absent even for accepted follower");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "yalnızca B", visibility: "private" }));

    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(14) silinen gönderi akışta YOK", async () => {
    if (!dbAvailable) return skipMessage("feed — deleted post absent");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "silinecek", visibility: "public" }));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userB, (tx) => deletePostCore(tx, userB, post.id));
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);
  });
});

describe("home feed — engelleme", () => {
  it("(11) A, B'yi engellerse B'nin gönderisi A'nın akışından kaybolur", async () => {
    if (!dbAvailable) return skipMessage("feed — A blocks B, B absent");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(12) B, A'yı engellerse (A takip ediyor olsa bile) B'nin gönderisi A'nın akışından kaybolur", async () => {
    if (!dbAvailable) return skipMessage("feed — B blocks A, B absent from A's feed");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userB, (tx) => blockUserCore(tx, userB, userA));
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(13) engel kaldırılıp accepted takip yeniden kurulunca görünürlük doğru şekilde geri gelir", async () => {
    if (!dbAvailable) return skipMessage("feed — block removal + accepted follow restores visibility");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB)); // takip ilişkisini de temizler (S1 §10)
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id);

    await withRlsDb(userA, (tx) => unblockUserCore(tx, userA, userB));
    expect((await feedIds(userA)).items.map((p) => p.id)).not.toContain(post.id); // engel kalktı ama takip de gitti — hâlâ YOK

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    expect((await feedIds(userA)).items.map((p) => p.id)).toContain(post.id); // takip yeniden kurulunca geri geldi
  });
});

describe("home feed — sıralama ve sayfalama", () => {
  it("(15) en yeni önce", async () => {
    if (!dbAvailable) return skipMessage("feed — newest first");

    const older = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "eski", visibility: "public" }));
    await new Promise((r) => setTimeout(r, 20));
    const newer = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "yeni", visibility: "public" }));

    const page = await feedIds(userA);
    const idxOlder = page.items.findIndex((p) => p.id === older.id);
    const idxNewer = page.items.findIndex((p) => p.id === newer.id);
    expect(idxNewer).toBeLessThan(idxOlder);
  });

  it("(16) eşit created_at değerinde sıralama id ile deterministik", async () => {
    if (!dbAvailable) return skipMessage("feed — deterministic tie-break by id on equal timestamps");

    const fixed = new Date("2026-02-01T00:00:00.000Z");
    const [p1, p2] = await db
      .insert(socialPosts)
      .values([
        { userId: userA, postType: "manual", caption: "eş 1", visibility: "public", createdAt: fixed },
        { userId: userA, postType: "manual", caption: "eş 2", visibility: "public", createdAt: fixed },
      ])
      .returning({ id: socialPosts.id });

    const page = await feedIds(userA);
    const ids = page.items.filter((p) => p.id === p1.id || p.id === p2.id).map((p) => p.id);
    const expectedOrder = [p1.id, p2.id].sort().reverse(); // desc(id)
    expect(ids).toEqual(expectedOrder);
  });

  it("(17) varsayılan sayfa boyutu 20", async () => {
    if (!dbAvailable) return skipMessage("feed — default page size 20");

    const rows = Array.from({ length: 25 }, (_, i) => ({
      userId: userA,
      postType: "manual" as const,
      caption: `gönderi ${i}`,
      visibility: "public" as const,
    }));
    await db.insert(socialPosts).values(rows);

    const page = await feedIds(userA);
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();
  });

  it("(18) limit 50'nin üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("feed — limit clamped above 50");

    const rows = Array.from({ length: 55 }, (_, i) => ({
      userId: userA,
      postType: "manual" as const,
      caption: `gönderi ${i}`,
      visibility: "public" as const,
    }));
    await db.insert(socialPosts).values(rows);

    const page = await feedIds(userA, { limit: 10_000 });
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(19/20/21) imleçli sayfalar tekrar/atlama üretmez; sayfalar arasına yeni gönderi eklenmesi eski satırları duplike etmez", async () => {
    if (!dbAvailable) return skipMessage("feed — cursor pages no duplicates/gaps, insertion-safe");

    const created = [];
    for (let i = 0; i < 5; i++) {
      created.push(await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `p${i}`, visibility: "public" })));
    }

    const page1 = await feedIds(userA, { limit: 2 });
    expect(page1.items).toHaveLength(2);

    // Sayfa 1 alındıktan SONRA, sayfa 2 istenmeden ÖNCE yeni (daha yeni) bir gönderi eklenir.
    const insertedBetween = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "araya giren", visibility: "public" }));

    const page2 = await feedIds(userA, { limit: 2, cursor: page1.nextCursor! });
    const page3 = await feedIds(userA, { limit: 2, cursor: page2.nextCursor! });

    const allIds = [...page1.items, ...page2.items, ...page3.items].map((p) => p.id);
    expect(new Set(allIds).size).toBe(allIds.length); // tekrar yok
    expect(allIds).not.toContain(insertedBetween.id); // araya giren, imleç zaten ondan ÖNCEKİ bir noktaya sabitlendiği için bu sayfalama akışına hiç girmez
    for (const p of created) expect(allIds).toContain(p.id); // hiçbiri atlanmadı
  });
});

describe("home feed — imleç doğrulama ve güvenlik", () => {
  it("(22) bozuk imleç kontrollü bir domain hatasıyla reddedilir", async () => {
    if (!dbAvailable) return skipMessage("feed — malformed cursor rejected");

    await expect(feedIds(userA, { cursor: "not-a-valid-cursor!!" })).rejects.toThrow(/Geçersiz sayfalama imleci/);
    await expect(feedIds(userA, { cursor: Buffer.from("sadece-bir-parca").toString("base64url") })).rejects.toThrow(
      /Geçersiz sayfalama imleci/,
    );
    await expect(
      feedIds(userA, { cursor: Buffer.from("2026-01-01T00:00:00.000Z|not-a-uuid").toString("base64url") }),
    ).rejects.toThrow(/Geçersiz sayfalama imleci/);
  });

  it("(23/25) çağıran kendi kimliği DIŞINDA bir akış isteyemez — Core'a yanlış viewerUserId geçirilse bile RLS gerçek oturum kimliğini zorlar", async () => {
    if (!dbAvailable) return skipMessage("feed — cannot impersonate another viewer, RLS agrees with app logic");

    const privatePostByB = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "yalnızca B", visibility: "private" }));

    // A'nın OTURUMUYLA (withRlsDb(userA, ...)) ama YANLIŞLIKLA `viewerUserId=userB`
    // geçirilen bir çağrı simüle edilir — uygulama mantığı B'nin kendi
    // gönderisini "sahiplik" dalından döndürmeye ÇALIŞIR, ama RLS her zaman
    // GERÇEK `auth.uid()` (=A) ile değerlendirir; B'ye ait private bir satır
    // A'nın oturumuna asla sızmaz.
    const page = await withRlsDb(userA, (tx) => getHomeFeedCore(tx, userB, {}));
    expect(page.items.map((p) => p.id)).not.toContain(privatePostByB.id);
  });

  it("(24) güvenli akış projeksiyonu özel/dahili veri sızdırmaz", async () => {
    if (!dbAvailable) return skipMessage("feed — safe projection leaks nothing");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "test", visibility: "public" }));
    const page = await feedIds(userA);
    const post = page.items[0];

    expect(Object.keys(post).sort()).toEqual(
      [
        "author",
        "caption",
        "createdAt",
        "id",
        "postType",
        "verified",
        "verifiedSnapshot",
        "visibility",
        "likesCount",
        "commentsCount",
        "viewerHasLiked",
        // SOCIAL-S11A — güvenli, sunucu-türetilmiş keşif projeksiyonu (bkz. `db/schema/social/post.ts`).
        "subjectId",
        "topicId",
        // SOCIAL-FREEZE-PATCH-01 — görüntüleyene özel bookmark durumu.
        "viewerHasBookmarked",
      ].sort(),
    );
    expect(Object.keys(post.author).sort()).toEqual(["avatarUrl", "displayName", "userId", "username"].sort());
    expect(post).not.toHaveProperty("email");
    expect(post.author).not.toHaveProperty("email");
    expect(post.author).not.toHaveProperty("accountVisibility");
  });

  it("(§19) sorgu sayısı gönderi sayısıyla ÖLÇEKLENMEZ — 1 gönderi ile 20 gönderi AYNI sorgu sayısını kullanır", async () => {
    if (!dbAvailable) return skipMessage("feed — query count does not scale with post count");

    await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tek gönderi", visibility: "public" }));
    const countWithOne = await countQueriesForFeed(userA);

    const rows = Array.from({ length: 19 }, (_, i) => ({
      userId: userA,
      postType: "manual" as const,
      caption: `ek gönderi ${i}`,
      visibility: "public" as const,
    }));
    await db.insert(socialPosts).values(rows); // toplam 20

    const countWithTwenty = await countQueriesForFeed(userA);

    expect(countWithOne).toBe(1); // tek SELECT — JOIN + EXISTS aynı ifadede
    expect(countWithTwenty).toBe(countWithOne);
  });
});
