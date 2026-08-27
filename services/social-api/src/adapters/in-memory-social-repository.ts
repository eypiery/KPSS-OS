/**
 * @fileoverview In-Memory Social Repository implementation for testing and isolated dev mode.
 */

import type {
  SocialProfileDto,
  SocialPostDto,
  SocialCommentDto,
  SocialFeedPageDto,
  SocialNotificationDto,
} from "@kpss/contracts";
import type {
  SocialRepositories,
  SocialProfileRepository,
  SocialRelationshipRepository,
  SocialPostRepository,
  SocialCommentRepository,
  SocialReactionRepository,
  SocialFeedRepository,
  SocialNotificationRepository,
} from "../domain/ports.js";

export class InMemorySocialProfileRepository implements SocialProfileRepository {
  private readonly profiles = new Map<string, SocialProfileDto>();

  async findByUserId(userId: string): Promise<SocialProfileDto | null> {
    return this.profiles.get(userId) ?? null;
  }

  async findByUsername(username: string): Promise<SocialProfileDto | null> {
    for (const p of this.profiles.values()) {
      if (p.username.toLowerCase() === username.toLowerCase()) return p;
    }
    return null;
  }

  async upsertProfile(profile: SocialProfileDto): Promise<SocialProfileDto> {
    this.profiles.set(profile.userId, profile);
    return profile;
  }

  async updateStats(
    userId: string,
    delta: { followersCount?: number; followingCount?: number; postsCount?: number }
  ): Promise<void> {
    const p = this.profiles.get(userId);
    if (!p) return;
    if (delta.followersCount !== undefined) p.followersCount = Math.max(0, p.followersCount + delta.followersCount);
    if (delta.followingCount !== undefined) p.followingCount = Math.max(0, p.followingCount + delta.followingCount);
    if (delta.postsCount !== undefined) p.postsCount = Math.max(0, p.postsCount + delta.postsCount);
  }
}

export class InMemorySocialRelationshipRepository implements SocialRelationshipRepository {
  private readonly follows = new Set<string>(); // "followerId:followingId"
  private readonly blocks = new Set<string>(); // "sourceId:targetId"

  private followKey(follower: string, following: string) {
    return `${follower}:${following}`;
  }

  private blockKey(source: string, target: string) {
    return `${source}:${target}`;
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    return this.follows.has(this.followKey(followerId, followingId));
  }

  async follow(followerId: string, followingId: string): Promise<boolean> {
    const key = this.followKey(followerId, followingId);
    if (this.follows.has(key)) return false;
    this.follows.add(key);
    return true;
  }

  async unfollow(followerId: string, followingId: string): Promise<boolean> {
    return this.follows.delete(this.followKey(followerId, followingId));
  }

  async isBlocked(sourceUserId: string, targetUserId: string): Promise<boolean> {
    return (
      this.blocks.has(this.blockKey(sourceUserId, targetUserId)) ||
      this.blocks.has(this.blockKey(targetUserId, sourceUserId))
    );
  }

  async block(sourceUserId: string, targetUserId: string): Promise<boolean> {
    this.follows.delete(this.followKey(sourceUserId, targetUserId));
    this.follows.delete(this.followKey(targetUserId, sourceUserId));
    this.blocks.add(this.blockKey(sourceUserId, targetUserId));
    return true;
  }

  async unblock(sourceUserId: string, targetUserId: string): Promise<boolean> {
    return this.blocks.delete(this.blockKey(sourceUserId, targetUserId));
  }

  async getFollowersCount(userId: string): Promise<number> {
    let count = 0;
    for (const key of this.follows) {
      if (key.endsWith(`:${userId}`)) count++;
    }
    return count;
  }

  async getFollowingCount(userId: string): Promise<number> {
    let count = 0;
    for (const key of this.follows) {
      if (key.startsWith(`${userId}:`)) count++;
    }
    return count;
  }
}

export class InMemorySocialPostRepository implements SocialPostRepository {
  private readonly posts = new Map<string, SocialPostDto>();

  async create(post: SocialPostDto): Promise<SocialPostDto> {
    this.posts.set(post.id, post);
    return post;
  }

  async findById(postId: string): Promise<SocialPostDto | null> {
    return this.posts.get(postId) ?? null;
  }

  async delete(postId: string, authorId: string): Promise<boolean> {
    const post = this.posts.get(postId);
    if (!post || post.authorId !== authorId) return false;
    return this.posts.delete(postId);
  }

  async incrementLikes(postId: string, delta: number): Promise<void> {
    const p = this.posts.get(postId);
    if (p) p.likesCount = Math.max(0, p.likesCount + delta);
  }

  async incrementComments(postId: string, delta: number): Promise<void> {
    const p = this.posts.get(postId);
    if (p) p.commentsCount = Math.max(0, p.commentsCount + delta);
  }

  async incrementBookmarks(postId: string, delta: number): Promise<void> {
    const p = this.posts.get(postId);
    if (p) p.bookmarksCount = Math.max(0, p.bookmarksCount + delta);
  }

  getAll(): SocialPostDto[] {
    return Array.from(this.posts.values());
  }
}

export class InMemorySocialCommentRepository implements SocialCommentRepository {
  private readonly comments = new Map<string, SocialCommentDto>();

  async create(comment: SocialCommentDto): Promise<SocialCommentDto> {
    this.comments.set(comment.id, comment);
    return comment;
  }

