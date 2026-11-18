/**
 * @fileoverview Standalone Social Domain Service.
 * Authoritative business rules, cross-user authorization, bounded pagination, and relationship checks.
 */

import { randomUUID } from "node:crypto";
import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  createConflictError,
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
import {
  SOCIAL_MODERATION_RESOLUTIONS,
  SOCIAL_REPORT_STATUSES,
  SOCIAL_REPORT_TARGET_TYPES,
  type SocialModerationActionRecord,
  type SocialModerationResolution,
  type SocialReportRecord,
  type SocialReportStatus,
  type SocialReportTargetType,
  type SocialRepositories,
} from "./ports.js";
import {
  buildNotificationCreatedEnvelope,
  buildSocialOutboxRow,
  isUuid,
  type SocialNotificationFact,
} from "../events/social-outbox.js";

/** Report field bounds (the `social_reports` column widths). */
export const SOCIAL_REPORT_TARGET_ID_MAX_LENGTH = 64;
export const SOCIAL_REPORT_REASON_MAX_LENGTH = 128;
export const SOCIAL_REPORT_DESCRIPTION_MAX_LENGTH = 2000;

export interface SocialModerationResolveResult {
  report: SocialReportRecord;
  action: SocialModerationActionRecord;
}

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

    // W11-S: the comment, its counter, the inbox row and the `notification.created` outbox row commit together.
    return await this.repos.runInTransaction(async (tx) => {
      const created = await tx.comments.create(comment);
      await tx.posts.incrementComments(postId, 1);

      // Notify post author if commenter is not author
      if (post.authorId !== userId) {
        await tx.notifications.create({
          id: randomUUID(),
          userId: post.authorId,
          actorId: userId,
          actorUsername: comment.authorUsername,
          type: "comment",
          postId,
          commentId: created.id,
          isRead: false,
          createdAt: comment.createdAt,
        });
        await this.appendNotificationCreated(tx, {
          kind: "social.comment",
          sourceKey: created.id,
          recipientUserId: post.authorId,
          params: {
            actorUserId: userId,
            actorUsername: comment.authorUsername,
            postId,
            commentId: created.id,
          },
          occurredAt: comment.createdAt,
        });
      }

      return created;
    });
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

    // W11-S: the like, its counter, the inbox row and the `notification.created` outbox row commit together.
    return await this.repos.runInTransaction(async (tx) => {
      const liked = await tx.reactions.likePost(userId, postId);
      if (liked) {
        await tx.posts.incrementLikes(postId, 1);

        if (post.authorId !== userId) {
          const profile = await tx.profiles.findByUserId(userId);
          const actorUsername = profile?.username ?? `user_${userId.slice(0, 8)}`;
          const occurredAt = new Date().toISOString();
          const notification = await tx.notifications.create({
            id: randomUUID(),
            userId: post.authorId,
            actorId: userId,
            actorUsername,
            type: "like",
            postId,
            isRead: false,
            createdAt: occurredAt,
          });
          await this.appendNotificationCreated(tx, {
            kind: "social.like",
            sourceKey: notification.id,
            recipientUserId: post.authorId,
            params: { actorUserId: userId, actorUsername, postId },
            occurredAt,
          });
        }
      }
      return liked;
    });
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

    // W11-S: the follow, both counters, the inbox row and the `notification.created` outbox row commit together.
    return await this.repos.runInTransaction(async (tx) => {
      const followed = await tx.relationships.follow(followerId, targetUserId);
      if (followed) {
        // Lock the two profile rows in a fixed (sorted user id) order: follow(A→B) and follow(B→A) running at the
        // same time would otherwise lock A,B vs B,A and deadlock (40P01).
        const counterUpdates: Array<[string, { followingCount?: number; followersCount?: number }]> = [
          [followerId, { followingCount: 1 }],
          [targetUserId, { followersCount: 1 }],
        ];
        counterUpdates.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        for (const [userId, delta] of counterUpdates) {
          await tx.profiles.updateStats(userId, delta);
        }

        const profile = await tx.profiles.findByUserId(followerId);
        const actorUsername = profile?.username ?? `user_${followerId.slice(0, 8)}`;
        const occurredAt = new Date().toISOString();
        const notification = await tx.notifications.create({
          id: randomUUID(),
          userId: targetUserId,
          actorId: followerId,
          actorUsername,
          type: "follow",
          isRead: false,
          createdAt: occurredAt,
        });
        await this.appendNotificationCreated(tx, {
          kind: "social.follow",
          sourceKey: notification.id,
          recipientUserId: targetUserId,
          params: { actorUserId: followerId, actorUsername },
          occurredAt,
        });
      }
      return followed;
    });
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

  /**
   * W11-S: the report is persisted in `social_reports`; the returned id is the DB id. A duplicate report by the same
   * reporter on the same target while the first is still `pending` returns the existing id (nothing new written).
   */
  async reportContent(userId: string, request: ReportSocialContentRequest): Promise<{ success: boolean; reportId: string }> {
    if (!request.targetId || !request.reason) {
      throw createBadRequestError("Missing required report fields");
    }
    const targetType: unknown = request.targetType;
    if (typeof targetType !== "string" || !(SOCIAL_REPORT_TARGET_TYPES as readonly string[]).includes(targetType)) {
      throw createBadRequestError("Unsupported report target type");
    }
    if (typeof request.targetId !== "string" || request.targetId.length > SOCIAL_REPORT_TARGET_ID_MAX_LENGTH) {
      throw createBadRequestError("Invalid report target id");
    }
    if (typeof request.reason !== "string" || request.reason.length > SOCIAL_REPORT_REASON_MAX_LENGTH) {
      throw createBadRequestError("Invalid report reason");
    }
    const description: unknown = request.description;
    if (
      description !== undefined &&
      description !== null &&
      (typeof description !== "string" || description.length > SOCIAL_REPORT_DESCRIPTION_MAX_LENGTH)
    ) {
      throw createBadRequestError("Invalid report description");
    }

    const { id } = await this.repos.reports.createOrGetPending({
      id: randomUUID(),
      reporterUserId: userId,
      targetType: targetType as SocialReportTargetType,
      targetId: request.targetId,
      reason: request.reason,
      description: typeof description === "string" ? description : undefined,
      createdAt: new Date().toISOString(),
    });
    return { success: true, reportId: id };
  }

  // ----------------------------------------------------
  // W11-S MODERATION (Social-owned moderator role, D-W11-4)
  // ----------------------------------------------------

  /** Authz = a `social_moderators` row only (no central authz, no Core profile flag, no Account role). */
  async assertModerator(userId: string): Promise<void> {
    if (!userId || !(await this.repos.moderation.isModerator(userId))) {
      throw createForbiddenError("Moderator role required");
    }
  }

  async listReports(moderatorId: string, status: string | undefined, limit?: number): Promise<{ items: SocialReportRecord[] }> {
    await this.assertModerator(moderatorId);
    const effective = status ?? "pending";
    if (!(SOCIAL_REPORT_STATUSES as readonly string[]).includes(effective)) {
      throw createBadRequestError("Unsupported report status filter");
    }
    const items = await this.repos.reports.listByStatus(effective as SocialReportStatus, { limit });
    return { items };
  }

  async resolveReport(moderatorId: string, reportId: string, action: unknown): Promise<SocialModerationResolveResult> {
    await this.assertModerator(moderatorId);
    if (typeof action !== "string" || !(SOCIAL_MODERATION_RESOLUTIONS as readonly string[]).includes(action)) {
      throw createBadRequestError("Resolve action must be 'dismiss' or 'hide'");
    }
    const resolution = action as SocialModerationResolution;

    // Lock the report, apply the effect, close the report and audit it in ONE transaction.
    return await this.repos.runInTransaction(async (tx) => {
      const report = await tx.reports.lockById(reportId);
      if (!report) {
        throw createNotFoundError("Report not found");
      }
      if (report.status !== "pending") {
        throw createConflictError("Report is already resolved");
      }

      if (resolution === "hide") {
        if (report.targetType !== "post" && report.targetType !== "comment") {
          throw createBadRequestError("Only posts and comments can be hidden");
        }
        const hidden = await tx.moderation.hideTarget(report.targetType, report.targetId);
        if (!hidden) {
          throw createNotFoundError("Reported content not found");
        }
      }

      const status = resolution === "hide" ? "hidden" : "dismissed";
      const closed = await tx.reports.markResolved(report.id, status);
      if (!closed) {
        throw createConflictError("Report is already resolved");
      }
      const audit = await tx.moderation.recordAction({
        moderatorUserId: moderatorId,
        action: resolution,
        targetType: report.targetType,
        targetId: report.targetId,
        reportId: report.id,
      });
      return { report: { ...report, status }, action: audit };
    });
  }

  // ----------------------------------------------------
  // W11-S OUTBOX
  // ----------------------------------------------------

  /**
   * Appends one `notification.created` v1 envelope to the social outbox on the caller's transaction. An envelope
   * that does not validate throws, so the business action rolls back. DECISION (W11-S): a recipient id that is not a
   * UUID cannot be a Supabase Auth user; it is only possible in the in-memory dev/test mode (the Postgres columns are
   * `UUID`), and no outbox row is written for it.
   */
  private async appendNotificationCreated(tx: SocialRepositories, fact: SocialNotificationFact): Promise<void> {
    if (!isUuid(fact.recipientUserId)) {
      return;
    }
    const envelope = buildNotificationCreatedEnvelope(fact);
    await tx.outbox.append(buildSocialOutboxRow(envelope, new Date(fact.occurredAt)));
  }
}
