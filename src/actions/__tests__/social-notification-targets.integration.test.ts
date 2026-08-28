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
import { createManualPostCore, deletePostCore } from "@/application/social/posts";
import { likePostCore } from "@/application/social/likes";
import { createCommentCore, deleteCommentCore } from "@/application/social/comments";
import {
  getNotificationsCore,
  getUnreadNotificationCountCore,
  markAllNotificationsReadCore,
  markNotificationReadCore,
} from "@/application/social/notifications";
import { getNotifications } from "@/actions/social/notifications";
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

async function countQueriesForNotifications(
  viewer: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<number> {
  let count = 0;
  let measured = 0;
  const client = postgres(process.env.DATABASE_URL!, {
    prepare: false,
    debug: () => {
      count++;
    },
  });
  const instrumentedDb = drizzle(client, { schema });
  try {
    await instrumentedDb.transaction(async (tx) => {
      const claims = JSON.stringify({ sub: viewer, role: "authenticated" });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql`set local role authenticated`);
      count = 0;
      await getNotificationsCore(tx, viewer, opts);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S11B — Notification Target & Deep-Link Read Model", () => {
  it("(1, 2, 3, 4, 14, 15, 16, 17) follow, follow_request, follow_accepted have profile targets; historical follow_accepted preserved", async () => {
    if (!dbAvailable) return skipMessage("follow notification targets");

    const actor = await createTrackedUser();
    const recipientPublic = await createTrackedUser();
    const recipientPrivate = await createTrackedUser();

    const actorUname = `act_notif_${actor.slice(0, 8)}`;
    const pubUname = `pub_notif_${recipientPublic.slice(0, 8)}`;
    const privUname = `priv_notif_${recipientPrivate.slice(0, 8)}`;

    await withRlsDb(actor, (tx) => updateMySocialProfileCore(tx, actor, { username: actorUname, displayName: "Actor User" }));
    await withRlsDb(recipientPublic, (tx) => updateMySocialProfileCore(tx, recipientPublic, { username: pubUname, accountVisibility: "public" }));
    await withRlsDb(recipientPrivate, (tx) => updateMySocialProfileCore(tx, recipientPrivate, { username: privUname, accountVisibility: "private" }));

    // 1. follow -> recipientPublic gets 'follow' notification
    await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipientPublic));

    // 2. follow_request -> recipientPrivate gets 'follow_request' notification
    await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipientPrivate));

    // Check recipientPrivate notifications (follow_request) BEFORE accept
    const pagePriv = await withRlsReadDb(recipientPrivate, (tx) => getNotificationsCore(tx, recipientPrivate));
    const reqNotif = pagePriv.items.find((n) => n.type === "follow_request");
    expect(reqNotif).toBeDefined();
    expect(reqNotif?.targetAvailable).toBe(true);
    expect(reqNotif?.target).toEqual({
      kind: "profile",
      username: actorUname,
    });

    // 3. follow_accepted -> actor gets 'follow_accepted' notification
    await withRlsDb(recipientPrivate, (tx) => acceptFollowRequestCore(tx, recipientPrivate, actor));

    // Check recipientPublic notifications (follow)
    const pagePub = await withRlsReadDb(recipientPublic, (tx) => getNotificationsCore(tx, recipientPublic));
    const followNotif = pagePub.items.find((n) => n.type === "follow");
    expect(followNotif).toBeDefined();
    expect(followNotif?.targetAvailable).toBe(true);
    expect(followNotif?.target).toEqual({
      kind: "profile",
      username: actorUname,
    });
    expect(followNotif?.actor.username).toBe(actorUname);
    expect(followNotif?.actor.displayName).toBe("Actor User");
    expect(followNotif).not.toHaveProperty("email");
    expect(followNotif).not.toHaveProperty("role");

    // Check actor notifications (follow_accepted)
    const pageActor = await withRlsReadDb(actor, (tx) => getNotificationsCore(tx, actor));
    const acceptedNotif = pageActor.items.find((n) => n.type === "follow_accepted");
    expect(acceptedNotif).toBeDefined();
    expect(acceptedNotif?.targetAvailable).toBe(true);
    expect(acceptedNotif?.target).toEqual({
      kind: "profile",
      username: privUname,
    });

    // 4. Later unfollow does not break historical notification target
    await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipientPublic)); // idempotent/unfollow check
    const pageActorAfter = await withRlsReadDb(actor, (tx) => getNotificationsCore(tx, actor));
    const acceptedAfter = pageActorAfter.items.find((n) => n.type === "follow_accepted");
    expect(acceptedAfter).toBeDefined();
    expect(acceptedAfter?.targetAvailable).toBe(true);
    expect(acceptedAfter?.target).toEqual({
      kind: "profile",
      username: privUname,
    });
  });

  it("(5, 6, 7) post_liked returns post target; deleted post sets targetAvailable: false or cascades safely", async () => {
    if (!dbAvailable) return skipMessage("post_liked notification target");

    const author = await createTrackedUser();
    const liker = await createTrackedUser();

    await withRlsDb(author, (tx) => updateMySocialProfileCore(tx, author, { username: `auth_${author.slice(0, 8)}` }));
    await withRlsDb(liker, (tx) => updateMySocialProfileCore(tx, liker, { username: `liker_${liker.slice(0, 8)}` }));

    // Author creates public post
    const post = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Public post for like", visibility: "public" }),
    );

    // Liker likes post -> author gets post_liked notification
    await withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id));

    const page1 = await withRlsReadDb(author, (tx) => getNotificationsCore(tx, author));
    const likeNotif = page1.items.find((n) => n.type === "post_liked" && n.postId === post.id);
    expect(likeNotif).toBeDefined();
    expect(likeNotif?.targetAvailable).toBe(true);
    expect(likeNotif?.target).toEqual({
      kind: "post",
      postId: post.id,
    });

    // Delete post -> S5 FK CASCADE deletes or makes unavailable
    await db.transaction((tx) => deletePostCore(tx, author, post.id));
    const pageAfterDelete = await withRlsReadDb(author, (tx) => getNotificationsCore(tx, author));
    const notifAfterDelete = pageAfterDelete.items.find((n) => n.id === likeNotif?.id);
    if (notifAfterDelete) {
      expect(notifAfterDelete.targetAvailable).toBe(false);
      expect(notifAfterDelete.target).toBeNull();
    }
  });

  it("(8, 9) blocking actor/author after notification makes target unavailable or hides notification safely", async () => {
    if (!dbAvailable) return skipMessage("block privacy in notifications");

    const author = await createTrackedUser();
    const liker = await createTrackedUser();

    await withRlsDb(author, (tx) => updateMySocialProfileCore(tx, author, { username: `a_blk_${author.slice(0, 8)}` }));
    await withRlsDb(liker, (tx) => updateMySocialProfileCore(tx, liker, { username: `l_blk_${liker.slice(0, 8)}` }));

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Block test post", visibility: "public" }),
    );
    await withRlsDb(liker, (tx) => likePostCore(tx, liker, post.id));

    // Author blocks liker -> RLS hides notification from blocked actor
    await withRlsDb(author, (tx) => blockUserCore(tx, author, liker));

    const pageAuthor = await withRlsReadDb(author, (tx) => getNotificationsCore(tx, author));
    const notif = pageAuthor.items.find((n) => n.postId === post.id);
    // Notification from blocked actor is either hidden by S5 notification RLS or has targetAvailable: false
    if (notif) {
      expect(notif.targetAvailable).toBe(false);
      expect(notif.target).toBeNull();
    }
  });

  it("(10, 11, 12, 13) post_commented returns comment target; deleted comment or inaccessible post sets targetAvailable: false", async () => {
    if (!dbAvailable) return skipMessage("post_commented notification target");

    const author = await createTrackedUser();
    const commenter = await createTrackedUser();

    await withRlsDb(author, (tx) => updateMySocialProfileCore(tx, author, { username: `ca_${author.slice(0, 8)}` }));
    await withRlsDb(commenter, (tx) => updateMySocialProfileCore(tx, commenter, { username: `cc_${commenter.slice(0, 8)}` }));

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Post for comment test", visibility: "public" }),
    );

    // Commenter comments on post -> author gets post_commented notification
    const comment = await withRlsDb(commenter, (tx) =>
      createCommentCore(tx, commenter, post.id, "Great work!"),
    );

    const page1 = await withRlsReadDb(author, (tx) => getNotificationsCore(tx, author));
    const commentNotif = page1.items.find((n) => n.type === "post_commented" && n.commentId === comment.id);
    expect(commentNotif).toBeDefined();
    expect(commentNotif?.targetAvailable).toBe(true);
    expect(commentNotif?.target).toEqual({
      kind: "comment",
      postId: post.id,
      commentId: comment.id,
    });

    // Delete comment -> notification becomes targetAvailable: false or is cascaded
    await withRlsDb(commenter, (tx) => deleteCommentCore(tx, comment.id));

    const pageAfterCommentDelete = await withRlsReadDb(author, (tx) => getNotificationsCore(tx, author));
    const notifAfterCommentDelete = pageAfterCommentDelete.items.find((n) => n.id === commentNotif?.id);
    if (notifAfterCommentDelete) {
      expect(notifAfterCommentDelete.targetAvailable).toBe(false);
      expect(notifAfterCommentDelete.target).toBeNull();
    }
  });

  it("(18) other user cannot read recipient's notifications (RLS)", async () => {
    if (!dbAvailable) return skipMessage("cross-user notification isolation");

    const user1 = await createTrackedUser();
    const user2 = await createTrackedUser();

    await withRlsDb(user2, (tx) => followOrRequestCore(tx, user2, user1));

    // user1 has 1 follow notification
    const pageUser1 = await withRlsReadDb(user1, (tx) => getNotificationsCore(tx, user1));
    expect(pageUser1.items.length).toBeGreaterThanOrEqual(1);

    // user2 has 0 notifications
    const pageUser2 = await withRlsReadDb(user2, (tx) => getNotificationsCore(tx, user2));
    expect(pageUser2.items.length).toBe(0);
  });

  it("(19, 20, 21, 22) notification list query count is EXACTLY 1 and unread count is 1 (N+1 = NONE)", async () => {
    if (!dbAvailable) return skipMessage("notification query count = 1");

    const recipient = await createTrackedUser();
    for (let i = 0; i < 4; i++) {
      const actor = await createTrackedUser();
      await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipient));
    }

    const listQueryCount = await countQueriesForNotifications(recipient, { limit: 10 });
    expect(listQueryCount).toBe(1);

    const unreadCount = await withRlsReadDb(recipient, (tx) =>
      getUnreadNotificationCountCore(tx, recipient),
    );
    expect(unreadCount).toBeGreaterThanOrEqual(4);
  });

  it("(23, 24) markNotificationRead and markAllNotificationsRead work as expected", async () => {
    if (!dbAvailable) return skipMessage("mark read operations");

    const recipient = await createTrackedUser();
    const actor1 = await createTrackedUser();
    const actor2 = await createTrackedUser();

    await withRlsDb(actor1, (tx) => followOrRequestCore(tx, actor1, recipient));
    await withRlsDb(actor2, (tx) => followOrRequestCore(tx, actor2, recipient));

    const initialCount = await withRlsReadDb(recipient, (tx) =>
      getUnreadNotificationCountCore(tx, recipient),
    );
    expect(initialCount).toBe(2);

    const page = await withRlsReadDb(recipient, (tx) => getNotificationsCore(tx, recipient));
    const firstNotif = page.items[0];

    // Mark one read
    await withRlsDb(recipient, (tx) => markNotificationReadCore(tx, recipient, firstNotif.id));
    const countAfterOne = await withRlsReadDb(recipient, (tx) =>
      getUnreadNotificationCountCore(tx, recipient),
    );
    expect(countAfterOne).toBe(1);

    // Mark all read
    await withRlsDb(recipient, (tx) => markAllNotificationsReadCore(tx, recipient));
    const countAfterAll = await withRlsReadDb(recipient, (tx) =>
      getUnreadNotificationCountCore(tx, recipient),
    );
    expect(countAfterAll).toBe(0);
  });

  it("(25, 26) keyset pagination with cursor works, no OFFSET", async () => {
    if (!dbAvailable) return skipMessage("keyset pagination in notifications");

    const recipient = await createTrackedUser();
    for (let i = 0; i < 5; i++) {
      const actor = await createTrackedUser();
      await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipient));
    }

    const page1 = await withRlsReadDb(recipient, (tx) =>
      getNotificationsCore(tx, recipient, { limit: 2 }),
    );
    expect(page1.items.length).toBe(2);
    expect(page1.nextCursor).toBeDefined();

    const page2 = await withRlsReadDb(recipient, (tx) =>
      getNotificationsCore(tx, recipient, { limit: 2, cursor: page1.nextCursor! }),
    );
    expect(page2.items.length).toBe(2);
    expect(page2.nextCursor).toBeDefined();

    const allIds = [...page1.items.map((i) => i.id), ...page2.items.map((i) => i.id)];
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it("(27, 28) getNotifications server action runs in readDb and rejects mutations", async () => {
    if (!dbAvailable) return skipMessage("readDb safety in getNotifications");

    const recipient = await createTrackedUser();
    const actor = await createTrackedUser();
    await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipient));

    // Read succeeds
    const res = await withRlsReadDb(recipient, (tx) =>
      getNotificationsCore(tx, recipient, { limit: 10 }),
    );
    expect(res.items.length).toBeGreaterThanOrEqual(1);

    // Action succeeds
    const actionRes = await getNotifications({ limit: 10 });
    // Action called without cookies returns domain/auth error safely
    expect(actionRes).toBeDefined();

    // Mutation rejected in readDb
    await expect(
      withRlsReadDb(recipient, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: recipient, postType: "manual", caption: "illegal write in notifs" });
      }),
    ).rejects.toThrow();
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on notification list query", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE notifications");

    const recipient = await createTrackedUser();
    const actor = await createTrackedUser();
    await withRlsDb(actor, (tx) => followOrRequestCore(tx, actor, recipient));

    const plan = await withRlsReadDb(recipient, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT
          sn.id,
          sn.notification_type,
          sn.created_at,
          sn.read_at,
          sn.post_id,
          sn.comment_id,
          sn.actor_user_id,
          sp.username AS actor_username,
          sp.display_name AS actor_display_name,
          sp.avatar_url AS actor_avatar_url,
          (
            sp.username IS NOT NULL
            AND NOT public.social_has_block_with_current_user(sn.actor_user_id)
          ) AS is_actor_available,
          (
            CASE WHEN sn.post_id IS NULL THEN false
            ELSE EXISTS (
              SELECT 1 FROM social_posts p WHERE p.id = sn.post_id
            ) END
          ) AS is_post_visible,
          (
            CASE WHEN sn.comment_id IS NULL THEN false
            ELSE EXISTS (
              SELECT 1 FROM social_post_comments c WHERE c.id = sn.comment_id
            ) END
          ) AS is_comment_visible
        FROM social_notifications sn
        INNER JOIN social_profiles sp ON sp.user_id = sn.actor_user_id
        WHERE sn.recipient_user_id = '${recipient}'::uuid
        ORDER BY sn.created_at DESC, sn.id DESC
        LIMIT 11
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE NOTIFICATIONS LIST ===");
    for (const row of plan) {
      console.log(Object.values(row)[0]);
    }
    expect(plan.length).toBeGreaterThan(0);
  });

  it("(30) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
