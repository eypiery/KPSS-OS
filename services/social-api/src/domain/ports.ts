/**
 * @fileoverview Domain Ports and Repository Interfaces for Social Service.
 * Isolates all data access contracts from specific database drivers.
 */

import type {
  SocialProfileDto,
  SocialPostDto,
  SocialCommentDto,
  SocialFeedPageDto,
  SocialNotificationDto,
} from "@kpss/contracts";

export interface SocialProfileRepository {
  findByUserId(userId: string): Promise<SocialProfileDto | null>;
  findByUsername(username: string): Promise<SocialProfileDto | null>;
  upsertProfile(profile: SocialProfileDto): Promise<SocialProfileDto>;
  updateStats(
    userId: string,
    delta: { followersCount?: number; followingCount?: number; postsCount?: number }
  ): Promise<void>;
}

export interface SocialRelationshipRepository {
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  follow(followerId: string, followingId: string): Promise<boolean>;
  unfollow(followerId: string, followingId: string): Promise<boolean>;
  isBlocked(sourceUserId: string, targetUserId: string): Promise<boolean>;
  block(sourceUserId: string, targetUserId: string): Promise<boolean>;
  unblock(sourceUserId: string, targetUserId: string): Promise<boolean>;
  getFollowersCount(userId: string): Promise<number>;
  getFollowingCount(userId: string): Promise<number>;
}

export interface SocialPostRepository {
  create(post: SocialPostDto): Promise<SocialPostDto>;
  findById(postId: string): Promise<SocialPostDto | null>;
  delete(postId: string, authorId: string): Promise<boolean>;
  incrementLikes(postId: string, delta: number): Promise<void>;
  incrementComments(postId: string, delta: number): Promise<void>;
  incrementBookmarks(postId: string, delta: number): Promise<void>;
}

export interface SocialCommentRepository {
  create(comment: SocialCommentDto): Promise<SocialCommentDto>;
  findByPostId(
    postId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<{ items: SocialCommentDto[]; nextCursor?: string }>;
  delete(commentId: string, authorId: string): Promise<boolean>;
}

export interface SocialReactionRepository {
  likePost(userId: string, postId: string): Promise<boolean>;
  unlikePost(userId: string, postId: string): Promise<boolean>;
  isLiked(userId: string, postId: string): Promise<boolean>;
  bookmarkPost(userId: string, postId: string): Promise<boolean>;
  unbookmarkPost(userId: string, postId: string): Promise<boolean>;
  isBookmarked(userId: string, postId: string): Promise<boolean>;
}

export interface SocialFeedRepository {
  getTimelineFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto>;
  getDiscoveryFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto>;
  getUserPosts(
    viewerId: string,
    authorId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto>;
}

export interface SocialNotificationRepository {
  create(notification: SocialNotificationDto): Promise<SocialNotificationDto>;
  findByUserId(
    userId: string,
    options?: { limit?: number }
  ): Promise<{ items: SocialNotificationDto[]; unreadCount: number }>;
  markAsRead(userId: string, notificationId: string): Promise<boolean>;
}

export interface SocialRepositories {
  profiles: SocialProfileRepository;
  relationships: SocialRelationshipRepository;
  posts: SocialPostRepository;
  comments: SocialCommentRepository;
  reactions: SocialReactionRepository;
  feed: SocialFeedRepository;
  notifications: SocialNotificationRepository;
}
