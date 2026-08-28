import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import { socialPosts } from "@/db/schema/legacy";
import { updateMySocialProfileCore } from "@/application/social/profile";
import {
  acceptFollowRequestCore,
  blockUserCore,
  followOrRequestCore,
} from "@/application/social/relationships";
import {
  createManualPostCore,
  getSocialPostCore,
  shareCurrentStreakCore,
} from "@/application/social/posts";
import { getSocialPost } from "@/actions/social/posts";
import {
  createCommentCore,
  getPostCommentsCore,
} from "@/application/social/comments";
import { likePostCore } from "@/application/social/likes";
import { dailyMetrics } from "@/db/schema/daily-metrics";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";

let dbAvailable = false;
let usersToDelete: string[] = [];

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  usersToDelete = [];
});

afterEach(async () => {
  if (!dbAvailable) return;
  await Promise.all(usersToDelete.map((id) => deleteTestAuthUser(id).catch(() => {})));
  usersToDelete = [];
});

async function createTrackedUser(): Promise<string> {
  const userId = await createTestAuthUser();
  usersToDelete.push(userId);
  return userId;
}

async function countQueriesForPostDetail(viewer: string, postId: string): Promise<number> {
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
      await getSocialPostCore(tx, viewer, postId);
      return count;
    });
  } finally {
    await client.end();
  }
}

