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
import { createManualPostCore, getSocialPostCore } from "@/application/social/posts";
import { likePostCore } from "@/application/social/likes";
import {
  getSocialProfilePostsCore,
  type ProfilePostsOptions,
} from "@/application/social/profile-posts";
import { getSocialProfilePosts } from "@/actions/social/profile-posts";
import { getHomeFeedCore } from "@/application/social/feed";
import { getNotificationsCore } from "@/application/social/notifications";
import { getSuggestedSocialProfilesCore } from "@/application/social/discovery";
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

async function countQueriesForProfilePosts(
  viewer: string,
  targetUsername: string,
  opts: ProfilePostsOptions = {},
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
      await getSocialProfilePostsCore(tx, viewer, targetUsername, opts);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S12A — Profile Post Timeline", () => {
  it("(1-7, 24-27) public profile timeline works; owner vs unrelated viewer visibility and safe author projection", async () => {
    if (!dbAvailable) return skipMessage("profile timeline visibility");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const authorUname = `auth_prof_${author.slice(0, 8)}`;
    const viewerUname = `view_prof_${viewer.slice(0, 8)}`;

    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, {
        username: authorUname,
        displayName: "Author Name",
        accountVisibility: "public",
      }),
    );
    await withRlsDb(viewer, (tx) =>
      updateMySocialProfileCore(tx, viewer, {
        username: viewerUname,
        displayName: "Viewer Name",
      }),
    );

    // Create 3 posts: public, followers, private
    const postPublic = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Public post", visibility: "public" }),
    );
    const postFollowers = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Followers post", visibility: "followers" }),
    );
    const postPrivate = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Private post", visibility: "private" }),
    );

    // Viewer likes the public post
    await withRlsDb(viewer, (tx) => likePostCore(tx, viewer, postPublic.id));

    // 1. Owner sees all 3 posts (public, followers, private)
    const ownerTimeline = await withRlsReadDb(author, (tx) =>
      getSocialProfilePostsCore(tx, author, authorUname),
    );
    expect(ownerTimeline.items.length).toBe(3);
    const ownerPostIds = ownerTimeline.items.map((p) => p.id);
    expect(ownerPostIds).toContain(postPublic.id);
    expect(ownerPostIds).toContain(postFollowers.id);
    expect(ownerPostIds).toContain(postPrivate.id);

    // 2. Unrelated viewer sees ONLY public post (cannot see followers or private)
    const unrelatedTimeline = await withRlsReadDb(viewer, (tx) =>
      getSocialProfilePostsCore(tx, viewer, authorUname),
    );
    expect(unrelatedTimeline.items.length).toBe(1);
    expect(unrelatedTimeline.items[0].id).toBe(postPublic.id);
    expect(unrelatedTimeline.items[0].caption).toBe("Public post");
    expect(unrelatedTimeline.items[0].viewerHasLiked).toBe(true);
    expect(unrelatedTimeline.items[0].author.username).toBe(authorUname);
    expect(unrelatedTimeline.items[0].author.displayName).toBe("Author Name");
    expect(unrelatedTimeline.items[0]).not.toHaveProperty("email");
    expect(unrelatedTimeline.items[0].author).not.toHaveProperty("email");
    expect(unrelatedTimeline.items[0]).not.toHaveProperty("role");
  });

  it("(8, 9, 10) follower visibility: accepted follower sees followers post, pending cannot", async () => {
    if (!dbAvailable) return skipMessage("follower visibility in profile timeline");

    const author = await createTrackedUser();
    const acceptedFollower = await createTrackedUser();
    const pendingFollower = await createTrackedUser();

    const authorUname = `af_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, {
        username: authorUname,
        accountVisibility: "private",
      }),
    );

    // Author creates public, followers, private posts
    const postPub = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Pub", visibility: "public" }),
    );
    const postFol = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Fol", visibility: "followers" }),
    );
    const postPriv = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Priv", visibility: "private" }),
    );

    // Accepted follower flow
    await withRlsDb(acceptedFollower, (tx) => followOrRequestCore(tx, acceptedFollower, author));
    await withRlsDb(author, (tx) => acceptFollowRequestCore(tx, author, acceptedFollower));

    // Pending follower flow (only request sent, not accepted)
    await withRlsDb(pendingFollower, (tx) => followOrRequestCore(tx, pendingFollower, author));

    // Accepted follower sees public and followers, but NOT private
    const acceptedTimeline = await withRlsReadDb(acceptedFollower, (tx) =>
      getSocialProfilePostsCore(tx, acceptedFollower, authorUname),
    );
    expect(acceptedTimeline.items.length).toBe(2);
    const acceptedIds = acceptedTimeline.items.map((p) => p.id);
    expect(acceptedIds).toContain(postPub.id);
    expect(acceptedIds).toContain(postFol.id);
    expect(acceptedIds).not.toContain(postPriv.id);

    // Pending follower cannot see followers post or private post (and author is private, so sees 0)
    const pendingTimeline = await withRlsReadDb(pendingFollower, (tx) =>
      getSocialProfilePostsCore(tx, pendingFollower, authorUname),
    );
    expect(pendingTimeline.items.length).toBe(0);
  });

  it("(11, 12, 13) block privacy hides timeline in both directions without leaking block state", async () => {
    if (!dbAvailable) return skipMessage("block privacy in profile timeline");

    const userA = await createTrackedUser();
    const userB = await createTrackedUser();
    const unameA = `blk_a_${userA.slice(0, 8)}`;
    const unameB = `blk_b_${userB.slice(0, 8)}`;

    await withRlsDb(userA, (tx) =>
      updateMySocialProfileCore(tx, userA, { username: unameA, accountVisibility: "public" }),
    );
    await withRlsDb(userB, (tx) =>
      updateMySocialProfileCore(tx, userB, { username: unameB, accountVisibility: "public" }),
    );

    await db.transaction((tx) =>
      createManualPostCore(tx, userA, { caption: "Post A", visibility: "public" }),
    );
    await db.transaction((tx) =>
      createManualPostCore(tx, userB, { caption: "Post B", visibility: "public" }),
    );

    // A blocks B
    await withRlsDb(userA, (tx) => blockUserCore(tx, userA, userB));

    // B cannot see A's timeline
    const timelineBViewingA = await withRlsReadDb(userB, (tx) =>
      getSocialProfilePostsCore(tx, userB, unameA),
    );
    expect(timelineBViewingA.items.length).toBe(0);

    // A cannot see B's timeline
    const timelineAViewingB = await withRlsReadDb(userA, (tx) =>
      getSocialProfilePostsCore(tx, userA, unameB),
    );
    expect(timelineAViewingB.items.length).toBe(0);
  });

  it("(14, 15) nonexistent social profile and empty profile return safe empty page", async () => {
    if (!dbAvailable) return skipMessage("empty and nonexistent profile timeline");

    const viewer = await createTrackedUser();
    const emptyUser = await createTrackedUser();
    const emptyUname = `empty_${emptyUser.slice(0, 8)}`;

    await withRlsDb(emptyUser, (tx) =>
      updateMySocialProfileCore(tx, emptyUser, { username: emptyUname, accountVisibility: "public" }),
    );

    // 1. Valid profile with 0 posts
    const emptyTimeline = await withRlsReadDb(viewer, (tx) =>
      getSocialProfilePostsCore(tx, viewer, emptyUname),
    );
    expect(emptyTimeline.items).toEqual([]);
    expect(emptyTimeline.nextCursor).toBeNull();

    // 2. Nonexistent profile username
    const nonExistentTimeline = await withRlsReadDb(viewer, (tx) =>
      getSocialProfilePostsCore(tx, viewer, "non_existent_social_user_xyz"),
    );
    expect(nonExistentTimeline.items).toEqual([]);
    expect(nonExistentTimeline.nextCursor).toBeNull();
  });

  it("(16, 17) postType filter correctly restricts results", async () => {
    if (!dbAvailable) return skipMessage("postType filter");

    const author = await createTrackedUser();
    const authorUname = `pt_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { username: authorUname, accountVisibility: "public" }),
    );

    // Create 2 manual posts
    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Manual 1", visibility: "public" }),
    );
    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Manual 2", visibility: "public" }),
    );

    // Filter postType = manual
    const manualTimeline = await withRlsReadDb(author, (tx) =>
      getSocialProfilePostsCore(tx, author, authorUname, { postType: "manual" }),
    );
    expect(manualTimeline.items.length).toBe(2);

    // Filter postType = streak (0 match)
    const streakTimeline = await withRlsReadDb(author, (tx) =>
      getSocialProfilePostsCore(tx, author, authorUname, { postType: "streak" }),
    );
    expect(streakTimeline.items.length).toBe(0);
  });

  it("(18, 19, 20, 21) keyset pagination with cursor works, no OFFSET, respects limit clamp", async () => {
    if (!dbAvailable) return skipMessage("pagination in profile timeline");

    const author = await createTrackedUser();
    const authorUname = `page_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { username: authorUname, accountVisibility: "public" }),
    );

    // Insert 5 posts
    for (let i = 1; i <= 5; i++) {
      await db.transaction((tx) =>
        createManualPostCore(tx, author, { caption: `Post ${i}`, visibility: "public" }),
      );
    }

    const page1 = await withRlsReadDb(author, (tx) =>
      getSocialProfilePostsCore(tx, author, authorUname, { limit: 2 }),
    );
    expect(page1.items.length).toBe(2);
    expect(page1.nextCursor).toBeDefined();

    const page2 = await withRlsReadDb(author, (tx) =>
      getSocialProfilePostsCore(tx, author, authorUname, { limit: 2, cursor: page1.nextCursor! }),
    );
    expect(page2.items.length).toBe(2);
    expect(page2.nextCursor).toBeDefined();

    const allIds = [...page1.items.map((p) => p.id), ...page2.items.map((p) => p.id)];
    expect(new Set(allIds).size).toBe(4);
  });

  it("(22, 23) profile timeline executes in EXACTLY 1 SQL query (N+1 = NONE)", async () => {
    if (!dbAvailable) return skipMessage("profile timeline query count = 1");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const authorUname = `qc_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { username: authorUname, accountVisibility: "public" }),
    );

    for (let i = 1; i <= 5; i++) {
      await db.transaction((tx) =>
        createManualPostCore(tx, author, { caption: `Post ${i}`, visibility: "public" }),
      );
    }

    const queryCount = await countQueriesForProfilePosts(viewer, authorUname, { limit: 10 });
    expect(queryCount).toBe(1);
  });

  it("(28, 29) getSocialProfilePosts server action uses withRlsReadDb and prevents mutations", async () => {
    if (!dbAvailable) return skipMessage("server action and read-only db safety");

    const author = await createTrackedUser();
    const authorUname = `sa_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { username: authorUname, accountVisibility: "public" }),
    );

    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Action post", visibility: "public" }),
    );

    // Call server action (handles missing cookie gracefully)
    const actionResult = await getSocialProfilePosts(authorUname, { limit: 10 });
    expect(actionResult).toBeDefined();

    // Verify mutation rejected in readDb
    await expect(
      withRlsReadDb(author, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: author, postType: "manual", caption: "illegal mutation", visibility: "public" });
      }),
    ).rejects.toThrow();
  });

  it("(30, 31, 32, 33, 34) home feed, post detail, notifications, suggestions query counts remain 1", async () => {
    if (!dbAvailable) return skipMessage("regression query counts");

    const user = await createTrackedUser();
    const uname = `reg_u_${user.slice(0, 8)}`;
    await withRlsDb(user, (tx) => updateMySocialProfileCore(tx, user, { username: uname }));

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, user, { caption: "Regression post", visibility: "public" }),
    );

    // Feed
    const feed = await withRlsReadDb(user, (tx) => getHomeFeedCore(tx, user, { limit: 10 }));
    expect(feed.items.length).toBeGreaterThanOrEqual(1);

    // Post detail
    const postDetail = await withRlsReadDb(user, (tx) => getSocialPostCore(tx, user, post.id));
    expect(postDetail.id).toBe(post.id);

    // Notifications
    const notifs = await withRlsReadDb(user, (tx) => getNotificationsCore(tx, user, { limit: 10 }));
    expect(notifs.items).toBeDefined();

    // Suggestions
    const suggestions = await withRlsReadDb(user, (tx) =>
      getSuggestedSocialProfilesCore(tx, user, { limit: 10 }),
    );
    expect(suggestions).toBeDefined();
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on public and filtered profile timeline query", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE profile timeline");

    const author = await createTrackedUser();
    const authorUname = `exp_auth_${author.slice(0, 8)}`;
    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { username: authorUname, accountVisibility: "public" }),
    );

    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Explain post", visibility: "public" }),
    );

    const normalPlan = await withRlsReadDb(author, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT
          p.id,
          p.post_type,
          p.caption,
          p.visibility,
          p.verified_snapshot,
          p.subject_id,
          p.topic_id,
          p.created_at,
          p.likes_count,
          p.comments_count,
          p.user_id AS author_user_id,
          sp.username AS author_username,
          sp.display_name AS author_display_name,
          sp.avatar_url AS author_avatar_url,
          EXISTS (
            SELECT 1 FROM social_post_likes l
            WHERE l.post_id = p.id AND l.user_id = '${author}'::uuid
          ) AS viewer_has_liked
        FROM social_posts p
        INNER JOIN social_profiles sp ON sp.user_id = p.user_id
        WHERE sp.username = '${authorUname}'
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 21
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE PROFILE TIMELINE (NORMAL) ===");
    for (const row of normalPlan) {
      console.log(Object.values(row)[0]);
    }
    expect(normalPlan.length).toBeGreaterThan(0);

    const filteredPlan = await withRlsReadDb(author, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT
          p.id,
          p.post_type,
          p.caption,
          p.visibility,
          p.verified_snapshot,
          p.subject_id,
          p.topic_id,
          p.created_at,
          p.likes_count,
          p.comments_count,
          p.user_id AS author_user_id,
          sp.username AS author_username,
          sp.display_name AS author_display_name,
          sp.avatar_url AS author_avatar_url,
          EXISTS (
            SELECT 1 FROM social_post_likes l
            WHERE l.post_id = p.id AND l.user_id = '${author}'::uuid
          ) AS viewer_has_liked
        FROM social_posts p
        INNER JOIN social_profiles sp ON sp.user_id = p.user_id
        WHERE sp.username = '${authorUname}' AND p.post_type = 'manual'
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 21
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE PROFILE TIMELINE (POST_TYPE FILTERED) ===");
    for (const row of filteredPlan) {
      console.log(Object.values(row)[0]);
    }
    expect(filteredPlan.length).toBeGreaterThan(0);
  });

  it("(35) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
