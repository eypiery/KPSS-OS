import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb, type RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPostBookmarks, socialPosts } from "@/db/schema/legacy";
import { causeChainIncludes } from "@/application/safe-error";
import { bookmarkPostCore, getBookmarkedPostsCore, unbookmarkPostCore } from "@/application/social/bookmarks";
import { createManualPostCore } from "@/application/social/posts";
import { blockUserCore, followOrRequestCore, unfollowOrCancelCore } from "@/application/social/relationships";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/** SOCIAL-S7B — özel kaydedilenler (bookmarks). §12'nin 30 senaryosu. */
let dbAvailable = false;
let userA: string; // yazar
let userB: string; // görüntüleyen/kaydeden
let userC: string; // üçüncü taraf

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  [userA, userB, userC] = await Promise.all([createTestAuthUser(), createTestAuthUser(), createTestAuthUser()]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all([userA, userB, userC].map((id) => deleteTestAuthUser(id).catch(() => {})));
});

/**
 * `count` gönderi + `count` bookmark'ı SERVICE-ROLE toplu INSERT'lerle
 * (2 round-trip, N ayrı `createManualPostCore`/`bookmarkPostCore` çağrısı
 * DEĞİL) üretir — bu testlerin amacı INSERT yetkilendirmesini DEĞİL,
 * `getBookmarkedPostsCore`nin sayfalama/sınır davranışını kanıtlamaktır
 * (RLS/IDOR sınırları ayrı, izole testlerle ZATEN kanıtlanmıştır).
 */
async function createBulkBookmarkedPosts(authorId: string, bookmarkerId: string, count: number): Promise<string[]> {
  const posts = await db
    .insert(socialPosts)
    .values(Array.from({ length: count }, () => ({ userId: authorId, postType: "manual" as const, visibility: "public" as const })))
    .returning({ id: socialPosts.id });
  await db.insert(socialPostBookmarks).values(posts.map((p) => ({ postId: p.id, userId: bookmarkerId })));
  return posts.map((p) => p.id);
}

/** S3-S7'nin AYNI sorgu-sayımı tekniği. */
async function countQueries(viewer: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let count = 0;
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, debug: () => { count++; } });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0;
      await fn(tx);
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("bookmark — temel yaşam döngüsü (idempotent)", () => {
  it("(1) herkese açık gönderi kaydedilebilir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — bookmark public post");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "herkese açık", visibility: "public" }));

    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    const [row] = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(row).toBeDefined();
    expect(row.userId).toBe(userB);
  });

  it("(2) yinelenen kaydetme TEK satır üretir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — duplicate bookmark gives one row");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "tekrar testi", visibility: "public" }));

    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(1);
  });

  it("(3) kaydı kaldırma (unbookmark) çalışır", async () => {
    if (!dbAvailable) return skipMessage("bookmark — unbookmark");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kaldırılacak", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    await withRlsDb(userB, (tx) => unbookmarkPostCore(tx, userB, post.id));

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(4) tekrarlanan unbookmark güvenlidir (hata fırlatmaz)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — repeated unbookmark safe");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "hiç kaydedilmemiş", visibility: "public" }));

    await expect(withRlsDb(userB, (tx) => unbookmarkPostCore(tx, userB, post.id))).resolves.not.toThrow();
    await expect(withRlsDb(userB, (tx) => unbookmarkPostCore(tx, userB, post.id))).resolves.not.toThrow();
  });
});

describe("bookmark — sahiplik gizliliği ve IDOR", () => {
  it("(5) kullanıcı kendi kaydettiklerini görebilir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — get own bookmarks");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kendi listem", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    const page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).toContain(post.id);
  });

  it("(6) başka kullanıcının kaydettiklerini OKUYAMAZ (RLS)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — cannot read other user's bookmarks");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "B'nin listesi", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    // Uygulama katmanı zaten `userId = viewerUserId` ile filtreler — RLS
    // SINIRINI test etmek için BİLEREK ham, filtrelenMEMİŞ bir sorgu C
    // olarak çalıştırılır: RLS `select_own_bookmark` politikası (`user_id =
    // auth.uid()`) satırı YİNE DE gizlemeli.
    const rawRead = await withRlsDb(userC, (tx) => tx.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.userId, userB)));
    expect(rawRead).toHaveLength(0);
  });

  it("(7) başka bir kullanıcı adına bookmark INSERT edilemez (RLS)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — cannot insert as another user");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sahte insert", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsDb(userC, (tx) => tx.insert(socialPostBookmarks).values({ postId: post.id, userId: userB }));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "row-level security policy") || causeChainIncludes(caught, "permission denied")).toBe(true);

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(8) başka bir kullanıcının bookmark'ı SİLİNEMEZ (RLS)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — cannot delete another user's bookmark");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinemeyecek", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    // Uygulama katmanı zaten `userId = actorUserId` ile filtreler — RLS
    // SINIRINI test etmek için BİLEREK ham, yalnızca `postId` ile filtrelenmiş
    // (kullanıcı-bağımsız) bir DELETE C olarak denenir.
    await withRlsDb(userC, (tx) => tx.delete(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id)));

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(userB);
  });

  it("(9) anon hiçbir erişime sahip değildir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — anon blocked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "anon testi", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    // `select_own_bookmark` politikası `TO authenticated` kapsamlıdır —
    // `anon` rolü için HİÇBİR politika eşleşmez, bu yüzden sonuç bir
    // "permission denied" hatası DEĞİL (tablo-seviyeli SELECT grant'ı
    // Supabase'in varsayılanıyla zaten var, S5'in `social_notifications`teki
    // AYNI ampirik bulgusu), RLS'in tüm satırları filtrelediği BOŞ bir
    // sonuç kümesidir — güvenlik açısından eşdeğer (veri sızmaz).
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`set local role anon`);
      return tx.execute(sql`select * from social_post_bookmarks`);
    });
    expect(rows).toHaveLength(0);
  });
});