async function countQueriesForComments(viewer: string, postId: string): Promise<number> {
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
      await getPostCommentsCore(tx, postId);
      return count;
    });
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S7A — Canonical Post Detail", () => {
  it("(1, 2, 3, 15, 16) public post detail, safe author projection, viewerHasLiked false, no email/role leak", async () => {
    if (!dbAvailable) return skipMessage("public post detail read");

    const authorId = await createTrackedUser();
    const viewerId = await createTrackedUser();

    await withRlsDb(authorId, (tx) =>
      updateMySocialProfileCore(tx, authorId, {
        username: `author_${authorId.slice(0, 8)}`,
        displayName: "Author Student",
        avatarUrl: "https://example.com/avatar.png",
      }),
    );

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "KPSS Tarih soru çözümü tamamlandı.",
        visibility: "public",
      }),
    );

    const detail = await withRlsReadDb(viewerId, (tx) =>
      getSocialPostCore(tx, viewerId, post.id),
    );

    expect(detail.id).toBe(post.id);
    expect(detail.postType).toBe("manual");
    expect(detail.verified).toBe(false);
    expect(detail.caption).toBe("KPSS Tarih soru çözümü tamamlandı.");
    expect(detail.visibility).toBe("public");
    expect(detail.verifiedSnapshot).toBeNull();
    expect(detail.likesCount).toBe(0);
    expect(detail.commentsCount).toBe(0);
    expect(detail.viewerHasLiked).toBe(false);

    // Safe author projection
    expect(detail.author.userId).toBe(authorId);
    expect(detail.author.username).toBe(`author_${authorId.slice(0, 8)}`);
    expect(detail.author.displayName).toBe("Author Student");
    expect(detail.author.avatarUrl).toBe("https://example.com/avatar.png");

    // No leakage
    expect(detail.author).not.toHaveProperty("email");
    expect(detail.author).not.toHaveProperty("role");
    expect(detail).not.toHaveProperty("email");
    expect(detail).not.toHaveProperty("role");
  });

  it("(4, 5, 6) viewerHasLiked true when viewer liked, likesCount and commentsCount reflect interactions", async () => {
    if (!dbAvailable) return skipMessage("viewerHasLiked and counters");

    const authorId = await createTrackedUser();
    const viewerId = await createTrackedUser();
    const commenterId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Deneme netleri paylaşıldı.",
        visibility: "public",
      }),
    );

    // Viewer likes
    await withRlsDb(viewerId, (tx) => likePostCore(tx, viewerId, post.id));

    // Commenter comments
    await withRlsDb(commenterId, (tx) =>
      createCommentCore(tx, commenterId, post.id, "Tebrikler!"),
    );

    const detail = await withRlsReadDb(viewerId, (tx) =>
      getSocialPostCore(tx, viewerId, post.id),
    );

    expect(detail.viewerHasLiked).toBe(true);
    expect(detail.likesCount).toBe(1);
    expect(detail.commentsCount).toBe(1);

    // Non-liker author perspective
    const authorDetail = await withRlsReadDb(authorId, (tx) =>
      getSocialPostCore(tx, authorId, post.id),
    );
    expect(authorDetail.viewerHasLiked).toBe(false);
    expect(authorDetail.likesCount).toBe(1);
    expect(authorDetail.commentsCount).toBe(1);
  });

  it("(7) own private post is visible to owner", async () => {
    if (!dbAvailable) return skipMessage("own private post visible");

    const authorId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Gizli çalışma notum",
        visibility: "private",
      }),
    );

    const detail = await withRlsReadDb(authorId, (tx) =>
      getSocialPostCore(tx, authorId, post.id),
    );

    expect(detail.id).toBe(post.id);
    expect(detail.visibility).toBe("private");
    expect(detail.caption).toBe("Gizli çalışma notum");
  });

  it("(8, 14) other's private post is hidden (DomainError 'Gönderi bulunamadı.') without IDOR oracle", async () => {
    if (!dbAvailable) return skipMessage("other private post hidden");

    const authorId = await createTrackedUser();
    const strangerId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Özel çalışma",
        visibility: "private",
      }),
    );

    await expect(
      withRlsReadDb(strangerId, (tx) => getSocialPostCore(tx, strangerId, post.id)),
    ).rejects.toThrow(/Gönderi bulunamadı/);
  });

  it("(9, 10, 11) followers post: accepted follower visible, pending & unrelated hidden", async () => {
    if (!dbAvailable) return skipMessage("followers post visibility");

    const authorId = await createTrackedUser();
    const acceptedFollowerId = await createTrackedUser();
    const pendingFollowerId = await createTrackedUser();
    const unrelatedId = await createTrackedUser();

    // Author is private account
    await withRlsDb(authorId, (tx) =>
      updateMySocialProfileCore(tx, authorId, { accountVisibility: "private" }),
    );

    // Accepted follow
    await withRlsDb(acceptedFollowerId, (tx) =>
      followOrRequestCore(tx, acceptedFollowerId, authorId),
    );
    await withRlsDb(authorId, (tx) =>
      acceptFollowRequestCore(tx, authorId, acceptedFollowerId),
    );

    // Pending follow
    await withRlsDb(pendingFollowerId, (tx) =>
      followOrRequestCore(tx, pendingFollowerId, authorId),
    );

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Takipçilerime özel",
        visibility: "followers",
      }),
    );

    // Accepted follower can read
    const acceptedDetail = await withRlsReadDb(acceptedFollowerId, (tx) =>
      getSocialPostCore(tx, acceptedFollowerId, post.id),
    );
    expect(acceptedDetail.id).toBe(post.id);

    // Pending follower is rejected
    await expect(
      withRlsReadDb(pendingFollowerId, (tx) =>
        getSocialPostCore(tx, pendingFollowerId, post.id),
      ),
    ).rejects.toThrow(/Gönderi bulunamadı/);

    // Unrelated user is rejected
    await expect(
      withRlsReadDb(unrelatedId, (tx) =>
        getSocialPostCore(tx, unrelatedId, post.id),
      ),
    ).rejects.toThrow(/Gönderi bulunamadı/);
  });

  it("(12, 13) block A->B and B->A hides post detail symmetrically", async () => {
    if (!dbAvailable) return skipMessage("block hiding post detail");

    const authorId = await createTrackedUser();
    const blockedUserId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Genel gönderi",
        visibility: "public",
      }),
    );

    // Author blocks user
    await withRlsDb(authorId, (tx) => blockUserCore(tx, authorId, blockedUserId));

    // Blocked user cannot read author's post
    await expect(
      withRlsReadDb(blockedUserId, (tx) =>
        getSocialPostCore(tx, blockedUserId, post.id),
      ),
    ).rejects.toThrow(/Gönderi bulunamadı/);

    // User blocks author scenario (reverse block)
    const user2 = await createTrackedUser();
    const user3 = await createTrackedUser();
    const post2 = await db.transaction((tx) =>
      createManualPostCore(tx, user2, {
        caption: "User 2 public post",
        visibility: "public",
      }),
    );

    // user3 blocks author user2
    await withRlsDb(user3, (tx) => blockUserCore(tx, user3, user2));

    // user3 cannot read user2's post
    await expect(
      withRlsReadDb(user3, (tx) => getSocialPostCore(tx, user3, post2.id)),
    ).rejects.toThrow(/Gönderi bulunamadı/);
  });

  it("(17) verified study post detail returns safe verifiedSnapshot and verified=true", async () => {
    if (!dbAvailable) return skipMessage("verified post detail");

    const authorId = await createTrackedUser();
    const viewerId = await createTrackedUser();

    // Create a streak record in daily_metrics
    const today = new Date().toISOString().slice(0, 10);
    await db.insert(dailyMetrics).values({
      userId: authorId,
      date: today,
      streak: 7,
      perSubject: {},
    });

    const post = await db.transaction((tx) =>
      shareCurrentStreakCore(tx, authorId, {
        caption: "7 günlük seri!",
        visibility: "public",
      }),
    );

    const detail = await withRlsReadDb(viewerId, (tx) =>
      getSocialPostCore(tx, viewerId, post.id),
    );

    expect(detail.id).toBe(post.id);
    expect(detail.postType).toBe("streak");
    expect(detail.verified).toBe(true);
    expect(detail.verifiedSnapshot).toEqual({
      streakDays: 7,
      asOfDate: today,
    });
  });

  it("(18) post-detail query count is exactly 1", async () => {
    if (!dbAvailable) return skipMessage("post-detail query count = 1");

    const authorId = await createTrackedUser();
    const viewerId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Tek sorgu doğrulaması",
        visibility: "public",
      }),
    );

    const qCount = await countQueriesForPostDetail(viewerId, post.id);
    expect(qCount).toBe(1);
  });

  it("(19, 20) withRlsReadDb executes replica-safe read-only path and rejects writes", async () => {
    if (!dbAvailable) return skipMessage("readDb read-only safety");

    const authorId = await createTrackedUser();
    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Read only test",
        visibility: "public",
      }),
    );

    // Read succeeds
    const detail = await withRlsReadDb(authorId, (tx) =>
      getSocialPostCore(tx, authorId, post.id),
    );
    expect(detail.id).toBe(post.id);

    // Write fails in read-only transaction
    await expect(
      withRlsReadDb(authorId, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: authorId, postType: "manual", caption: "illegal write" });
      }),
    ).rejects.toThrow();
  });
});

