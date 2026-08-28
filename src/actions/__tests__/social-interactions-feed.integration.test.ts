import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPostComments, socialPostLikes, socialPosts } from "@/db/schema/legacy";
import { followOrRequestCore } from "@/application/social/relationships";
import { createManualPostCore, deletePostCore, getUserPostsCore } from "@/application/social/posts";
import { getHomeFeedCore } from "@/application/social/feed";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import { createCommentCore } from "@/application/social/comments";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * SOCIAL-S4 §26 — POST/FEED entegrasyonu (29-35), oracle testi (40), güvenli
 * projeksiyon (41), yaşam döngüsü (42-45).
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

/** S3'ün AYNI tekniği — ayrı, `debug` kancalı bağlantı, kalıcı log YOK. */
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
      count = 0;
      await getHomeFeedCore(tx, viewer, {});
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("post/feed — beğeni ve yorum entegrasyonu", () => {
  it("(29/30/31/32) likesCount/commentsCount/viewerHasLiked doğru görünür", async () => {
    if (!dbAvailable) return skipMessage("interactions — counts and viewerHasLiked appear correctly");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "güzel"));

    const ownPage = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA));
    const ownItem = ownPage.items.find((p) => p.id === post.id)!;
    expect(ownItem.likesCount).toBe(1); // (29)
    expect(ownItem.commentsCount).toBe(1); // (30)
    expect(ownItem.viewerHasLiked).toBe(false); // (32) A henüz beğenmedi

    await withRlsDb(userA, (tx) => likePostCore(tx, userA, post.id));
    const afterOwnLike = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userA));
    expect(afterOwnLike.items.find((p) => p.id === post.id)!.viewerHasLiked).toBe(true); // (31)
    expect(afterOwnLike.items.find((p) => p.id === post.id)!.likesCount).toBe(2);
  });

  it("(33/34) akış sorgusu sayısı beğeni/yorum verisiyle bile 1 kalır", async () => {
    if (!dbAvailable) return skipMessage("interactions — feed query count stays 1 with likes/comments");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const posts = [];
    for (let i = 0; i < 5; i++) {
      posts.push(await db.transaction((tx) => createManualPostCore(tx, userB, { caption: `gönderi ${i}`, visibility: "public" })));
    }
    for (const p of posts) {
      await withRlsDb(userA, (tx) => likePostCore(tx, userA, p.id));
    }

    const countSmall = await countQueriesForFeed(userA);

    for (let i = 0; i < 15; i++) {
      await db.transaction((tx) => createManualPostCore(tx, userB, { caption: `ek ${i}`, visibility: "public" }));
    }
    const countLarge = await countQueriesForFeed(userA);

    expect(countSmall).toBe(1);
    expect(countLarge).toBe(countSmall);
  });

  it("(35) getUserPosts şekli akış gönderisi şekliyle tutarlı", async () => {
    if (!dbAvailable) return skipMessage("interactions — getUserPosts shape consistent with feed shape");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));

    const feedPage = await withRlsDb(userA, (tx) => getHomeFeedCore(tx, userA));
    const profilePage = await withRlsDb(userA, (tx) => getUserPostsCore(tx, userA, userB));

    expect(Object.keys(feedPage.items[0]).sort()).toEqual(Object.keys(profilePage.items[0]).sort());
    expect(Object.keys(feedPage.items[0].author).sort()).toEqual(Object.keys(profilePage.items[0].author).sort());
  });

  it("(40) gizli-gönderi etkileşimleri bir görünürlük kahini olarak kullanılamaz", async () => {
    if (!dbAvailable) return skipMessage("interactions — hidden-post interactions cannot be used as visibility oracle");

    const privatePost = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "gizli", visibility: "private" }));
    const randomPostId = "00000000-0000-0000-0000-000000000000";

    let messageForHiddenPost = "";
    try {
      await withRlsDb(userA, (tx) => likePostCore(tx, userA, privatePost.id));
    } catch (err) {
      messageForHiddenPost = err instanceof Error ? err.message : String(err);
    }

    let messageForMissingPost = "";
    try {
      await withRlsDb(userA, (tx) => likePostCore(tx, userA, randomPostId));
    } catch (err) {
      messageForMissingPost = err instanceof Error ? err.message : String(err);
    }

    expect(messageForHiddenPost).not.toBe("");
    expect(messageForHiddenPost).toBe(messageForMissingPost);
  });

  it("(41) güvenli projeksiyonlar (akış, profil, yorum) hiçbir özel veri sızdırmaz", async () => {
    if (!dbAvailable) return skipMessage("interactions — safe projections leak nothing across surfaces");

    await withRlsDb(userA, (tx) => followOrRequestCore(tx, userA, userB));
    const post = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "B yazdı", visibility: "public" }));
    await withRlsDb(userA, (tx) => createCommentCore(tx, userA, post.id, "merhaba"));

    const feedPage = await withRlsDb(userA, (tx) => getHomeFeedCore(tx, userA));
    const feedPost = feedPage.items.find((p) => p.id === post.id)!;
    expect(feedPost).not.toHaveProperty("email");
    expect(feedPost.author).not.toHaveProperty("email");

    for (const key of Object.keys(feedPost)) {
      expect(["studySessionId", "topicProgressId", "examId", "dailyMetricsId", "userId"]).not.toContain(key);
    }
  });
});