describe("bookmark — mevcut görünürlük gerektirir", () => {
  it("(10) kullanıcı kendi özel (private) gönderisini kaydedebilir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — own private post can be bookmarked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kendi özel notum", visibility: "private" }));

    await expect(withRlsDb(userA, (tx) => bookmarkPostCore(tx, userA, post.id))).resolves.not.toThrow();
    const [row] = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(row).toBeDefined();
  });

  it("(11) başkasının özel (private) gönderisi kaydedilemez", async () => {
    if (!dbAvailable) return skipMessage("bookmark — other's private post cannot be bookmarked");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A'nın özeli", visibility: "private" }));

    // `bookmarkPostCore` görünmez/yok bir gönderi için SESSİZCE no-op OLMAZ —
    // RLS WITH CHECK ihlalini jenerik bir `DomainError`a çevirip fırlatır
    // (`likePostCore`nin AYNI anti-oracle deseni).
    await expect(withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(12) kabul edilmiş takipçi, yalnızca-takipçi gönderisini kaydedebilir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — accepted follower can bookmark followers post");
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // A public → doğrudan accepted
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));

    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(1);
  });

  it("(13) bekleyen (pending) takipçi yalnızca-takipçi gönderisini kaydedemez", async () => {
    if (!dbAvailable) return skipMessage("bookmark — pending follower cannot bookmark");
    await withRlsDb(userA, (tx) => updateMySocialProfileCore(tx, userA, { accountVisibility: "private" }));
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA)); // private A → pending kalır
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));

    await expect(withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(14) ilgisiz (takip etmeyen) kullanıcı yalnızca-takipçi gönderisini kaydedemez", async () => {
    if (!dbAvailable) return skipMessage("bookmark — unrelated user cannot bookmark");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "sadece takipçilere", visibility: "followers" }));

    await expect(withRlsDb(userC, (tx) => bookmarkPostCore(tx, userC, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });
});

describe("bookmark — engelleme gizliliği", () => {
  it("(15) engelleyen (A), engellediği (B) kullanıcının gönderisini kaydedemez/okuyamaz", async () => {
    if (!dbAvailable) return skipMessage("bookmark — blocker cannot save/read blocked user's post");
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(withRlsDb(userA, (tx) => bookmarkPostCore(tx, userA, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(16) engellenen (B), engelleyenin (A) gönderisini kaydedemez/okuyamaz", async () => {
    if (!dbAvailable) return skipMessage("bookmark — blocked cannot save/read blocker's post");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "A yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    await expect(withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(17) kaydedilmiş gönderi, SONRADAN engellenirse listeden kaybolur (bookmark satırı içeride kalır)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — saved post hidden after later block");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "önce görünür", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    let page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).not.toContain(post.id);

    // Bookmark satırının KENDİSİ (yetkilendirme için KULLANILMASA da) içeride kalır — §5 "bookmark row may remain internally".
    const [row] = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(row).toBeDefined();
    expect(row.userId).toBe(userB);
  });

  it("(18) kaydedilmiş takipçi-gönderisi, takip ilişkisi bozulunca listeden kaybolur", async () => {
    if (!dbAvailable) return skipMessage("bookmark — saved post hidden after relationship loss");
    await withRlsDb(userB, (tx) => followOrRequestCore(tx, userB, userA));
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "takipçilere özel", visibility: "followers" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    let page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).toContain(post.id);

    await withRlsDb(userB, (tx) => unfollowOrCancelCore(tx, userB, userA));

    page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).not.toContain(post.id);
  });

  it("(19) yalnızca postId bilmek görünürlüğü ATLATMAZ (IDOR)", async () => {
    if (!dbAvailable) return skipMessage("bookmark — UUID knowledge does not bypass visibility");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizli ama id biliniyor", visibility: "private" }));

    // B, gerçek (geçerli) postId'yi bilse bile — ne kaydedebilir ne de listede görebilir.
    await expect(withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id))).rejects.toThrow();
    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });
});

