/**
 * @fileoverview Standalone Social Domain Service.
 * Authoritative business rules, cross-user authorization, bounded pagination, and relationship checks.
 */

import { randomUUID } from "node:crypto";
import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  type SocialProfileDto,
  type SocialPostDto,
  type SocialCommentDto,
  type SocialFeedPageDto,
  type SocialNotificationDto,
  type CreateSocialPostRequest,
  type CreateSocialCommentRequest,
  type UpdateSocialProfileRequest,
  type ReportSocialContentRequest,
} from "@kpss/contracts";
import type { SocialRepositories } from "./ports.js";

export class StandaloneSocialService {
  constructor(private readonly repos: SocialRepositories) {}

  // ----------------------------------------------------
  // PROFILES
  // ----------------------------------------------------

  async getProfile(viewerId: string, targetUserId: string): Promise<SocialProfileDto> {
    const profile = await this.repos.profiles.findByUserId(targetUserId);
    if (!profile) {
      throw createNotFoundError("Profile not found");
    }

    const isFollowing = viewerId ? await this.repos.relationships.isFollowing(viewerId, targetUserId) : false;
    const isFollowedBy = viewerId ? await this.repos.relationships.isFollowing(targetUserId, viewerId) : false;
    const isBlocked = viewerId ? await this.repos.relationships.isBlocked(viewerId, targetUserId) : false;

    return {
      ...profile,
      isFollowing,
      isFollowedBy,
      isBlocked,
    };
  }

  async getProfileByUsername(viewerId: string, username: string): Promise<SocialProfileDto> {
    const profile = await this.repos.profiles.findByUsername(username);
    if (!profile) {
      throw createNotFoundError("Profile not found");
    }
    return this.getProfile(viewerId, profile.userId);
  }

  async updateProfile(userId: string, request: UpdateSocialProfileRequest): Promise<SocialProfileDto> {
    const existing = (await this.repos.profiles.findByUserId(userId)) ?? {
      userId,
      username: `user_${userId.slice(0, 8)}`,
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      createdAt: new Date().toISOString(),
    };

    const updated: SocialProfileDto = {
      ...existing,
      displayName: request.displayName ?? existing.displayName,
      bio: request.bio ?? existing.bio,
      avatarUrl: request.avatarUrl ?? existing.avatarUrl,
      targetField: request.targetField ?? existing.targetField,
      targetScore: request.targetScore ?? existing.targetScore,
    };

    return await this.repos.profiles.upsertProfile(updated);
  }

  // ----------------------------------------------------
  // POSTS
  // ----------------------------------------------------

  async createPost(userId: string, request: CreateSocialPostRequest): Promise<SocialPostDto> {
    const profile = await this.repos.profiles.findByUserId(userId);
    const authorUsername = profile?.username ?? `user_${userId.slice(0, 8)}`;

    const post: SocialPostDto = {
      id: randomUUID(),
      authorId: userId,
      authorUsername,
      authorDisplayName: profile?.displayName,
      authorAvatarUrl: profile?.avatarUrl,
      type: "manual",
      caption: request.caption?.slice(0, 2000),
      visibility: request.visibility ?? "public",
      likesCount: 0,
      commentsCount: 0,
      bookmarksCount: 0,
      createdAt: new Date().toISOString(),
    };

    const created = await this.repos.posts.create(post);
    await this.repos.profiles.updateStats(userId, { postsCount: 1 });
    return created;
  }

  async getPost(viewerId: string, postId: string): Promise<SocialPostDto> {
    const post = await this.repos.posts.findById(postId);
    if (!post) {
      throw createNotFoundError("Post not found");
    }

    if (viewerId && (await this.repos.relationships.isBlocked(viewerId, post.authorId))) {
      throw createNotFoundError("Post not found");
    }

    if (post.visibility === "private" && post.authorId !== viewerId) {
      throw createForbiddenError("Private post cannot be accessed");
    }

    if (post.visibility === "followers" && post.authorId !== viewerId) {
      const isFollowing = await this.repos.relationships.isFollowing(viewerId, post.authorId);
      if (!isFollowing) {
        throw createForbiddenError("Post is available only to followers");
      }
    }

    const isLiked = viewerId ? await this.repos.reactions.isLiked(viewerId, postId) : false;
    const isBookmarked = viewerId ? await this.repos.reactions.isBookmarked(viewerId, postId) : false;

    return {
      ...post,
      isLiked,
      isBookmarked,
    };
  }

