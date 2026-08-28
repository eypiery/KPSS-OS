import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import type { RlsTx } from "@/db/rls-client";
import * as schema from "@/db/schema/legacy";
import {
  socialBlocks,
  socialFollows,
  socialNotifications,
  socialPostComments,
  socialPostLikes,
  socialPosts,
} from "@/db/schema/legacy";
import { createCommentCore, deleteCommentCore, getPostCommentsCore } from "@/application/social/comments";
import { getHomeFeedCore } from "@/application/social/feed";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import {
  acceptFollowRequestCore,
  blockUserCore,
  followOrRequestCore,
  rejectFollowRequestCore,
  unfollowOrCancelCore,
} from "@/application/social/relationships";
import {
  getNotificationsCore,
  getUnreadNotificationCountCore,
  markAllNotificationsReadCore,
} from "@/application/social/notifications";
import { updateMySocialProfileCore } from "@/application/social/profile";
import { createManualPostCore } from "@/application/social/posts";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

const CONCURRENCY = 20;
const LONG_TIMEOUT_MS = 180_000;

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

async function createTrackedUsers(count: number): Promise<string[]> {
  const users: string[] = [];
  for (let i = 0; i < count; i++) {
    users.push(await createTrackedUser());
  }
  return users;
}

async function countLikes(postId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(socialPostLikes)
    .where(eq(socialPostLikes.postId, postId));
  return row.value;
}

async function countComments(postId: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(socialPostComments)
    .where(eq(socialPostComments.postId, postId));
  return row.value;
}

async function postCounters(postId: string): Promise<{ likesCount: number; commentsCount: number }> {
  const [row] = await db
    .select({ likesCount: socialPosts.likesCount, commentsCount: socialPosts.commentsCount })
    .from(socialPosts)
    .where(eq(socialPosts.id, postId));
  return row;
}

async function expectPostCountersExact(postId: string): Promise<void> {
  const [actualLikes, actualComments, counters] = await Promise.all([
    countLikes(postId),
    countComments(postId),
    postCounters(postId),
  ]);
  expect(counters.likesCount).toBe(actualLikes);
  expect(counters.commentsCount).toBe(actualComments);
  expect(counters.likesCount).toBeGreaterThanOrEqual(0);
  expect(counters.commentsCount).toBeGreaterThanOrEqual(0);
}

async function notificationsFor(recipientUserId: string, type?: string) {
  const conditions = [eq(socialNotifications.recipientUserId, recipientUserId)];
  if (type) conditions.push(eq(socialNotifications.notificationType, type as never));
  return db.select().from(socialNotifications).where(and(...conditions));
}

async function followRows(followerUserId: string, followingUserId: string) {
  return db
    .select()
    .from(socialFollows)
    .where(and(eq(socialFollows.followerUserId, followerUserId), eq(socialFollows.followingUserId, followingUserId)));
}

async function expectNoDuplicateNotificationsFor(recipientUserId: string): Promise<void> {
  const rows = await notificationsFor(recipientUserId);
  const identities = rows.map((row) => {
    if (row.notificationType === "post_liked") return `post_liked:${row.actorUserId}:${row.postId}`;
    if (row.notificationType === "post_commented") return `post_commented:${row.commentId}`;
    return `${row.notificationType}:${row.actorUserId}:${row.recipientUserId}`;
  });
  expect(new Set(identities).size).toBe(identities.length);
}

async function expectNoScopedOrphans(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  const [likes, comments, notifications, follows] = await Promise.all([
    db.select().from(socialPostLikes).where(inArray(socialPostLikes.userId, userIds)),
    db.select().from(socialPostComments).where(inArray(socialPostComments.userId, userIds)),
    db
      .select()
      .from(socialNotifications)
      .where(and(inArray(socialNotifications.actorUserId, userIds), isNull(socialNotifications.recipientUserId))),
    db.select().from(socialFollows).where(inArray(socialFollows.followerUserId, userIds)),
  ]);
  expect(likes.every((row) => row.postId && row.userId)).toBe(true);
  expect(comments.every((row) => row.postId && row.userId)).toBe(true);
  expect(notifications).toHaveLength(0);
  expect(follows.every((row) => row.followerUserId && row.followingUserId)).toBe(true);
}

