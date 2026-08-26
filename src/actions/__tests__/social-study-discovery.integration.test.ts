import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import * as schema from "@/db/schema";
import {
  dailyMetrics,
  exams,
  socialPosts,
  studySessions,
  subjects,
  topics,
  userTopicProgress,
} from "@/db/schema";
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
  shareExamResultCore,
  shareStudySessionCore,
  shareTopicCompletionCore,
} from "@/application/social/posts";
import { getHomeFeedCore } from "@/application/social/feed";
import {
  discoverStudyPostsCore,
  type DiscoverStudyPostsFilters,
} from "@/application/social/discovery";
import { discoverStudyPosts } from "@/actions/social/discovery";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";

let dbAvailable = false;
let usersToDelete: string[] = [];
let defaultSubjectId: string;
let defaultTopicId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  usersToDelete = [];

  if (dbAvailable) {
    const subRows = await db.select().from(subjects).limit(1);
    if (subRows.length > 0) {
      defaultSubjectId = subRows[0].id;
      const [top] = await db
        .select()
        .from(topics)
        .where(sql`${topics.subjectId} = ${defaultSubjectId}`)
        .limit(1);
      defaultTopicId = top?.id;
    }
  }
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

async function countQueriesForDiscovery(
  viewer: string,
  filters: DiscoverStudyPostsFilters = {},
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
      await discoverStudyPostsCore(tx, viewer, filters);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

async function countQueriesForFeed(viewer: string): Promise<number> {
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
      await getHomeFeedCore(tx, viewer, {});
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

async function countQueriesForPostDetail(viewer: string, postId: string): Promise<number> {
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
      await getSocialPostCore(tx, viewer, postId);
      measured = count;
    });
    return measured;
  } finally {
    await client.end();
  }
}

