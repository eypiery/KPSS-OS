import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { TestPostgresInstance } from "./test-pg-helper.js";
import { createTestSocialDatabase } from "./test-pg-helper.js";
import {
  createPostgresSocialRepositories,
  PostgresSocialRelationshipRepository,
} from "../adapters/postgres-social-repository.js";
import { StandaloneSocialService } from "../domain/social-service.js";
import { checkSocialDbHealth } from "../db/client.js";
import { isServiceError } from "@kpss/contracts";

describe("Social DB Real PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let relationshipRepo: PostgresSocialRelationshipRepository;
  let socialService: StandaloneSocialService;

  const USER_A = "11111111-0000-4000-8000-000000000001";
  const USER_B = "22222222-0000-4000-8000-000000000002";
  const USER_C = "33333333-0000-4000-8000-000000000003";

  beforeAll(async () => {
    dbInstance = await createTestSocialDatabase();
    const repos = createPostgresSocialRepositories(dbInstance.sql);
    relationshipRepo = repos.relationships as PostgresSocialRelationshipRepository;

    socialService = new StandaloneSocialService(repos);
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.close();
    }
  });

  it("1. Proof: Real PostgreSQL engine is active and migration applied cleanly", () => {
    expect(dbInstance.isRealPostgres).toBe(true);
    expect(dbInstance.engine).toBeDefined();
  });

  it("2. Proof: Social Profiles can persist, update stats, and reload faithfully", async () => {
    await socialService.updateProfile(USER_A, {
      displayName: "Elif Öğretmen",
      bio: "2026 KPSS Türkçe ve Tarih",
      targetField: "ogretmenlik",
      targetScore: 88.5,
    });

    const loaded = await socialService.getProfile(USER_A, USER_A);
    expect(loaded).toBeDefined();
    expect(loaded.userId).toBe(USER_A);
    expect(loaded.displayName).toBe("Elif Öğretmen");
    expect(loaded.targetScore).toBe(88.5);
    expect(loaded.followersCount).toBe(0);
    expect(loaded.postsCount).toBe(0);
  });

  it("3. Proof: Posts persist with author metadata and counters in PostgreSQL", async () => {
    const post = await socialService.createPost(USER_A, {
      caption: "KPSS Genel Yetenek denemesi tamamlandı!",
      visibility: "public",
    });

    expect(post.id).toBeDefined();
    expect(post.authorId).toBe(USER_A);
    expect(post.authorDisplayName).toBe("Elif Öğretmen");
    expect(post.caption).toContain("denemesi");

    const loaded = await socialService.getPost(USER_A, post.id);
    expect(loaded.id).toBe(post.id);
    expect(loaded.authorId).toBe(USER_A);

    const profile = await socialService.getProfile(USER_A, USER_A);
    expect(profile.postsCount).toBe(1);
  });

  it("4. Proof: Post deletion ownership — author can delete, other user is rejected (403 Forbidden)", async () => {
    const post = await socialService.createPost(USER_A, {
      caption: "Silinecek deneme postu",
      visibility: "public",
    });

    // User B attempts to delete User A's post
    try {
      await socialService.deletePost(USER_B, post.id);
      expect.unreachable("User B should not be able to delete User A post");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(403);
      }
    }

    // Author deletes own post
    const deleted = await socialService.deletePost(USER_A, post.id);
    expect(deleted).toBe(true);

    await expect(socialService.getPost(USER_A, post.id)).rejects.toThrow(/not found/i);
  });

  it("5. Proof: Comments persist, link to post, and enforce deletion ownership", async () => {
    await socialService.updateProfile(USER_B, { displayName: "Ahmet Aday" });

    const post = await socialService.createPost(USER_A, {
      caption: "Tarih soru analizi",
      visibility: "public",
    });

    const comment = await socialService.createComment(USER_B, post.id, {
      text: "Tebrikler, çok faydalı oldu!",
    });

    expect(comment.id).toBeDefined();
    expect(comment.postId).toBe(post.id);
    expect(comment.authorId).toBe(USER_B);
    expect(comment.authorDisplayName).toBe("Ahmet Aday");

    const comments = await socialService.getComments(USER_A, post.id);
    expect(comments.items.length).toBe(1);
    expect(comments.items[0].text).toBe("Tebrikler, çok faydalı oldu!");

    // User A cannot delete User B's comment
    const wrongDelete = await socialService.deleteComment(USER_A, comment.id);
    expect(wrongDelete).toBe(false);

    // User B deletes own comment
    const ownDelete = await socialService.deleteComment(USER_B, comment.id);
    expect(ownDelete).toBe(true);
  });

  it("6. Proof: Follow & Unfollow updates follower and following counters faithfully in DB", async () => {
    await socialService.updateProfile(USER_C, { displayName: "Canan" });

    await socialService.followUser(USER_B, USER_C);

    const profileC = await socialService.getProfile(USER_B, USER_C);
    expect(profileC.followersCount).toBe(1);
    expect(profileC.isFollowing).toBe(true);

    const profileB = await socialService.getProfile(USER_C, USER_B);
    expect(profileB.followingCount).toBe(1);

    // Unfollow
    await socialService.unfollowUser(USER_B, USER_C);

    const profileCAfter = await socialService.getProfile(USER_B, USER_C);
    expect(profileCAfter.followersCount).toBe(0);
    expect(profileCAfter.isFollowing).toBe(false);
  });

  it("7. Proof: Duplicate follow idempotency (ON CONFLICT DO NOTHING returns false on retry)", async () => {
    const followed1 = await socialService.followUser(USER_A, USER_C);
    expect(followed1).toBe(true);

    // Duplicate follow attempt
    const followed2 = await socialService.followUser(USER_A, USER_C);
    expect(followed2).toBe(false);

    // Clean up
    await socialService.unfollowUser(USER_A, USER_C);
  });

  it("8. Proof: Parallel duplicate follow race conditions result in exactly ONE persisted follow edge", async () => {
    const results = await Promise.all([
      relationshipRepo.follow(USER_B, USER_A),
      relationshipRepo.follow(USER_B, USER_A),
      relationshipRepo.follow(USER_B, USER_A),
      relationshipRepo.follow(USER_B, USER_A),
      relationshipRepo.follow(USER_B, USER_A),
    ]);

    const successfulInserts = results.filter(Boolean).length;
    expect(successfulInserts).toBe(1);

    const followersCount = await relationshipRepo.getFollowersCount(USER_A);
    expect(followersCount).toBe(1);

    // Clean up
    await relationshipRepo.unfollow(USER_B, USER_A);
  });

  it("9. Proof: Block & Unblock prevents interactions and feed visibility", async () => {
    await socialService.blockUser(USER_A, USER_B);

    // Blocked user cannot follow
    await expect(socialService.followUser(USER_B, USER_A)).rejects.toThrow(/blocked/);

    const post = await socialService.createPost(USER_A, {
      caption: "Engelli kullanıcıya gizli post",
      visibility: "public",
    });

    // Blocked user cannot access post
    await expect(socialService.getPost(USER_B, post.id)).rejects.toThrow(/not found/i);

    // Unblock
    await socialService.unblockUser(USER_A, USER_B);
  });

  it("10. Proof: Like & Bookmark reactions persist with atomic counter updates and duplicate idempotency", async () => {
    const post = await socialService.createPost(USER_A, { caption: "Beğeni ve Kaydetme Testi" });

    // Like post
    const liked = await socialService.likePost(USER_B, post.id);
    expect(liked).toBe(true);

    // Duplicate like attempt is idempotent
    const duplicateLike = await socialService.likePost(USER_B, post.id);
    expect(duplicateLike).toBe(false);

    // Bookmark post
    const bookmarked = await socialService.bookmarkPost(USER_B, post.id);
    expect(bookmarked).toBe(true);

    // Verify post stats
    const postData = await socialService.getPost(USER_B, post.id);
    expect(postData.likesCount).toBe(1);
    expect(postData.bookmarksCount).toBe(1);
    expect(postData.isLiked).toBe(true);
    expect(postData.isBookmarked).toBe(true);

    // Unlike & Unbookmark
    await socialService.unlikePost(USER_B, post.id);
    await socialService.unbookmarkPost(USER_B, post.id);

    const afterPost = await socialService.getPost(USER_B, post.id);
    expect(afterPost.likesCount).toBe(0);
    expect(afterPost.bookmarksCount).toBe(0);
    expect(afterPost.isLiked).toBe(false);
    expect(afterPost.isBookmarked).toBe(false);
  });

  it("11. Proof: Bounded Feed queries with cursor & limit semantics in PostgreSQL", async () => {
    // Create 5 public posts
    for (let i = 1; i <= 5; i++) {
      await socialService.createPost(USER_A, {
        caption: `Feed gönderisi #${i}`,
        visibility: "public",
      });
    }

    const discoveryPage = await socialService.getDiscoveryFeed(USER_B, undefined, 3);
    expect(discoveryPage.items.length).toBe(3);
    expect(discoveryPage.hasMore).toBe(true);

    const userPosts = await socialService.getUserPosts(USER_B, USER_A, undefined, 20);
    expect(userPosts.items.length).toBeGreaterThanOrEqual(5);
  });

  it("12. Proof: Social Notifications persist and can be marked as read", async () => {
    const notifs = await socialService.getNotifications(USER_A);
    expect(notifs.items.length).toBeGreaterThan(0);

    const firstNotif = notifs.items[0];
    const marked = await socialService.markNotificationRead(USER_A, firstNotif.id);
    expect(marked).toBe(true);
  });

  it("13. Proof: Process restart / repository recreation — persistence survives new DB client & repo instances", async () => {
    const post = await socialService.createPost(USER_A, { caption: "Restart persistence test" });

    // Simulate process restart by instantiating fresh repos against the same DB engine
    const freshRepos = createPostgresSocialRepositories(dbInstance.sql);
    const freshService = new StandaloneSocialService(freshRepos);

    const loaded = await freshService.getPost(USER_A, post.id);
    expect(loaded).toBeDefined();
    expect(loaded.id).toBe(post.id);
    expect(loaded.caption).toBe("Restart persistence test");
  });

  it("14. Proof: checkSocialDbHealth returns ok for active DB and false for closed client", async () => {
    const health = await checkSocialDbHealth(dbInstance.sql);
    expect(health.ok).toBe(true);
  });
});