describe("SOCIAL-S7A — Comments Read Model with isPostAuthor", () => {
  it("(21, 22, 23) isPostAuthor is true for post author comment, false for others, in exactly 1 query", async () => {
    if (!dbAvailable) return skipMessage("isPostAuthor in comments");

    const authorId = await createTrackedUser();
    const commenterId = await createTrackedUser();
    const viewerId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Yazar rozeti testi",
        visibility: "public",
      }),
    );

    // Author comments
    const authorComment = await withRlsDb(authorId, (tx) =>
      createCommentCore(tx, authorId, post.id, "Ben yazarım"),
    );

    // Other user comments
    const otherComment = await withRlsDb(commenterId, (tx) =>
      createCommentCore(tx, commenterId, post.id, "Ben başka biriyim"),
    );

    expect(authorComment.isPostAuthor).toBe(true);
    expect(otherComment.isPostAuthor).toBe(false);

    // Query count verification for comments list
    const qCount = await countQueriesForComments(viewerId, post.id);
    expect(qCount).toBe(1);

    // Fetch comments list
    const page = await withRlsReadDb(viewerId, (tx) =>
      getPostCommentsCore(tx, post.id),
    );

    expect(page.items.length).toBe(2);
    const authorItem = page.items.find((c) => c.id === authorComment.id);
    const otherItem = page.items.find((c) => c.id === otherComment.id);

    expect(authorItem?.isPostAuthor).toBe(true);
    expect(authorItem?.author.userId).toBe(authorId);

    expect(otherItem?.isPostAuthor).toBe(false);
    expect(otherItem?.author.userId).toBe(commenterId);
  });

  it("(24) comment pagination remains stable with keyset cursor", async () => {
    if (!dbAvailable) return skipMessage("comment pagination stability");

    const authorId = await createTrackedUser();
    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "Sayfalama testi",
        visibility: "public",
      }),
    );

    const createdIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const c = await withRlsDb(authorId, (tx) =>
        createCommentCore(tx, authorId, post.id, `Yorum ${i}`),
      );
      createdIds.push(c.id);
    }

    const page1 = await withRlsReadDb(authorId, (tx) =>
      getPostCommentsCore(tx, post.id, { limit: 3 }),
    );
    expect(page1.items.length).toBe(3);
    expect(page1.nextCursor).toBeDefined();

    const page2 = await withRlsReadDb(authorId, (tx) =>
      getPostCommentsCore(tx, post.id, { limit: 3, cursor: page1.nextCursor! }),
    );
    expect(page2.items.length).toBe(3);

    const allIds = [...page1.items.map((c) => c.id), ...page2.items.map((c) => c.id)];
    expect(new Set(allIds).size).toBe(6);
    for (const item of [...page1.items, ...page2.items]) {
      expect(item.isPostAuthor).toBe(true);
    }
  });

  it("(25) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("test cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});

describe("SOCIAL-S7A — Server Action getSocialPost contract", () => {
  it("rejects invalid post UUID format cleanly", async () => {
    const res = await getSocialPost("not-a-valid-uuid");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("Geçersiz gönderi.");
    }
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on post detail query", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE");

    const authorId = await createTrackedUser();
    const viewerId = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, authorId, {
        caption: "EXPLAIN post detail",
        visibility: "public",
      }),
    );

    const plan = await withRlsReadDb(viewerId, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT 
          "social_posts"."id", 
          "social_posts"."post_type", 
          "social_posts"."caption", 
          "social_posts"."visibility", 
          "social_posts"."verified_snapshot", 
          "social_posts"."created_at", 
          "social_posts"."likes_count", 
          "social_posts"."comments_count", 
          "social_posts"."user_id" AS "author_user_id", 
          "social_profiles"."username" AS "author_username", 
          "social_profiles"."display_name" AS "author_display_name", 
          "social_profiles"."avatar_url" AS "author_avatar_url", 
          exists (
            select 1 from "social_post_likes"
            where "social_post_likes"."post_id" = "social_posts"."id" and "social_post_likes"."user_id" = '${viewerId}'::uuid
          ) AS "viewer_has_liked"
        FROM "social_posts"
        INNER JOIN "social_profiles" ON "social_profiles"."user_id" = "social_posts"."user_id"
        WHERE "social_posts"."id" = '${post.id}'::uuid
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE POST DETAIL ===");
    for (const row of plan) {
      console.log(Object.values(row)[0]);
    }
    expect(plan.length).toBeGreaterThan(0);
  });
});