async function countQueriesAs(viewerUserId: string, fn: (tx: RlsTx) => Promise<unknown>): Promise<number> {
  let queryCount = 0;
  const client = postgres(process.env.DATABASE_URL!, {
    prepare: false,
    debug: () => {
      queryCount++;
    },
  });
  const instrumentedDb = drizzle(client, { schema });
  try {
    return await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewerUserId, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      queryCount = 0;
      await fn(tx);
      return queryCount;
    });
  } finally {
    await client.end();
  }
}

async function explainExecutionMs(viewerUserId: string, queryName: "feed" | "notifications" | "unread"): Promise<number> {
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
  try {
    await client`begin`;
    await client`select set_config('request.jwt.claims', ${JSON.stringify({ sub: viewerUserId, role: "authenticated" })}, true)`;
    await client`set local role authenticated`;

    const rows =
      queryName === "feed"
        ? await client`
            explain (analyze, format json)
            select p.id
            from social_posts p
            join social_profiles sp on sp.user_id = p.user_id
            where (
              p.user_id = ${viewerUserId}
              or (
                p.visibility <> 'private'
                and exists (
                  select 1
                  from social_follows f
                  where f.follower_user_id = ${viewerUserId}
                    and f.following_user_id = p.user_id
                    and f.status = 'accepted'
                )
              )
            )
            order by p.created_at desc, p.id desc
            limit 21
          `
        : queryName === "notifications"
          ? await client`
              explain (analyze, format json)
              select n.id
              from social_notifications n
              join social_profiles sp on sp.user_id = n.actor_user_id
              where n.recipient_user_id = ${viewerUserId}
              order by n.created_at desc, n.id desc
              limit 21
            `
          : await client`
              explain (analyze, format json)
              select count(*)
              from social_notifications n
              where n.recipient_user_id = ${viewerUserId}
                and n.read_at is null
            `;

    await client`rollback`;
    return Number(rows[0]["QUERY PLAN"][0]["Execution Time"]);
  } catch (err) {
    await client`rollback`.catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-LOAD-A â€” concurrency and scale validation", () => {
  it(
    "20 kullanÄ±cÄ±nÄ±n aynÄ± gÃ¶nderiyi eÅŸzamanlÄ± beÄŸenmesi sayaÃ§ ve bildirimi tam tutar",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A concurrent likes");
      const [owner, ...likers] = await createTrackedUsers(CONCURRENCY + 1);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "hot like target", visibility: "public" }));

      await Promise.all(likers.map((liker) => withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id))));

      expect(await countLikes(post.id)).toBe(CONCURRENCY);
      await expectPostCountersExact(post.id);
      const notifs = await notificationsFor(owner, "post_liked");
      expect(notifs).toHaveLength(CONCURRENCY);
      expect(new Set(notifs.map((row) => row.actorUserId)).size).toBe(CONCURRENCY);
      await expectNoDuplicateNotificationsFor(owner);
      await expectNoScopedOrphans(usersToDelete);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "aynÄ± kullanÄ±cÄ±nÄ±n 20 eÅŸzamanlÄ± beÄŸenisi tek satÄ±r ve tek bildirimde kalÄ±r",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A duplicate-like race");
      const [owner, liker] = await createTrackedUsers(2);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "duplicate like target", visibility: "public" }));

      await Promise.allSettled(Array.from({ length: CONCURRENCY }, () => withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id))));

      expect(await countLikes(post.id)).toBe(1);
      await expectPostCountersExact(post.id);
      expect(await notificationsFor(owner, "post_liked")).toHaveLength(1);
      await expectNoDuplicateNotificationsFor(owner);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "eÅŸzamanlÄ± like/unlike yarÄ±ÅŸÄ±nda final iliÅŸki, sayaÃ§ ve bildirim aynÄ± gerÃ§eÄŸi sÃ¶yler",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A like/unlike race");
      const [owner, liker] = await createTrackedUsers(2);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "toggle target", visibility: "public" }));

      await withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id));
      await Promise.allSettled(
        Array.from({ length: CONCURRENCY * 2 }, (_, i) =>
          withRlsDb(liker, (tx) => (i % 2 === 0 ? unlikePostCore(tx, liker, post.id) : likePostCore(tx, liker, post.id))),
        ),
      );

      const finalLikes = await countLikes(post.id);
      expect([0, 1]).toContain(finalLikes);
      await expectPostCountersExact(post.id);
      expect(await notificationsFor(owner, "post_liked")).toHaveLength(finalLikes);
      await expectNoDuplicateNotificationsFor(owner);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "20 eÅŸzamanlÄ± yorum, yorum sayacÄ± ve yorum bildirimlerini bire bir Ã¼retir",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A concurrent comments");
      const [owner, ...commenters] = await createTrackedUsers(CONCURRENCY + 1);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "hot comment target", visibility: "public" }));

      const comments = await Promise.all(
        commenters.map((commenter, i) => withRlsDb(commenter, (tx) => createCommentCore(tx, commenter, post.id, `yorum ${i}`))),
      );

      expect(await countComments(post.id)).toBe(CONCURRENCY);
      await expectPostCountersExact(post.id);
      const notifs = await notificationsFor(owner, "post_commented");
      expect(notifs).toHaveLength(CONCURRENCY);
      expect(new Set(notifs.map((row) => row.commentId)).size).toBe(comments.length);
      await expectNoDuplicateNotificationsFor(owner);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "eÅŸzamanlÄ± yorum silme yarÄ±ÅŸÄ±nda sayaÃ§ ve bildirim lifecycle tam temizlenir",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A comment-delete race");
      const [owner, ...commenters] = await createTrackedUsers(CONCURRENCY + 1);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "delete comment target", visibility: "public" }));
      const comments = await Promise.all(
        commenters.map((commenter, i) => withRlsDb(commenter, (tx) => createCommentCore(tx, commenter, post.id, `silinecek ${i}`))),
      );

      await Promise.allSettled(
        comments.flatMap((comment, i) => [
          withRlsDb(commenters[i], (tx) => deleteCommentCore(tx, comment.id)),
          withRlsDb(owner, (tx) => deleteCommentCore(tx, comment.id)),
        ]),
      );

      expect(await countComments(post.id)).toBe(0);
      await expectPostCountersExact(post.id);
      expect(await notificationsFor(owner, "post_commented")).toHaveLength(0);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "eÅŸzamanlÄ± follow request tekrarlarÄ± tek iliÅŸki ve tek request bildirimi Ã¼retir",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A concurrent follow requests");
      const [target, follower] = await createTrackedUsers(2);
      await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { accountVisibility: "private" }));

      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, () => withRlsDb(follower, (tx) => followOrRequestCore(tx, follower, target))),
      );

      expect(results.every((result) => result.status === "fulfilled")).toBe(true);
      const rows = await followRows(follower, target);
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe("pending");
      expect(await notificationsFor(target, "follow_request")).toHaveLength(1);
      await expectNoDuplicateNotificationsFor(target);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "follow accept/cancel/reject yarÄ±ÅŸÄ± bayat ve imkansÄ±z bildirim bÄ±rakmaz",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A follow lifecycle races");
      const [target, follower] = await createTrackedUsers(2);
      await withRlsDb(target, (tx) => updateMySocialProfileCore(tx, target, { accountVisibility: "private" }));
      await withRlsDb(follower, (tx) => followOrRequestCore(tx, follower, target));

      await Promise.allSettled([
        withRlsDb(target, (tx) => acceptFollowRequestCore(tx, target, follower)),
        withRlsDb(follower, (tx) => unfollowOrCancelCore(tx, follower, target)),
        withRlsDb(target, (tx) => rejectFollowRequestCore(tx, target, follower)),
      ]);

      const rows = await followRows(follower, target);
      const hasCurrentAcceptedRelationship = rows.length === 1 && rows[0].status === "accepted";
      expect(rows.length === 0 || hasCurrentAcceptedRelationship).toBe(true);
      expect(await notificationsFor(target, "follow_request")).toHaveLength(0);
      const accepted = await notificationsFor(follower, "follow_accepted");
      expect(accepted.length).toBeLessThanOrEqual(1);
      for (const notification of accepted) {
        expect(notification.actorUserId).toBe(target);
        expect(notification.recipientUserId).toBe(follower);
      }
      await expectNoDuplicateNotificationsFor(target);
      await expectNoDuplicateNotificationsFor(follower);

      // Historical notification is not a current-relationship oracle: only the
      // social_follows row determines whether the relationship currently exists.
      if (!hasCurrentAcceptedRelationship) {
        expect(rows).toHaveLength(0);
      }
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "block ile etkileÅŸim yarÄ±ÅŸÄ± sonrasÄ± RLS gÃ¶nderi ve bildirim sÄ±zÄ±ntÄ±sÄ±na izin vermez",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A block interaction race");
      const [owner, actor] = await createTrackedUsers(2);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "block race target", visibility: "public" }));

      await Promise.allSettled([
        withRlsDb(actor, (tx) => likePostCore(tx, actor, post.id)),
        withRlsDb(actor, (tx) => createCommentCore(tx, actor, post.id, "yarÄ±ÅŸ yorumu")),
        withRlsDb(owner, (tx) => blockUserCore(tx, owner, actor)),
      ]);

      const blockRows = await db
        .select()
        .from(socialBlocks)
        .where(and(eq(socialBlocks.blockerUserId, owner), eq(socialBlocks.blockedUserId, actor)));
      expect(blockRows).toHaveLength(1);
      await expect(withRlsDb(actor, (tx) => likePostCore(tx, actor, post.id))).rejects.toThrow();
      await expect(withRlsDb(actor, (tx) => createCommentCore(tx, actor, post.id, "engel sonrasi"))).rejects.toThrow();
      await expectPostCountersExact(post.id);

      const ownerVisibleNotifications = await withRlsDb(owner, (tx) => getNotificationsCore(tx, owner));
      expect(ownerVisibleNotifications.items.some((item) => item.actor.userId === actor)).toBe(false);
      expect(await withRlsDb(owner, (tx) => getUnreadNotificationCountCore(tx, owner))).toBe(0);
      const commentsVisibleToActor = await withRlsDb(actor, (tx) => getPostCommentsCore(tx, post.id));
      expect(commentsVisibleToActor.items).toHaveLength(0);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "sÄ±cak feed fixture'Ä±nda sayfa boyutu, imleÃ§ kararlÄ±lÄ±ÄŸÄ±, query count ve EXPLAIN Ã¶lÃ§Ã¼mÃ¼ sabit kalÄ±r",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A hot feed fixture");
      const [viewer, engagementActor, ...authors] = await createTrackedUsers(27);
      expect(authors).toHaveLength(25);

      for (const author of authors) {
        await withRlsDb(viewer, (tx) => followOrRequestCore(tx, viewer, author));
      }

      const postRows = authors.flatMap((author, authorIndex) =>
        Array.from({ length: 20 }, (_, postIndex) => ({
          userId: author,
          postType: "manual" as const,
          caption: `hot-feed ${authorIndex}-${postIndex}`,
          visibility: postIndex % 5 === 0 ? ("private" as const) : postIndex % 2 === 0 ? ("followers" as const) : ("public" as const),
        })),
      );
      const posts = await db
        .insert(socialPosts)
        .values(postRows)
        .returning({ id: socialPosts.id });
      const publicPostIds = posts
        .map((post, index) => ({ id: post.id, visibility: postRows[index].visibility }))
        .filter((post) => post.visibility === "public")
        .slice(0, 20);

      await withRlsDb(engagementActor, (tx) =>
        tx
          .insert(socialPostLikes)
          .values(publicPostIds.map((post) => ({ postId: post.id, userId: engagementActor })))
          .onConflictDoNothing(),
      );
      await withRlsDb(engagementActor, (tx) =>
        tx
          .insert(socialPostComments)
          .values(publicPostIds.map((post, i) => ({ postId: post.id, userId: engagementActor, body: `hot yorum ${i}` }))),
      );

      const page1 = await withRlsDb(viewer, (tx) => getHomeFeedCore(tx, viewer));
      expect(page1.items).toHaveLength(20);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = await withRlsDb(viewer, (tx) => getHomeFeedCore(tx, viewer, { cursor: page1.nextCursor!, limit: 20 }));
      const pageIds = [...page1.items, ...page2.items].map((item) => item.id);
      expect(new Set(pageIds).size).toBe(pageIds.length);
      expect(page1.items.every((item) => item.visibility !== "private")).toBe(true);

      const feedQueryCount = await countQueriesAs(viewer, (tx) => getHomeFeedCore(tx, viewer));
      const feedExplainMs = await explainExecutionMs(viewer, "feed");
      console.info(`[SOCIAL-LOAD-A] feed query count=${feedQueryCount}; explain execution ms=${feedExplainMs.toFixed(3)}`);
      expect(feedQueryCount).toBe(1);
      expect(feedExplainMs).toBeGreaterThanOrEqual(0);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "sÄ±cak bildirim alÄ±cÄ±sÄ±nda liste/count/mark-all tek sorgu ve tek update olarak kalÄ±r",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A hot notification recipient");
      const [recipient, actor] = await createTrackedUsers(2);
      const posts = await db
        .insert(socialPosts)
        .values(Array.from({ length: 80 }, (_, i) => ({ userId: recipient, postType: "manual" as const, caption: `notif ${i}`, visibility: "public" as const })))
        .returning({ id: socialPosts.id });

      await withRlsDb(actor, (tx) =>
        tx.insert(socialPostLikes).values(posts.map((post) => ({ postId: post.id, userId: actor }))).onConflictDoNothing(),
      );

      expect(await notificationsFor(recipient, "post_liked")).toHaveLength(80);
      const listQueryCount = await countQueriesAs(recipient, (tx) => getNotificationsCore(tx, recipient));
      const unreadQueryCount = await countQueriesAs(recipient, (tx) => getUnreadNotificationCountCore(tx, recipient));
      const markAllQueryCount = await countQueriesAs(recipient, (tx) => markAllNotificationsReadCore(tx, recipient));
      const notificationExplainMs = await explainExecutionMs(recipient, "notifications");
      const unreadExplainMs = await explainExecutionMs(recipient, "unread");
      console.info(
        `[SOCIAL-LOAD-A] notification list query count=${listQueryCount}; unread query count=${unreadQueryCount}; mark-all query count=${markAllQueryCount}; list explain ms=${notificationExplainMs.toFixed(3)}; unread explain ms=${unreadExplainMs.toFixed(3)}`,
      );

      expect(listQueryCount).toBe(1);
      expect(unreadQueryCount).toBe(1);
      expect(markAllQueryCount).toBe(1);
      expect(await withRlsDb(recipient, (tx) => getUnreadNotificationCountCore(tx, recipient))).toBe(0);
    },
    LONG_TIMEOUT_MS,
  );

  it(
    "eÅŸzamanlÄ± RLS kontrolleri cross-user mutasyon, bildirim okuma ve block probing'i reddeder",
    async () => {
      if (!dbAvailable) return skipMessage("SOCIAL-LOAD-A concurrent RLS isolation");
      const [owner, actor, unrelated] = await createTrackedUsers(3);
      const post = await db.transaction((tx) => createManualPostCore(tx, owner, { caption: "rls target", visibility: "public" }));
      await withRlsDb(actor, (tx) => likePostCore(tx, actor, post.id));
      await withRlsDb(owner, (tx) => blockUserCore(tx, owner, actor));

      const [counterMutation, forgedLike, stolenNotifications, probedBlocks] = await Promise.allSettled([
        withRlsDb(unrelated, (tx) => tx.update(socialPosts).set({ likesCount: 999 }).where(eq(socialPosts.id, post.id))),
        withRlsDb(unrelated, (tx) => tx.insert(socialPostLikes).values({ postId: post.id, userId: actor })),
        withRlsDb(unrelated, (tx) => tx.select().from(socialNotifications).where(eq(socialNotifications.recipientUserId, owner))),
        withRlsDb(actor, (tx) => tx.select().from(socialBlocks).where(eq(socialBlocks.blockerUserId, owner))),
      ]);

      expect(counterMutation.status).toBe("rejected");
      expect(forgedLike.status).toBe("rejected");
      expect(stolenNotifications.status).toBe("fulfilled");
      if (stolenNotifications.status === "fulfilled") expect(stolenNotifications.value).toHaveLength(0);
      expect(probedBlocks.status).toBe("fulfilled");
      if (probedBlocks.status === "fulfilled") expect(probedBlocks.value).toHaveLength(0);
      await expectPostCountersExact(post.id);
    },
    LONG_TIMEOUT_MS,
  );
});