  async deletePost(userId: string, postId: string): Promise<boolean> {
    const post = await this.repos.posts.findById(postId);
    if (!post) {
      throw createNotFoundError("Post not found");
    }
    if (post.authorId !== userId) {
      throw createForbiddenError("Cannot delete another user's post");
    }

    const deleted = await this.repos.posts.delete(postId, userId);
    if (deleted) {
      await this.repos.profiles.updateStats(userId, { postsCount: -1 });
    }
    return deleted;
  }

  // ----------------------------------------------------
  // FEED
  // ----------------------------------------------------

  async getTimelineFeed(viewerId: string, cursor?: string, limit?: number): Promise<SocialFeedPageDto> {
    return this.repos.feed.getTimelineFeed(viewerId, { cursor, limit });
  }

  async getDiscoveryFeed(viewerId: string, cursor?: string, limit?: number): Promise<SocialFeedPageDto> {
    return this.repos.feed.getDiscoveryFeed(viewerId, { cursor, limit });
  }

  async getUserPosts(viewerId: string, authorId: string, cursor?: string, limit?: number): Promise<SocialFeedPageDto> {
    return this.repos.feed.getUserPosts(viewerId, authorId, { cursor, limit });
  }

  // ----------------------------------------------------
  // COMMENTS
  // ----------------------------------------------------

