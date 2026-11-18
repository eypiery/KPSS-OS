/**
 * @fileoverview In-Memory Social Repository implementation for testing and isolated dev mode.
 *
 * W11-S: the unit of work mirrors the Postgres adapter: `runInTransaction` serializes in-memory transactions and
 * snapshots every store first; any throw restores the snapshot, so the steps are all-or-nothing.
 */

import { randomUUID } from "node:crypto";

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
  SocialReportRepository,
  SocialReportRecord,
  SocialReportStatus,
  NewSocialReport,
  SocialModerationRepository,
  SocialModerationActionRecord,
  SocialHideableTargetType,
  SocialOutboxRepository,
} from "../domain/ports.js";
import type { SocialOutboxRow } from "../events/social-outbox.js";

/** A store that can be snapshotted and restored by the in-memory unit of work. */
interface SnapshotStore {
  snapshotState(): unknown;
  restoreState(state: unknown): void;
}

function restoreMap<K, V>(target: Map<K, V>, state: unknown): void {
  target.clear();
  for (const [k, v] of state as Map<K, V>) target.set(k, v);
}

function restoreSet<V>(target: Set<V>, state: unknown): void {
  target.clear();
  for (const v of state as Set<V>) target.add(v);
}

export class InMemorySocialProfileRepository implements SocialProfileRepository, SnapshotStore {
  private readonly profiles = new Map<string, SocialProfileDto>();

  snapshotState(): unknown {
    return structuredClone(this.profiles);
  }

  restoreState(state: unknown): void {
    restoreMap(this.profiles, state);
  }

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

export class InMemorySocialRelationshipRepository implements SocialRelationshipRepository, SnapshotStore {
  private readonly follows = new Set<string>(); // "followerId:followingId"
  private readonly blocks = new Set<string>(); // "sourceId:targetId"

  snapshotState(): unknown {
    return { follows: new Set(this.follows), blocks: new Set(this.blocks) };
  }

  restoreState(state: unknown): void {
    const s = state as { follows: Set<string>; blocks: Set<string> };
    restoreSet(this.follows, s.follows);
    restoreSet(this.blocks, s.blocks);
  }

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

export class InMemorySocialPostRepository implements SocialPostRepository, SnapshotStore {
  private readonly posts = new Map<string, SocialPostDto>();
  /** W11-S: post ids hidden by moderation (excluded from every read). */
  private readonly hidden = new Set<string>();

  snapshotState(): unknown {
    return { posts: structuredClone(this.posts), hidden: new Set(this.hidden) };
  }

  restoreState(state: unknown): void {
    const s = state as { posts: Map<string, SocialPostDto>; hidden: Set<string> };
    restoreMap(this.posts, s.posts);
    restoreSet(this.hidden, s.hidden);
  }

  /** W11-S moderation `hide`; false when the post does not exist. */
  hide(postId: string): boolean {
    if (!this.posts.has(postId)) return false;
    this.hidden.add(postId);
    return true;
  }

  async create(post: SocialPostDto): Promise<SocialPostDto> {
    this.posts.set(post.id, post);
    return post;
  }

  async findById(postId: string): Promise<SocialPostDto | null> {
    if (this.hidden.has(postId)) return null;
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

  /** Visible (not hidden) posts only. */
  getAll(): SocialPostDto[] {
    return Array.from(this.posts.values()).filter((p) => !this.hidden.has(p.id));
  }
}

export class InMemorySocialCommentRepository implements SocialCommentRepository, SnapshotStore {
  private readonly comments = new Map<string, SocialCommentDto>();
  /** W11-S: comment ids hidden by moderation (excluded from every read). */
  private readonly hidden = new Set<string>();

  snapshotState(): unknown {
    return { comments: structuredClone(this.comments), hidden: new Set(this.hidden) };
  }

