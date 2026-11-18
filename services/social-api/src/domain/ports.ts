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
import type { SocialOutboxRow } from "../events/social-outbox.js";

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

// ----------------------------------------------------
// W11-S — moderation, persisted reports, social outbox (D-W11-2, D-W11-4)
// ----------------------------------------------------

export const SOCIAL_REPORT_TARGET_TYPES = ["post", "comment", "profile"] as const;
export type SocialReportTargetType = (typeof SOCIAL_REPORT_TARGET_TYPES)[number];

export const SOCIAL_REPORT_STATUSES = ["pending", "dismissed", "hidden"] as const;
export type SocialReportStatus = (typeof SOCIAL_REPORT_STATUSES)[number];

export const SOCIAL_MODERATION_RESOLUTIONS = ["dismiss", "hide"] as const;
export type SocialModerationResolution = (typeof SOCIAL_MODERATION_RESOLUTIONS)[number];

/** Content a moderator can hide (a profile cannot be hidden in v1). */
export type SocialHideableTargetType = "post" | "comment";

export interface SocialReportRecord {
  id: string;
  reporterUserId: string;
  targetType: SocialReportTargetType;
  targetId: string;
  reason: string;
  description?: string;
  status: SocialReportStatus;
  createdAt: string;
}

export interface NewSocialReport {
  id: string;
  reporterUserId: string;
  targetType: SocialReportTargetType;
  targetId: string;
  reason: string;
  description?: string;
  createdAt: string;
}

export interface SocialReportRepository {
  /**
   * Persists a pending report, or returns the id of the reporter's existing PENDING report on the same target
   * (dedup on `(reporter, target_type, target_id)` while status is `pending`).
   */
  createOrGetPending(report: NewSocialReport): Promise<{ id: string; created: boolean }>;
  findById(reportId: string): Promise<SocialReportRecord | null>;
  /** Inside a transaction: reads the report and locks it until commit (`FOR UPDATE`). */
  lockById(reportId: string): Promise<SocialReportRecord | null>;
  listByStatus(status: SocialReportStatus, options?: { limit?: number }): Promise<SocialReportRecord[]>;
  /** Moves a PENDING report to a terminal status; false when it is not pending (or missing). */
  markResolved(reportId: string, status: Exclude<SocialReportStatus, "pending">): Promise<boolean>;
}

export type SocialModerationActionKind = "grant" | "revoke" | "dismiss" | "hide";

export interface SocialModerationActionRecord {
  id: string;
  moderatorUserId?: string;
  operator?: string;
  action: SocialModerationActionKind;
  targetType: string;
  targetId: string;
  reportId?: string;
  createdAt: string;
}

export interface SocialModerationRepository {
  isModerator(userId: string): Promise<boolean>;
  /** Operator-only (CLI). Grants the role and audits it; false when already a moderator (nothing written). */
  grantModerator(userId: string, operator: string): Promise<boolean>;
  /** Operator-only (CLI). Revokes the role and audits it; false when not a moderator (nothing written). */
  revokeModerator(userId: string, operator: string): Promise<boolean>;
  /** Sets `hidden_at` on the target (idempotent); false when the target does not exist. */
  hideTarget(targetType: SocialHideableTargetType, targetId: string): Promise<boolean>;
  recordAction(action: Omit<SocialModerationActionRecord, "id" | "createdAt">): Promise<SocialModerationActionRecord>;
  listActions(options?: { targetType?: string; targetId?: string; limit?: number }): Promise<SocialModerationActionRecord[]>;
}

/** The social outbox port (`social_outbox`); rows are written in the business transaction and never read here. */
export interface SocialOutboxRepository {
  append(row: SocialOutboxRow): Promise<void>;
}

export interface SocialRepositories {
  profiles: SocialProfileRepository;
  relationships: SocialRelationshipRepository;
  posts: SocialPostRepository;
  comments: SocialCommentRepository;
  reactions: SocialReactionRepository;
  feed: SocialFeedRepository;
  notifications: SocialNotificationRepository;
  reports: SocialReportRepository;
  moderation: SocialModerationRepository;
  outbox: SocialOutboxRepository;
  /**
   * Unit of work (W11-S): runs `work` in ONE transaction with repositories bound to it. Postgres: one `sql.begin`;
   * in-memory: the same steps, all-or-nothing (state restored on any throw).
   */
  runInTransaction<T>(work: (tx: SocialRepositories) => Promise<T>): Promise<T>;
}
