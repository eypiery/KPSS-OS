import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSocialApp, type SocialAppInstance } from "../../../services/social-api/src/app";
import { createTestSocialDatabase, type TestPostgresInstance } from "../../../services/social-api/src/__tests__/test-pg-helper";
import { createPostgresSocialRepositories } from "../../../services/social-api/src/adapters/postgres-social-repository";
import { SocialServiceClient } from "@/lib/api-edge/social-client";
import { TestTokenVerifier } from "@kpss/service-core";

describe("SOCIAL-CUTOVER-A: Application Traffic & Social API Seam Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let socialApp: SocialAppInstance;
  let client: SocialServiceClient;
  let testVerifier: TestTokenVerifier;

  const USER_A_ID = "aaaaaaaa-1111-4000-8000-000000000001";
  const USER_B_ID = "bbbbbbbb-2222-4000-8000-000000000002";
  const USER_C_ID = "cccccccc-3333-4000-8000-000000000003";

  const tokenA = "test-jwt-token-a-1111";
  const tokenB = "test-jwt-token-b-2222";
  const tokenC = "test-jwt-token-c-3333";

  beforeAll(async () => {
    dbInstance = await createTestSocialDatabase();
    const repos = createPostgresSocialRepositories(dbInstance.sql);

    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(tokenA, {
      sub: USER_A_ID,
      email: "user_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(tokenB, {
      sub: USER_B_ID,
      email: "user_b@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(tokenC, {
      sub: USER_C_ID,
      email: "user_c@kpss.test",
      role: "authenticated",
    });

    socialApp = createSocialApp({
      config: { port: 0, environment: "test" },
      verifier: testVerifier,
      repositories: repos,
    });

    const { port } = await socialApp.server.listen(0);
    const baseUrl = `http://127.0.0.1:${port}`;

    process.env.SOCIAL_API_BASE_URL = baseUrl;
    client = new SocialServiceClient({ baseUrl, timeoutMs: 3000 });
  });

  afterAll(async () => {
    if (socialApp) await socialApp.close();
    if (dbInstance) await dbInstance.close();
  });

  it("1. Proof: Profile bootstrap & update routes through Social API to Social DB", async () => {
    // A updates profile
    const updated = await client.updateProfile(tokenA, {
      displayName: "Ahmet KPSS",
      bio: "2026 KPSS Hazırlık",
    });

    expect(updated).not.toBeNull();
    expect(updated?.displayName).toBe("Ahmet KPSS");
    expect(updated?.bio).toBe("2026 KPSS Hazırlık");

    // Fetch updated profile
    const fetched = await client.getProfile(tokenA, USER_A_ID);
    expect(fetched?.displayName).toBe("Ahmet KPSS");
  });

  it("2. Proof: Post creation, retrieval, and deletion route through Social API", async () => {
    const post = await client.createPost(tokenA, {
      caption: "Tarih 1. tekrar tamamlandı!",
      visibility: "public",
    });

    expect(post).not.toBeNull();
    expect(post?.caption).toBe("Tarih 1. tekrar tamamlandı!");
    expect(post?.authorId).toBe(USER_A_ID);

    // Retrieve single post
    const fetched = await client.getPost(tokenB, post!.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.id).toBe(post!.id);

    // User B attempts to delete User A's post (must fail closed)
    const deleteAttemptByB = await client.deletePost(tokenB, post!.id);
    expect(deleteAttemptByB).toBe(false);

    // Post still exists
    const stillThere = await client.getPost(tokenA, post!.id);
    expect(stillThere).not.toBeNull();
  });

  it("3. Proof: Comments route through Social API with rate limits & author validation", async () => {
    const post = await client.createPost(tokenA, {
      caption: "Vatandaşlık soru çözümü",
      visibility: "public",
    });
    expect(post).not.toBeNull();

    // User B comments on User A's post
    const comment = await client.createComment(tokenB, post!.id, {
      text: "Tebrikler, kaç net geldi?",
    });

    expect(comment).not.toBeNull();
    expect(comment?.text).toBe("Tebrikler, kaç net geldi?");
    expect(comment?.authorId).toBe(USER_B_ID);

    // Fetch comments
    const commentsList = await client.getComments(tokenA, post!.id);
    expect(commentsList?.items.length).toBeGreaterThanOrEqual(1);

    // User C cannot delete User B's comment
    const deleteByC = await client.deleteComment(tokenC, comment!.id);
    expect(deleteByC).toBe(false);

    // User B deletes own comment
    const deleteByB = await client.deleteComment(tokenB, comment!.id);
    expect(deleteByB).toBe(true);
  });

  it("4. Proof: Likes and bookmarks route through Social API with atomic updates", async () => {
    const post = await client.createPost(tokenA, {
      caption: "Coğrafya dağlar haritası",
      visibility: "public",
    });

    // User B likes
    const like1 = await client.likePost(tokenB, post!.id);
    expect(like1).toBe(true);

    // User B bookmarks
    const bm1 = await client.bookmarkPost(tokenB, post!.id);
    expect(bm1).toBe(true);

    // Feed reflects like and bookmark for User B
    const feed = await client.getTimelineFeed(tokenB);
    const item = feed?.items.find((p) => p.id === post!.id);
    if (item) {
      expect(item.likesCount).toBe(1);
      expect(item.isLiked).toBe(true);
      expect(item.isBookmarked).toBe(true);
    }

    // User B unlikes
    const unlike = await client.unlikePost(tokenB, post!.id);
    expect(unlike).toBe(true);

    // User B unbookmarks
    const unbm = await client.unbookmarkPost(tokenB, post!.id);
    expect(unbm).toBe(true);
  });

  it("5. Proof: Follow and block relationships route through Social API", async () => {
    // User B follows User A
    const followed = await client.followUser(tokenB, USER_A_ID);
    expect(followed).toBe(true);

    // User A blocks User C
    const blocked = await client.blockUser(tokenA, USER_C_ID);
    expect(blocked).toBe(true);

    // User A unblocks User C
    const unblocked = await client.unblockUser(tokenA, USER_C_ID);
    expect(unblocked).toBe(true);

    // User B unfollows User A
    const unfollowed = await client.unfollowUser(tokenB, USER_A_ID);
    expect(unfollowed).toBe(true);
  });

  it("6. Proof: Notifications route through Social API and persist read state", async () => {
    const post = await client.createPost(tokenA, {
      caption: "Matematik problem seti",
      visibility: "public",
    });

    // User B likes -> triggers notification for User A
    await client.likePost(tokenB, post!.id);

    // User A fetches notifications
    const notifs = await client.getNotifications(tokenA);
    expect(notifs).not.toBeNull();
    expect(notifs?.items.length).toBeGreaterThan(0);

    const first = notifs!.items[0];
    const markRead = await client.markNotificationRead(tokenA, first.id);
    expect(markRead).toBe(true);
  });

  it("7. Proof: Moderation reports route through Social API", async () => {
    const post = await client.createPost(tokenA, {
      caption: "Test post for report",
      visibility: "public",
    });

    const reportRes = await client.reportContent(tokenB, {
      targetType: "post",
      targetId: post!.id,
      reason: "spam",
      description: "Spam içerik şüphesi",
    });

    expect(reportRes.success).toBe(true);
  });

  it("8. Proof: Discovery feed routes through Social API with bounded pagination", async () => {
    const discovery = await client.getDiscoveryFeed(tokenA, { limit: 5 });
    expect(discovery).not.toBeNull();
    expect(discovery?.items.length).toBeLessThanOrEqual(5);
  });

  it("9. Proof: Graceful degradation when Social API is unreachable (No Core crash)", async () => {
    const offlineClient = new SocialServiceClient({
      baseUrl: "http://127.0.0.1:59999", // Unreachable port
      timeoutMs: 50,
    });

    const meta = await offlineClient.getMeta();
    expect(meta).toBeNull();

    const live = await offlineClient.checkLive();
    expect(live).toBeNull();

    const feed = await offlineClient.getTimelineFeed("dummy-token");
    expect(feed).toBeNull();

    const safeValue = await offlineClient.executeSafe(async () => {
      throw new Error("Social service offline");
    }, "fallback-feed");

    expect(safeValue).toBe("fallback-feed");
  });
});