  restoreState(state: unknown): void {
    const s = state as { comments: Map<string, SocialCommentDto>; hidden: Set<string> };
    restoreMap(this.comments, s.comments);
    restoreSet(this.hidden, s.hidden);
  }

  /** W11-S moderation `hide`; false when the comment does not exist. */
  hide(commentId: string): boolean {
    if (!this.comments.has(commentId)) return false;
    this.hidden.add(commentId);
    return true;
  }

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
      .filter((c) => c.postId === postId && !this.hidden.has(c.id))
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

export class InMemorySocialReactionRepository implements SocialReactionRepository, SnapshotStore {
  private readonly likes = new Set<string>(); // "userId:postId"
  private readonly bookmarks = new Set<string>(); // "userId:postId"

  snapshotState(): unknown {
    return { likes: new Set(this.likes), bookmarks: new Set(this.bookmarks) };
  }

  restoreState(state: unknown): void {
    const s = state as { likes: Set<string>; bookmarks: Set<string> };
    restoreSet(this.likes, s.likes);
    restoreSet(this.bookmarks, s.bookmarks);
  }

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

export class InMemorySocialNotificationRepository implements SocialNotificationRepository, SnapshotStore {
  private readonly notifications = new Map<string, SocialNotificationDto>();

  snapshotState(): unknown {
    return structuredClone(this.notifications);
  }

  restoreState(state: unknown): void {
    restoreMap(this.notifications, state);
  }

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

// ----------------------------------------------------
// W11-S — reports, moderation, outbox, unit of work
// ----------------------------------------------------

export class InMemorySocialReportRepository implements SocialReportRepository, SnapshotStore {
  private readonly reports = new Map<string, SocialReportRecord>();

  snapshotState(): unknown {
    return structuredClone(this.reports);
  }

  restoreState(state: unknown): void {
    restoreMap(this.reports, state);
  }

  async createOrGetPending(report: NewSocialReport): Promise<{ id: string; created: boolean }> {
    for (const existing of this.reports.values()) {
      if (
        existing.status === "pending" &&
        existing.reporterUserId === report.reporterUserId &&
        existing.targetType === report.targetType &&
        existing.targetId === report.targetId
      ) {
        return { id: existing.id, created: false };
      }
    }
    this.reports.set(report.id, { ...report, status: "pending" });
    return { id: report.id, created: true };
  }

  async findById(reportId: string): Promise<SocialReportRecord | null> {
    const r = this.reports.get(reportId);
    return r ? { ...r } : null;
  }

  async lockById(reportId: string): Promise<SocialReportRecord | null> {
    // In-memory transactions are serialized by the unit of work, so a read is a lock.
    return this.findById(reportId);
  }

  async listByStatus(status: SocialReportStatus, options?: { limit?: number }): Promise<SocialReportRecord[]> {
    const limit = Math.max(1, Math.min(options?.limit ?? 50, 100));
    return Array.from(this.reports.values())
      .filter((r) => r.status === status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }

  async markResolved(reportId: string, status: Exclude<SocialReportStatus, "pending">): Promise<boolean> {
    const r = this.reports.get(reportId);
    if (!r || r.status !== "pending") return false;
    r.status = status;
    return true;
  }
}

export class InMemorySocialModerationRepository implements SocialModerationRepository, SnapshotStore {
  private readonly moderators = new Map<string, { grantedAt: string; grantedByOperator: string }>();
  private readonly actions: SocialModerationActionRecord[] = [];

  constructor(
    private readonly postRepo: InMemorySocialPostRepository,
    private readonly commentRepo: InMemorySocialCommentRepository
  ) {}

  snapshotState(): unknown {
    return { moderators: structuredClone(this.moderators), actions: structuredClone(this.actions) };
  }

  restoreState(state: unknown): void {
    const s = state as {
      moderators: Map<string, { grantedAt: string; grantedByOperator: string }>;
      actions: SocialModerationActionRecord[];
    };
    restoreMap(this.moderators, s.moderators);
    this.actions.splice(0, this.actions.length, ...s.actions);
  }