  async createComment(userId: string, postId: string, request: CreateSocialCommentRequest): Promise<SocialCommentDto> {
    const post = await this.repos.posts.findById(postId);
    if (!post) {
      throw createNotFoundError("Post not found");
    }

    if (await this.repos.relationships.isBlocked(userId, post.authorId)) {
      throw createForbiddenError("Cannot comment on blocked user's post");
    }

    const text = request.text?.trim();
    if (!text || text.length === 0) {
      throw createBadRequestError("Comment text cannot be empty");
    }

    const profile = await this.repos.profiles.findByUserId(userId);
    const comment: SocialCommentDto = {
      id: randomUUID(),
      postId,
      authorId: userId,
      authorUsername: profile?.username ?? `user_${userId.slice(0, 8)}`,
      authorDisplayName: profile?.displayName,
      authorAvatarUrl: profile?.avatarUrl,
      text: text.slice(0, 1000),
      createdAt: new Date().toISOString(),
    };

    const created = await this.repos.comments.create(comment);
    await this.repos.posts.incrementComments(postId, 1);

    // Notify post author if commenter is not author
    if (post.authorId !== userId) {
      await this.repos.notifications.create({
        id: randomUUID(),
        userId: post.authorId,
        actorId: userId,
        actorUsername: comment.authorUsername,
        type: "comment",
        postId,
        commentId: created.id,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }

    return created;
  }

  async getComments(
    viewerId: string,
    postId: string,
    cursor?: string,
    limit?: number
  ): Promise<{ items: SocialCommentDto[]; nextCursor?: string }> {
    const post = await this.repos.posts.findById(postId);
    if (!post) throw createNotFoundError("Post not found");

    if (viewerId && (await this.repos.relationships.isBlocked(viewerId, post.authorId))) {
      return { items: [] };
    }

    return this.repos.comments.findByPostId(postId, { cursor, limit });
  }

  async deleteComment(userId: string, commentId: string): Promise<boolean> {
    const success = await this.repos.comments.delete(commentId, userId);
    if (!success) {
      throw createForbiddenError("Cannot delete someone else's comment or comment not found");
    }
    return true;
  }

  // ----------------------------------------------------
  // REACTIONS & BOOKMARKS
  // ----------------------------------------------------

  async likePost(userId: string, postId: string): Promise<boolean> {
    const post = await this.repos.posts.findById(postId);
    if (!post) throw createNotFoundError("Post not found");

    const liked = await this.repos.reactions.likePost(userId, postId);
    if (liked) {
      await this.repos.posts.incrementLikes(postId, 1);

      if (post.authorId !== userId) {
        const profile = await this.repos.profiles.findByUserId(userId);
        await this.repos.notifications.create({
          id: randomUUID(),
          userId: post.authorId,
          actorId: userId,
          actorUsername: profile?.username ?? `user_${userId.slice(0, 8)}`,
          type: "like",
          postId,
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
    }
    return liked;
  }

  async unlikePost(userId: string, postId: string): Promise<boolean> {
    const unliked = await this.repos.reactions.unlikePost(userId, postId);
    if (unliked) {
      await this.repos.posts.incrementLikes(postId, -1);
    }
    return unliked;
  }

  async bookmarkPost(userId: string, postId: string): Promise<boolean> {
    const post = await this.repos.posts.findById(postId);
    if (!post) throw createNotFoundError("Post not found");

    const bookmarked = await this.repos.reactions.bookmarkPost(userId, postId);
    if (bookmarked) {
      await this.repos.posts.incrementBookmarks(postId, 1);
    }
    return bookmarked;
  }

  async unbookmarkPost(userId: string, postId: string): Promise<boolean> {
    const unbookmarked = await this.repos.reactions.unbookmarkPost(userId, postId);
    if (unbookmarked) {
      await this.repos.posts.incrementBookmarks(postId, -1);
    }
    return unbookmarked;
  }

  // ----------------------------------------------------
  // RELATIONSHIPS (FOLLOW & BLOCK)
  // ----------------------------------------------------

  async followUser(followerId: string, targetUserId: string): Promise<boolean> {
    if (followerId === targetUserId) {
      throw createBadRequestError("Cannot follow yourself");
    }

    if (await this.repos.relationships.isBlocked(followerId, targetUserId)) {
      throw createForbiddenError("Cannot follow a blocked user");
    }

    const followed = await this.repos.relationships.follow(followerId, targetUserId);
    if (followed) {
      await this.repos.profiles.updateStats(followerId, { followingCount: 1 });
      await this.repos.profiles.updateStats(targetUserId, { followersCount: 1 });

      const profile = await this.repos.profiles.findByUserId(followerId);
      await this.repos.notifications.create({
        id: randomUUID(),
        userId: targetUserId,
        actorId: followerId,
        actorUsername: profile?.username ?? `user_${followerId.slice(0, 8)}`,
        type: "follow",
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }
    return followed;
  }

  async unfollowUser(followerId: string, targetUserId: string): Promise<boolean> {
    const unfollowed = await this.repos.relationships.unfollow(followerId, targetUserId);
    if (unfollowed) {
      await this.repos.profiles.updateStats(followerId, { followingCount: -1 });
      await this.repos.profiles.updateStats(targetUserId, { followersCount: -1 });
    }
    return unfollowed;
  }

  async blockUser(sourceUserId: string, targetUserId: string): Promise<boolean> {
    if (sourceUserId === targetUserId) {
      throw createBadRequestError("Cannot block yourself");
    }
    return this.repos.relationships.block(sourceUserId, targetUserId);
  }

  async unblockUser(sourceUserId: string, targetUserId: string): Promise<boolean> {
    return this.repos.relationships.unblock(sourceUserId, targetUserId);
  }

  // ----------------------------------------------------
  // NOTIFICATIONS
  // ----------------------------------------------------

  async getNotifications(
    userId: string,
    limit?: number
  ): Promise<{ items: SocialNotificationDto[]; unreadCount: number }> {
    return this.repos.notifications.findByUserId(userId, { limit });
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    return this.repos.notifications.markAsRead(userId, notificationId);
  }

  // ----------------------------------------------------
  // MODERATION & REPORTS
  // ----------------------------------------------------

  async reportContent(userId: string, request: ReportSocialContentRequest): Promise<{ success: boolean; reportId: string }> {
    if (!request.targetId || !request.reason) {
      throw createBadRequestError("Missing required report fields");
    }

    const reportId = randomUUID();
    return { success: true, reportId };
  }
}