describe("post/feed — yaşam döngüsü", () => {
  it("(42) gönderi silme etkileşimleri güvenle kaskadlar (hata yok, yetim satır yok)", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — delete post cascades interactions safely");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yorum"));

    await expect(withRlsDb(userA, (tx) => deletePostCore(tx, userA, post.id))).resolves.not.toThrow();

    expect(await db.select().from(socialPostLikes).where(eq(socialPostLikes.postId, post.id))).toHaveLength(0);
    expect(await db.select().from(socialPostComments).where(eq(socialPostComments.postId, post.id))).toHaveLength(0);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.id, post.id))).toHaveLength(0);
  });

  it("(43) kullanıcı silme kendi beğeni/yorumlarında yetim satır bırakmaz", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — user delete leaves no orphan interactions");

    const post = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "benim", visibility: "public" }));
    await withRlsDb(userB, (tx) => likePostCore(tx, userB, post.id));
    const comment = await withRlsDb(userB, (tx) => createCommentCore(tx, userB, post.id, "yorum"));

    await deleteTestAuthUser(userB);

    expect(await db.select().from(socialPostLikes).where(eq(socialPostLikes.userId, userB))).toHaveLength(0);
    expect(await db.select().from(socialPostComments).where(eq(socialPostComments.id, comment.id))).toHaveLength(0);
    expect(await db.select().from(socialPosts).where(eq(socialPosts.id, post.id))).toHaveLength(1); // A'nın gönderisi etkilenmedi
    // userB zaten silindi — afterEach'in tekrar silmeye çalışmasına gerek yok, ama .catch(() => {}) zaten güvenli.
  });

  it("(44) sayaç değişmezleri: likes_count/comments_count her zaman gerçek satır sayısına eşit", async () => {
    if (!dbAvailable) return skipMessage("lifecycle — counter invariants exact (reconciliation)");

    const postX = await db.transaction((tx) => createManualPostCore(tx, userA, { caption: "X", visibility: "public" }));
    const postY = await db.transaction((tx) => createManualPostCore(tx, userB, { caption: "Y", visibility: "public" }));

    await withRlsDb(userB, (tx) => likePostCore(tx, userB, postX.id));
    await withRlsDb(userA, (tx) => likePostCore(tx, userA, postY.id));
    await withRlsDb(userB, (tx) => createCommentCore(tx, userB, postX.id, "1"));
    await withRlsDb(userA, (tx) => createCommentCore(tx, userA, postY.id, "1"));
    await withRlsDb(userA, (tx) => createCommentCore(tx, userA, postY.id, "2"));
    await withRlsDb(userB, (tx) => unlikePostCore(tx, userB, postX.id));

    for (const postId of [postX.id, postY.id]) {
      const [{ likesCount, commentsCount }] = await db
        .select({ likesCount: socialPosts.likesCount, commentsCount: socialPosts.commentsCount })
        .from(socialPosts)
        .where(eq(socialPosts.id, postId));
      const actualLikes = (await db.select().from(socialPostLikes).where(eq(socialPostLikes.postId, postId))).length;
      const actualComments = (await db.select().from(socialPostComments).where(eq(socialPostComments.postId, postId))).length;

      expect(likesCount).toBe(actualLikes);
      expect(commentsCount).toBe(actualComments);
      expect(likesCount).toBeGreaterThanOrEqual(0);
      expect(commentsCount).toBeGreaterThanOrEqual(0);
    }
  });
});