  async isModerator(userId: string): Promise<boolean> {
    return this.moderators.has(userId);
  }

  async grantModerator(userId: string, operator: string): Promise<boolean> {
    if (this.moderators.has(userId)) return false;
    this.moderators.set(userId, { grantedAt: new Date().toISOString(), grantedByOperator: operator });
    this.push({ operator, action: "grant", targetType: "moderator", targetId: userId });
    return true;
  }

  async revokeModerator(userId: string, operator: string): Promise<boolean> {
    if (!this.moderators.delete(userId)) return false;
    this.push({ operator, action: "revoke", targetType: "moderator", targetId: userId });
    return true;
  }

  async hideTarget(targetType: SocialHideableTargetType, targetId: string): Promise<boolean> {
    return targetType === "post" ? this.postRepo.hide(targetId) : this.commentRepo.hide(targetId);
  }

  async recordAction(
    action: Omit<SocialModerationActionRecord, "id" | "createdAt">
  ): Promise<SocialModerationActionRecord> {
    return this.push(action);
  }

  async listActions(options?: { targetType?: string; targetId?: string; limit?: number }): Promise<SocialModerationActionRecord[]> {
    const limit = Math.max(1, Math.min(options?.limit ?? 100, 500));
    return this.actions
      .filter((a) => (options?.targetType === undefined || a.targetType === options.targetType))
      .filter((a) => (options?.targetId === undefined || a.targetId === options.targetId))
      .slice(0, limit)
      .map((a) => ({ ...a }));
  }

  private push(action: Omit<SocialModerationActionRecord, "id" | "createdAt">): SocialModerationActionRecord {
    const record: SocialModerationActionRecord = { ...action, id: randomUUID(), createdAt: new Date().toISOString() };
    this.actions.push(record);
    return { ...record };
  }
}

export class InMemorySocialOutboxRepository implements SocialOutboxRepository, SnapshotStore {
  private readonly rows: SocialOutboxRow[] = [];

  /** Test seam (failure injection): when set, `append` throws this error and writes nothing. */
  failNextAppendWith?: Error;

  snapshotState(): unknown {
    return [...this.rows];
  }

  restoreState(state: unknown): void {
    this.rows.splice(0, this.rows.length, ...(state as SocialOutboxRow[]));
  }

  async append(row: SocialOutboxRow): Promise<void> {
    if (this.failNextAppendWith) {
      const err = this.failNextAppendWith;
      this.failNextAppendWith = undefined;
      throw err;
    }
    this.rows.push(row);
  }

  /** The rows written so far (in-memory mode only; never relayed). */
  all(): SocialOutboxRow[] {
    return [...this.rows];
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
  const reports = new InMemorySocialReportRepository();
  const moderation = new InMemorySocialModerationRepository(posts, comments);
  const outbox = new InMemorySocialOutboxRepository();

  const stores: SnapshotStore[] = [profiles, relationships, posts, comments, reactions, notifications, reports, moderation, outbox];
  let queue: Promise<unknown> = Promise.resolve();

  const repos: SocialRepositories = {
    profiles,
    relationships,
    posts,
    comments,
    reactions,
    feed,
    notifications,
    reports,
    moderation,
    outbox,
    runInTransaction: <T>(work: (tx: SocialRepositories) => Promise<T>): Promise<T> => {
      const run = async (): Promise<T> => {
        const snapshot = stores.map((store) => store.snapshotState());
        // Inside the unit of work a nested runInTransaction joins it (no second lock, no deadlock).
        const txRepos: SocialRepositories = { ...repos, runInTransaction: (inner) => inner(txRepos) };
        try {
          return await work(txRepos);
        } catch (err) {
          stores.forEach((store, i) => store.restoreState(snapshot[i]));
          throw err;
        }
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
  return repos;
}