  async findByPostId(
    postId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<{ items: SocialCommentDto[]; nextCursor?: string }> {
    const limit = options?.limit ?? 20;
    const postComments = Array.from(this.comments.values())
      .filter((c) => c.postId === postId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const items = postComments.slice(0, limit);
    return { items };
  }

  async delete(commentId: string, authorId: string): Promise<boolean> {
    const c = this.comments.get(commentId);
    if (!c || c.authorId !== authorId) return false;
    return this.comments.delete(commentId);
  }
}

export class InMemorySocialReactionRepository implements SocialReactionRepository {
  private readonly likes = new Set<string>(); // "userId:postId"
  private readonly bookmarks = new Set<string>(); // "userId:postId"

  private key(userId: string, postId: string) {
    return `${userId}:${postId}`;
  }

  async likePost(userId: string, postId: string): Promise<boolean> {
    const k = this.key(userId, postId);
    if (this.likes.has(k)) return false;
    this.likes.add(k);
    return true;
  }

  async unlikePost(userId: string, postId: string): Promise<boolean> {
    return this.likes.delete(this.key(userId, postId));
  }

  async isLiked(userId: string, postId: string): Promise<boolean> {
    return this.likes.has(this.key(userId, postId));
  }

  async bookmarkPost(userId: string, postId: string): Promise<boolean> {
    const k = this.key(userId, postId);
    if (this.bookmarks.has(k)) return false;
    this.bookmarks.add(k);
    return true;
  }

  async unbookmarkPost(userId: string, postId: string): Promise<boolean> {
    return this.bookmarks.delete(this.key(userId, postId));
  }

  async isBookmarked(userId: string, postId: string): Promise<boolean> {
    return this.bookmarks.has(this.key(userId, postId));
  }
}

export class InMemorySocialFeedRepository implements SocialFeedRepository {
  constructor(
    private readonly postRepo: InMemorySocialPostRepository,
    private readonly relRepo: InMemorySocialRelationshipRepository,
    private readonly reactionRepo: InMemorySocialReactionRepository
  ) {}

  async getTimelineFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);
    const allPosts = this.postRepo.getAll();
    const visible: SocialPostDto[] = [];

    for (const post of allPosts) {
      if (await this.relRepo.isBlocked(viewerId, post.authorId)) continue;
      const isFollowing = await this.relRepo.isFollowing(viewerId, post.authorId);
      if (post.authorId === viewerId || isFollowing || post.visibility === "public") {
        visible.push({
          ...post,
          isLiked: await this.reactionRepo.isLiked(viewerId, post.id),
          isBookmarked: await this.reactionRepo.isBookmarked(viewerId, post.id),
        });
      }
    }

    visible.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const items = visible.slice(0, limit);
    return { items, hasMore: visible.length > limit };
  }

  async getDiscoveryFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);
    const allPosts = this.postRepo.getAll();
    const publicPosts: SocialPostDto[] = [];

    for (const post of allPosts) {
      if (await this.relRepo.isBlocked(viewerId, post.authorId)) continue;
      if (post.visibility === "public") {
        publicPosts.push({
          ...post,
          isLiked: await this.reactionRepo.isLiked(viewerId, post.id),
          isBookmarked: await this.reactionRepo.isBookmarked(viewerId, post.id),
        });
      }
    }

    publicPosts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const items = publicPosts.slice(0, limit);
    return { items, hasMore: publicPosts.length > limit };
  }

  async getUserPosts(
    viewerId: string,
    authorId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);
    if (await this.relRepo.isBlocked(viewerId, authorId)) {
      return { items: [], hasMore: false };
    }

    const isFollowing = await this.relRepo.isFollowing(viewerId, authorId);
    const allPosts = this.postRepo.getAll().filter((p) => p.authorId === authorId);
    const visible: SocialPostDto[] = [];

    for (const post of allPosts) {
      if (post.authorId === viewerId || post.visibility === "public" || (post.visibility === "followers" && isFollowing)) {
        visible.push({
          ...post,
          isLiked: await this.reactionRepo.isLiked(viewerId, post.id),
          isBookmarked: await this.reactionRepo.isBookmarked(viewerId, post.id),
        });
      }
    }

    visible.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const items = visible.slice(0, limit);
    return { items, hasMore: visible.length > limit };
  }
}

export class InMemorySocialNotificationRepository implements SocialNotificationRepository {
  private readonly notifications = new Map<string, SocialNotificationDto>();

  async create(notification: SocialNotificationDto): Promise<SocialNotificationDto> {
    this.notifications.set(notification.id, notification);
    return notification;
  }

  async findByUserId(
    userId: string,
    options?: { limit?: number }
  ): Promise<{ items: SocialNotificationDto[]; unreadCount: number }> {
    const limit = options?.limit ?? 30;
    const userNotifications = Array.from(this.notifications.values())
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const unreadCount = userNotifications.filter((n) => !n.isRead).length;
    const items = userNotifications.slice(0, limit);
    return { items, unreadCount };
  }

  async markAsRead(userId: string, notificationId: string): Promise<boolean> {
    const n = this.notifications.get(notificationId);
    if (!n || n.userId !== userId) return false;
    n.isRead = true;
    return true;
  }
}

export function createInMemorySocialRepositories(): SocialRepositories {
  const profiles = new InMemorySocialProfileRepository();
  const relationships = new InMemorySocialRelationshipRepository();
  const posts = new InMemorySocialPostRepository();
  const comments = new InMemorySocialCommentRepository();
  const reactions = new InMemorySocialReactionRepository();
  const feed = new InMemorySocialFeedRepository(posts, relationships, reactions);
  const notifications = new InMemorySocialNotificationRepository();

  return {
    profiles,
    relationships,
    posts,
    comments,
    reactions,
    feed,
    notifications,
  };
}