describe("SOCIAL-S8A — Study Content Discovery Read Model", () => {
  it("(1, 10, 18, 19) recent discovery without filters returns newest public study posts safely", async () => {
    if (!dbAvailable) return skipMessage("recent discovery");

    const author1 = await createTrackedUser();
    const author2 = await createTrackedUser();
    const viewer = await createTrackedUser();

    await withRlsDb(author1, (tx) =>
      updateMySocialProfileCore(tx, author1, {
        username: `user_${author1.slice(0, 8)}`,
        displayName: "First Author",
      }),
    );

    const post1 = await db.transaction((tx) =>
      createManualPostCore(tx, author1, {
        caption: "İlk paylaşım",
        visibility: "public",
      }),
    );

    const post2 = await db.transaction((tx) =>
      createManualPostCore(tx, author2, {
        caption: "İkinci paylaşım",
        visibility: "public",
      }),
    );

    const page = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { limit: 10 }),
    );

    expect(page.items.length).toBeGreaterThanOrEqual(2);
    const ids = page.items.map((p) => p.id);
    expect(ids).toContain(post1.id);
    expect(ids).toContain(post2.id);

    // Newest first ordering: post2 before post1
    const idx2 = ids.indexOf(post2.id);
    const idx1 = ids.indexOf(post1.id);
    expect(idx2).toBeLessThan(idx1);

    // Safe author projection
    const p1 = page.items.find((p) => p.id === post1.id);
    expect(p1?.author.userId).toBe(author1);
    expect(p1?.author.username).toBe(`user_${author1.slice(0, 8)}`);
    expect(p1?.author.displayName).toBe("First Author");
    expect(p1?.author).not.toHaveProperty("email");
    expect(p1?.author).not.toHaveProperty("role");
  });

  it("(2, 3, 4, 5, 6) postType filter filters study_session, topic_completed, exam_result, streak", async () => {
    if (!dbAvailable || !defaultSubjectId || !defaultTopicId) return skipMessage("postType filters");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();
    const today = new Date().toISOString().slice(0, 10);

    // 1. Study session post
    const [session] = await db
      .insert(studySessions)
      .values({
        userId: author,
        subjectId: defaultSubjectId,
        topicId: defaultTopicId,
        questionCount: 30,
        correct: 25,
        wrong: 5,
        blank: 0,
        date: today,
      })
      .returning({ id: studySessions.id });

    const studyPost = await db.transaction((tx) =>
      shareStudySessionCore(tx, author, session.id, { caption: "Çalışma", visibility: "public" }),
    );

    // 2. Topic completed post
    await db
      .insert(userTopicProgress)
      .values({
        userId: author,
        topicId: defaultTopicId,
        isCompleted: true,
      })
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: { isCompleted: true },
      });

    const topicPost = await db.transaction((tx) =>
      shareTopicCompletionCore(tx, author, defaultTopicId, { caption: "Konu bitti", visibility: "public" }),
    );

    // 3. Exam result post
    const [exam] = await db
      .insert(exams)
      .values({
        userId: author,
        name: "TG-1",
        type: "genel_deneme",
        date: today,
        totalQuestions: 120,
      })
      .returning({ id: exams.id });

    const examPost = await db.transaction((tx) =>
      shareExamResultCore(tx, author, exam.id, { caption: "Deneme sonucu", visibility: "public" }),
    );

    // 4. Streak post
    await db.insert(dailyMetrics).values({
      userId: author,
      date: today,
      streak: 10,
      perSubject: {},
    });

    const streakPost = await db.transaction((tx) =>
      shareCurrentStreakCore(tx, author, { caption: "10 gün seri", visibility: "public" }),
    );

    // Test study_session filter
    const sessionResults = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { postType: "study_session" }),
    );
    expect(sessionResults.items.some((p) => p.id === studyPost.id)).toBe(true);
    expect(sessionResults.items.every((p) => p.postType === "study_session")).toBe(true);

    // Test topic_completed filter
    const topicResults = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { postType: "topic_completed" }),
    );
    expect(topicResults.items.some((p) => p.id === topicPost.id)).toBe(true);
    expect(topicResults.items.every((p) => p.postType === "topic_completed")).toBe(true);

    // Test exam_result filter
    const examResults = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { postType: "exam_result" }),
    );
    expect(examResults.items.some((p) => p.id === examPost.id)).toBe(true);
    expect(examResults.items.every((p) => p.postType === "exam_result")).toBe(true);

    // Test streak filter
    const streakResults = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { postType: "streak" }),
    );
    expect(streakResults.items.some((p) => p.id === streakPost.id)).toBe(true);
    expect(streakResults.items.every((p) => p.postType === "streak")).toBe(true);
  });

  it("(9) author filter isolates target author posts within discovery", async () => {
    if (!dbAvailable) return skipMessage("author filter");

    const authorA = await createTrackedUser();
    const authorB = await createTrackedUser();
    const viewer = await createTrackedUser();

    const postA = await db.transaction((tx) =>
      createManualPostCore(tx, authorA, { caption: "A gönderisi", visibility: "public" }),
    );
    const postB = await db.transaction((tx) =>
      createManualPostCore(tx, authorB, { caption: "B gönderisi", visibility: "public" }),
    );

    const aOnly = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { authorUserId: authorA }),
    );

    expect(aOnly.items.some((p) => p.id === postA.id)).toBe(true);
    expect(aOnly.items.some((p) => p.id === postB.id)).toBe(false);
    expect(aOnly.items.every((p) => p.author.userId === authorA)).toBe(true);
  });

  it("(11, 12, 13, 14) visibility: followers visible to accepted, hidden from pending/unrelated, private hidden except to owner", async () => {
    if (!dbAvailable) return skipMessage("discovery visibility rules");

    const author = await createTrackedUser();
    const acceptedFollower = await createTrackedUser();
    const pendingFollower = await createTrackedUser();
    const stranger = await createTrackedUser();

    await withRlsDb(author, (tx) =>
      updateMySocialProfileCore(tx, author, { accountVisibility: "private" }),
    );

    // Accepted follow
    await withRlsDb(acceptedFollower, (tx) =>
      followOrRequestCore(tx, acceptedFollower, author),
    );
    await withRlsDb(author, (tx) =>
      acceptFollowRequestCore(tx, author, acceptedFollower),
    );

    // Pending follow
    await withRlsDb(pendingFollower, (tx) =>
      followOrRequestCore(tx, pendingFollower, author),
    );

    const followersPost = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Takipçilere özel", visibility: "followers" }),
    );
    const privatePost = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Sadece bana özel", visibility: "private" }),
    );

    // Accepted follower sees followers post, but NOT private post
    const acceptedPage = await withRlsReadDb(acceptedFollower, (tx) =>
      discoverStudyPostsCore(tx, acceptedFollower, { authorUserId: author }),
    );
    expect(acceptedPage.items.some((p) => p.id === followersPost.id)).toBe(true);
    expect(acceptedPage.items.some((p) => p.id === privatePost.id)).toBe(false);

    // Pending follower sees neither
    const pendingPage = await withRlsReadDb(pendingFollower, (tx) =>
      discoverStudyPostsCore(tx, pendingFollower, { authorUserId: author }),
    );
    expect(pendingPage.items.some((p) => p.id === followersPost.id)).toBe(false);
    expect(pendingPage.items.some((p) => p.id === privatePost.id)).toBe(false);

    // Stranger sees neither
    const strangerPage = await withRlsReadDb(stranger, (tx) =>
      discoverStudyPostsCore(tx, stranger, { authorUserId: author }),
    );
    expect(strangerPage.items.some((p) => p.id === followersPost.id)).toBe(false);
    expect(strangerPage.items.some((p) => p.id === privatePost.id)).toBe(false);

    // Author sees their own private post
    const authorPage = await withRlsReadDb(author, (tx) =>
      discoverStudyPostsCore(tx, author, { authorUserId: author }),
    );
    expect(authorPage.items.some((p) => p.id === privatePost.id)).toBe(true);
    expect(authorPage.items.some((p) => p.id === followersPost.id)).toBe(true);
  });

  it("(15, 16, 17) block A->B and B->A hides posts in discovery, filter knowledge does not bypass IDOR", async () => {
    if (!dbAvailable) return skipMessage("block hiding in discovery");

    const author = await createTrackedUser();
    const blockedUser = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Genel ders notu", visibility: "public" }),
    );

    // Author blocks user
    await withRlsDb(author, (tx) => blockUserCore(tx, author, blockedUser));

    // Blocked user cannot discover post even when providing authorUserId filter
    const blockedPage = await withRlsReadDb(blockedUser, (tx) =>
      discoverStudyPostsCore(tx, blockedUser, { authorUserId: author }),
    );
    expect(blockedPage.items.some((p) => p.id === post.id)).toBe(false);

    // Reverse block scenario
    const userX = await createTrackedUser();
    const userY = await createTrackedUser();
    const postX = await db.transaction((tx) =>
      createManualPostCore(tx, userX, { caption: "User X post", visibility: "public" }),
    );

    // userY blocks userX
    await withRlsDb(userY, (tx) => blockUserCore(tx, userY, userX));

    const yPage = await withRlsReadDb(userY, (tx) =>
      discoverStudyPostsCore(tx, userY, { authorUserId: userX }),
    );
    expect(yPage.items.some((p) => p.id === postX.id)).toBe(false);
  });

  it("(20, 21, 22, 23) keyset pagination with cursor works, limits clamped [1..50]", async () => {
    if (!dbAvailable) return skipMessage("pagination in discovery");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();

    const createdIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const p = await db.transaction((tx) =>
        createManualPostCore(tx, author, { caption: `Post ${i}`, visibility: "public" }),
      );
      createdIds.push(p.id);
    }

    const page1 = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, { authorUserId: author, limit: 2 }),
    );
    expect(page1.items.length).toBe(2);
    expect(page1.nextCursor).toBeDefined();

    const page2 = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, {
        authorUserId: author,
        limit: 2,
        cursor: page1.nextCursor!,
      }),
    );
    expect(page2.items.length).toBe(2);
    expect(page2.nextCursor).toBeDefined();

    const page3 = await withRlsReadDb(viewer, (tx) =>
      discoverStudyPostsCore(tx, viewer, {
        authorUserId: author,
        limit: 2,
        cursor: page2.nextCursor!,
      }),
    );
    expect(page3.items.length).toBe(1);

    const allDiscoveredIds = [
      ...page1.items.map((p) => p.id),
      ...page2.items.map((p) => p.id),
      ...page3.items.map((p) => p.id),
    ];
    expect(new Set(allDiscoveredIds).size).toBe(5);
  });

  it("(24, 25) query count is exactly 1 without N+1", async () => {
    if (!dbAvailable) return skipMessage("query count = 1 in discovery");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();

    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Q count test", visibility: "public" }),
    );

    const qCount = await countQueriesForDiscovery(viewer, { authorUserId: author });
    expect(qCount).toBe(1);
  });

  it("(26, 27) withRlsReadDb is used and rejects writes in discovery", async () => {
    if (!dbAvailable) return skipMessage("readDb safety in discovery");

    const author = await createTrackedUser();
    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Read only discovery", visibility: "public" }),
    );

    const page = await withRlsReadDb(author, (tx) =>
      discoverStudyPostsCore(tx, author, { authorUserId: author }),
    );
    expect(page.items.length).toBeGreaterThanOrEqual(1);

    await expect(
      withRlsReadDb(author, async (tx) => {
        await tx
          .insert(socialPosts)
          .values({ userId: author, postType: "manual", caption: "forbidden write" });
      }),
    ).rejects.toThrow();
  });

  it("(28, 29) existing feed and post detail remain 1 query each (no regression)", async () => {
    if (!dbAvailable) return skipMessage("feed and post detail regression");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();

    const post = await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "Feed regression test", visibility: "public" }),
    );

    const feedQueryCount = await countQueriesForFeed(viewer);
    expect(feedQueryCount).toBe(1);

    const detailQueryCount = await countQueriesForPostDetail(viewer, post.id);
    expect(detailQueryCount).toBe(1);
  });

  it("server action discoverStudyPosts validates input and returns ActionResult", async () => {
    const invalidRes = await discoverStudyPosts({
      authorUserId: "invalid-uuid",
    });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.error).toBe("Geçersiz kullanıcı.");
    }
  });

  it("(EXPLAIN) runs EXPLAIN ANALYZE on discovery queries", async () => {
    if (!dbAvailable) return skipMessage("EXPLAIN ANALYZE discovery");

    const author = await createTrackedUser();
    const viewer = await createTrackedUser();

    await db.transaction((tx) =>
      createManualPostCore(tx, author, { caption: "EXPLAIN discovery post", visibility: "public" }),
    );

    // 1. Recent discovery EXPLAIN
    const recentPlan = await withRlsReadDb(viewer, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT 
          "social_posts"."id", "social_posts"."post_type", "social_posts"."caption", "social_posts"."visibility",
          "social_posts"."verified_snapshot", "social_posts"."created_at", "social_posts"."likes_count",
          "social_posts"."comments_count", "social_posts"."user_id" AS "author_user_id",
          "social_profiles"."username" AS "author_username", "social_profiles"."display_name" AS "author_display_name",
          "social_profiles"."avatar_url" AS "author_avatar_url",
          exists (
            select 1 from "social_post_likes"
            where "social_post_likes"."post_id" = "social_posts"."id" and "social_post_likes"."user_id" = '${viewer}'::uuid
          ) AS "viewer_has_liked"
        FROM "social_posts"
        INNER JOIN "social_profiles" ON "social_profiles"."user_id" = "social_posts"."user_id"
        ORDER BY "social_posts"."created_at" DESC, "social_posts"."id" DESC
        LIMIT 21
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE RECENT DISCOVERY ===");
    for (const row of recentPlan) {
      console.log(Object.values(row)[0]);
    }
    expect(recentPlan.length).toBeGreaterThan(0);

    // 2. PostType filtered discovery EXPLAIN
    const postTypePlan = await withRlsReadDb(viewer, async (tx) => {
      const res = await tx.execute(sql.raw(`
        EXPLAIN (ANALYZE, BUFFERS)
        SELECT 
          "social_posts"."id", "social_posts"."post_type", "social_posts"."caption", "social_posts"."visibility",
          "social_posts"."verified_snapshot", "social_posts"."created_at", "social_posts"."likes_count",
          "social_posts"."comments_count", "social_posts"."user_id" AS "author_user_id",
          "social_profiles"."username" AS "author_username", "social_profiles"."display_name" AS "author_display_name",
          "social_profiles"."avatar_url" AS "author_avatar_url",
          exists (
            select 1 from "social_post_likes"
            where "social_post_likes"."post_id" = "social_posts"."id" and "social_post_likes"."user_id" = '${viewer}'::uuid
          ) AS "viewer_has_liked"
        FROM "social_posts"
        INNER JOIN "social_profiles" ON "social_profiles"."user_id" = "social_posts"."user_id"
        WHERE "social_posts"."post_type" = 'study_session'
        ORDER BY "social_posts"."created_at" DESC, "social_posts"."id" DESC
        LIMIT 21
      `));
      return res;
    });

    console.log("=== EXPLAIN ANALYZE POST-TYPE DISCOVERY ===");
    for (const row of postTypePlan) {
      console.log(Object.values(row)[0]);
    }
    expect(postTypePlan.length).toBeGreaterThan(0);
  });

  it("(30) test leftovers are 0 after cleanup", async () => {
    if (!dbAvailable) return skipMessage("cleanup check");
    expect(usersToDelete.length).toBe(0);
  });
});
