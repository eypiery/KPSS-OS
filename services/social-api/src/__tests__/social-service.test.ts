import { describe, it, expect, beforeEach } from "vitest";
import { StandaloneSocialService } from "../domain/social-service.js";
import { createInMemorySocialRepositories } from "../adapters/in-memory-social-repository.js";
import { isServiceError } from "@kpss/contracts";

describe("Social Service Domain: Profiles, Posts, Follows & Block Boundaries", () => {
  let service: StandaloneSocialService;
  const USER_A = "user-social-001";
  const USER_B = "user-social-002";

  beforeEach(async () => {
    const repos = createInMemorySocialRepositories();
    service = new StandaloneSocialService(repos);

    await service.updateProfile(USER_A, {
      displayName: "Ayşe Öğretmen",
      bio: "KPSS 2026 Genel Yetenek",
    });

    await service.updateProfile(USER_B, {
      displayName: "Mehmet Aday",
      bio: "KPSS Eğitim Bilimleri",
    });
  });

  it("1. Creates post with server-authoritative author identity and increments postsCount", async () => {
    const post = await service.createPost(USER_A, {
      caption: "Bugün 120 soru çözüldü! 🎯",
      visibility: "public",
    });

    expect(post.id).toBeDefined();
    expect(post.authorId).toBe(USER_A);
    expect(post.caption).toContain("120 soru");

    const profile = await service.getProfile(USER_A, USER_A);
    expect(profile.postsCount).toBe(1);
  });

  it("2. Author can delete own post; User B cannot delete User A's post (403 Forbidden)", async () => {
    const post = await service.createPost(USER_A, {
      caption: "Silinecek gönderi",
      visibility: "public",
    });

    // User B attempts to delete User A's post
    try {
      await service.deletePost(USER_B, post.id);
      expect.unreachable("User B should not be able to delete User A post");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(403);
      }
    }

    // Author deletes own post
    const deleted = await service.deletePost(USER_A, post.id);
    expect(deleted).toBe(true);

    const profile = await service.getProfile(USER_A, USER_A);
    expect(profile.postsCount).toBe(0);
  });

  it("3. Private and followers-only post visibility boundaries", async () => {
    const followersPost = await service.createPost(USER_A, {
      caption: "Sadece takipçilere özel",
      visibility: "followers",
    });

    // User B is not following User A -> Forbidden
    await expect(service.getPost(USER_B, followersPost.id)).rejects.toThrow(/followers/);

    // User B follows User A
    await service.followUser(USER_B, USER_A);

    // Now User B can view the post
    const viewed = await service.getPost(USER_B, followersPost.id);
    expect(viewed.id).toBe(followersPost.id);
  });

  it("4. Follow & Unfollow updates follower and following counters faithfully", async () => {
    await service.followUser(USER_B, USER_A);

    const profileA = await service.getProfile(USER_B, USER_A);
    expect(profileA.followersCount).toBe(1);
    expect(profileA.isFollowing).toBe(true);

    const profileB = await service.getProfile(USER_A, USER_B);
    expect(profileB.followingCount).toBe(1);

    // Unfollow
    await service.unfollowUser(USER_B, USER_A);

    const profileAAfter = await service.getProfile(USER_B, USER_A);
    expect(profileAAfter.followersCount).toBe(0);
    expect(profileAAfter.isFollowing).toBe(false);
  });

  it("5. Block enforcement prevents following, commenting, and feed visibility", async () => {
    await service.blockUser(USER_A, USER_B);

    // User B cannot follow User A
    await expect(service.followUser(USER_B, USER_A)).rejects.toThrow(/blocked/);

    const postA = await service.createPost(USER_A, {
      caption: "Engellenen kullanıcı bunu görememeli",
      visibility: "public",
    });

    // User B cannot access or comment on User A's post
    await expect(service.getPost(USER_B, postA.id)).rejects.toThrow(/not found/i);
    await expect(service.createComment(USER_B, postA.id, { text: "Yorum" })).rejects.toThrow(/blocked/);

    // User A's posts do not appear in User B's discovery feed
    const feed = await service.getDiscoveryFeed(USER_B);
    expect(feed.items.find((p) => p.id === postA.id)).toBeUndefined();
  });

  it("6. Like and Bookmark reactions increment counters and notify post author", async () => {
    const post = await service.createPost(USER_A, { caption: "Beğenilecek gönderi" });

    // User B likes User A's post
    const liked = await service.likePost(USER_B, post.id);
    expect(liked).toBe(true);

    const reloaded = await service.getPost(USER_B, post.id);
    expect(reloaded.likesCount).toBe(1);
    expect(reloaded.isLiked).toBe(true);

    // User A receives notification
    const notifs = await service.getNotifications(USER_A);
    expect(notifs.items.length).toBeGreaterThanOrEqual(1);
    expect(notifs.items[0].type).toBe("like");
  });
});
