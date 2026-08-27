/**
 * @fileoverview Data Transfer Objects (DTOs) and contracts for KPSS-OS Social Service.
 * Strict boundary: zero database schemas, zero secrets, zero server actions.
 */

import type { ComponentHealthCheck, HealthStatus } from "./game.js";

export type SocialPostVisibility = "public" | "followers" | "private";
export type SocialPostType = "manual" | "study_session" | "topic_completion" | "exam_result" | "streak";

export interface SocialProfileDto {
  userId: string;
  username: string;
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  targetField?: string;
  targetScore?: number;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  isFollowing?: boolean;
  isFollowedBy?: boolean;
  isBlocked?: boolean;
  createdAt: string;
}

export interface SocialPostDto {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  type: SocialPostType;
  caption?: string;
  visibility: SocialPostVisibility;
  likesCount: number;
  commentsCount: number;
  bookmarksCount: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface SocialCommentDto {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  text: string;
  createdAt: string;
}

export interface SocialFeedPageDto {
  items: SocialPostDto[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface SocialRelationshipStatusDto {
  targetUserId: string;
  isFollowing: boolean;
  isFollowedBy: boolean;
  isBlocked: boolean;
}

export interface SocialNotificationDto {
  id: string;
  userId: string;
  actorId: string;
  actorUsername: string;
  type: "like" | "comment" | "follow" | "mention";
  postId?: string;
  commentId?: string;
  isRead: boolean;
  createdAt: string;
}

// Request contracts
export interface CreateSocialPostRequest {
  caption?: string;
  visibility?: SocialPostVisibility;
}

export interface CreateSocialCommentRequest {
  text: string;
}

export interface UpdateSocialProfileRequest {
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
  targetField?: string;
  targetScore?: number;
}

export interface ReportSocialContentRequest {
  targetType: "post" | "comment" | "profile";
  targetId: string;
  reason: string;
  description?: string;
}

export interface SocialHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

export interface SocialMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    profiles: boolean;
    feed: boolean;
    posts: boolean;
    comments: boolean;
    reactions: boolean;
    bookmarks: boolean;
    notifications: boolean;
  };
}