describe("bookmark — cascade", () => {
  it("(20) gönderi silinince bookmark CASCADE ile silinir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — post deletion cascade");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "silinecek gönderi", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    await db.delete(socialPosts).where(eq(socialPosts.id, post.id));

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.postId, post.id));
    expect(rows).toHaveLength(0);
  });

  it("(21) kullanıcı silinince kendi bookmark'ları CASCADE ile silinir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — user deletion cascade");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "kalıcı gönderi", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    await deleteTestAuthUser(userB);

    const rows = await db.select().from(socialPostBookmarks).where(eq(socialPostBookmarks.userId, userB));
    expect(rows).toHaveLength(0);
    const [stillThere] = await db.select().from(socialPosts).where(eq(socialPosts.id, post.id));
    expect(stillThere).toBeDefined(); // A'nın gönderisi etkilenmedi
  });
});

describe("bookmark — liste okuma modeli", () => {
  it("(22) imleçli sayfalar kararlıdır, tekrar/atlama üretmez", async () => {
    if (!dbAvailable) return skipMessage("bookmark — pagination stable, no duplicates");
    const posts = [];
    for (let i = 0; i < 5; i++) {
      posts.push(await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `gönderi ${i}`, visibility: "public" })));
    }
    for (const post of posts) {
      await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));
    }

    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB, { limit: 2, cursor }));
      for (const item of result.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }

    expect(seen.size).toBe(5);
    expect([...seen].sort()).toEqual(posts.map((p) => p.id).sort());
  });

  it("(23) varsayılan sayfa boyutu 20'dir", async () => {
    if (!dbAvailable) return skipMessage("bookmark — default page size 20");
    await createBulkBookmarkedPosts(userA, userB, 25);

    const page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();
  });

  it("(24) limit üst sınırın (50) üzerine çıkamaz", async () => {
    if (!dbAvailable) return skipMessage("bookmark — max page size 50");
    await createBulkBookmarkedPosts(userA, userB, 55);

    const page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB, { limit: 10_000 }));
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("(25/26) liste sorgusu TEK sorgudur — N+1 yok", async () => {
    if (!dbAvailable) return skipMessage("bookmark — list query count is 1, no N+1");
    for (let i = 0; i < 5; i++) {
      const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: `sorgu sayımı ${i}`, visibility: "public" }));
      await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));
    }

    const queryCount = await countQueries(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(queryCount).toBe(1);
  });

  it("(27) liste okuması read-capable yoldan (withRlsReadDb) çalışır", async () => {
    if (!dbAvailable) return skipMessage("bookmark — read path uses withRlsReadDb");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "read yolu", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    const page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    expect(page.items.map((p) => p.id)).toContain(post.id);
  });

  it("(28) okuma-yolundan (withRlsReadDb) bookmark mutasyonu REDDEDİLİR", async () => {
    if (!dbAvailable) return skipMessage("bookmark — read-only path rejects mutation");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "okuma yolu denemesi", visibility: "public" }));

    let caught: unknown;
    try {
      await withRlsReadDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(causeChainIncludes(caught, "read-only transaction") || causeChainIncludes(caught, "permission denied")).toBe(true);
  });

  it("(29) hassas alan sızmaz — dönen tip yalnızca beklenen anahtarları taşır", async () => {
    if (!dbAvailable) return skipMessage("bookmark — no sensitive leakage");
    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "gizlilik testi", visibility: "public" }));
    await withRlsDb(userB, (tx) => bookmarkPostCore(tx, userB, post.id));

    const page = await withRlsReadDb(userB, (tx) => getBookmarkedPostsCore(tx, userB));
    const item = page.items.find((p) => p.id === post.id)!;
    expect(Object.keys(item).sort()).toEqual(
      [
        "id",
        "postType",
        "verified",
        "caption",
        "visibility",
        "verifiedSnapshot",
        "createdAt",
        "likesCount",
        "commentsCount",
        "viewerHasLiked",
        "author",
        "bookmarkCreatedAt",
        // SOCIAL-S11A — güvenli, sunucu-türetilmiş keşif projeksiyonu (bkz. `db/schema/social/post.ts`).
        "subjectId",
        "topicId",
        // SOCIAL-FREEZE-PATCH-01 — görüntüleyene özel bookmark durumu.
        "viewerHasBookmarked",
      ].sort(),
    );
    expect(Object.keys(item.author).sort()).toEqual(["userId", "username", "displayName", "avatarUrl"].sort());
    expect(item).not.toHaveProperty("email");
    expect(item.author).not.toHaveProperty("email");
    // §5 — kendi kaydettiklerim listesindeki HER öge, TANIM GEREĞİ, görüntüleyen
    // tarafından bookmark'lanmıştır — ayrı bir kanıt sorgusu GEREKMEZ.
    expect(item.viewerHasBookmarked).toBe(true);
  });
});
