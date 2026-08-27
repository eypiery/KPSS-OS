/**
 * @fileoverview PostgreSQL implementation of Social Domain Repositories.
 * Physical Isolation: Executes against dedicated Social PostgreSQL instance only.
 */

import type postgres from "postgres";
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

// Helper for mapping DB profile row
function mapProfileRow(row: Record<string, unknown>): SocialProfileDto {
  return {
    userId: String(row.user_id),
    username: String(row.username ?? `user_${String(row.user_id).slice(0, 8)}`),
    displayName: row.display_name ? String(row.display_name) : undefined,
    bio: row.bio ? String(row.bio) : undefined,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : undefined,
    targetField: row.target_field ? String(row.target_field) : undefined,
    targetScore: row.target_score !== null && row.target_score !== undefined ? Number(row.target_score) : undefined,
    followersCount: Number(row.followers_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
    postsCount: Number(row.posts_count ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

// Helper for mapping DB post row
function mapPostRow(row: Record<string, unknown>): SocialPostDto {
  return {
    id: String(row.id),
    authorId: String(row.user_id),
    authorUsername: String(row.author_username ?? `user_${String(row.user_id).slice(0, 8)}`),
    authorDisplayName: row.author_display_name ? String(row.author_display_name) : undefined,
    authorAvatarUrl: row.author_avatar_url ? String(row.author_avatar_url) : undefined,
    type: (row.post_type as SocialPostDto["type"]) ?? "manual",
    caption: row.caption ? String(row.caption) : undefined,
    visibility: (row.visibility as SocialPostDto["visibility"]) ?? "public",
    likesCount: Number(row.likes_count ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    bookmarksCount: Number(row.bookmarks_count ?? 0),
    isLiked: Boolean(row.is_liked),
    isBookmarked: Boolean(row.is_bookmarked),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

// Helper for mapping DB comment row
function mapCommentRow(row: Record<string, unknown>): SocialCommentDto {
  return {
    id: String(row.id),
    postId: String(row.post_id),
    authorId: String(row.user_id),
    authorUsername: String(row.author_username ?? `user_${String(row.user_id).slice(0, 8)}`),
    authorDisplayName: row.author_display_name ? String(row.author_display_name) : undefined,
    authorAvatarUrl: row.author_avatar_url ? String(row.author_avatar_url) : undefined,
    text: String(row.body),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export class PostgresSocialProfileRepository implements SocialProfileRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async findByUserId(userId: string): Promise<SocialProfileDto | null> {
    const rows = await this.sql`
      SELECT * FROM social_profiles WHERE user_id = ${userId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapProfileRow(rows[0]);
  }

  async findByUsername(username: string): Promise<SocialProfileDto | null> {
    const rows = await this.sql`
      SELECT * FROM social_profiles WHERE LOWER(username) = LOWER(${username})
    `;
    if (rows.length === 0) return null;
    return mapProfileRow(rows[0]);
  }

  async upsertProfile(profile: SocialProfileDto): Promise<SocialProfileDto> {
    const rows = await this.sql`
      INSERT INTO social_profiles (
        user_id, username, display_name, bio, avatar_url,
        target_field, target_score, followers_count, following_count, posts_count, updated_at
      ) VALUES (
        ${profile.userId}::uuid, ${profile.username}, ${profile.displayName ?? null},
        ${profile.bio ?? null}, ${profile.avatarUrl ?? null}, ${profile.targetField ?? null},
        ${profile.targetScore ?? null}, ${profile.followersCount}, ${profile.followingCount},
        ${profile.postsCount}, NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        username = EXCLUDED.username,
        display_name = EXCLUDED.display_name,
        bio = EXCLUDED.bio,
        avatar_url = EXCLUDED.avatar_url,
        target_field = EXCLUDED.target_field,
        target_score = EXCLUDED.target_score,
        updated_at = NOW()
      RETURNING *
    `;
    return mapProfileRow(rows[0]);
  }

  async updateStats(
    userId: string,
    delta: { followersCount?: number; followingCount?: number; postsCount?: number }
  ): Promise<void> {
    await this.sql`
      UPDATE social_profiles SET
        followers_count = GREATEST(0, followers_count + ${delta.followersCount ?? 0}),
        following_count = GREATEST(0, following_count + ${delta.followingCount ?? 0}),
        posts_count = GREATEST(0, posts_count + ${delta.postsCount ?? 0}),
        updated_at = NOW()
      WHERE user_id = ${userId}::uuid
    `;
  }
}

export class PostgresSocialRelationshipRepository implements SocialRelationshipRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM social_follows
      WHERE follower_user_id = ${followerId}::uuid
        AND following_user_id = ${followingId}::uuid
        AND status = 'accepted'
    `;
    return rows.length > 0;
  }

  async follow(followerId: string, followingId: string): Promise<boolean> {
    if (followerId === followingId) return false;
    const rows = await this.sql`
      INSERT INTO social_follows (follower_user_id, following_user_id, status)
      VALUES (${followerId}::uuid, ${followingId}::uuid, 'accepted')
      ON CONFLICT (follower_user_id, following_user_id) DO NOTHING
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async unfollow(followerId: string, followingId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_follows
      WHERE follower_user_id = ${followerId}::uuid
        AND following_user_id = ${followingId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async isBlocked(sourceUserId: string, targetUserId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM social_blocks
      WHERE (blocker_user_id = ${sourceUserId}::uuid AND blocked_user_id = ${targetUserId}::uuid)
         OR (blocker_user_id = ${targetUserId}::uuid AND blocked_user_id = ${sourceUserId}::uuid)
    `;
    return rows.length > 0;
  }

  async block(sourceUserId: string, targetUserId: string): Promise<boolean> {
    if (sourceUserId === targetUserId) return false;
    await this.sql`
      DELETE FROM social_follows
      WHERE (follower_user_id = ${sourceUserId}::uuid AND following_user_id = ${targetUserId}::uuid)
         OR (follower_user_id = ${targetUserId}::uuid AND following_user_id = ${sourceUserId}::uuid)
    `;
    const rows = await this.sql`
      INSERT INTO social_blocks (blocker_user_id, blocked_user_id)
      VALUES (${sourceUserId}::uuid, ${targetUserId}::uuid)
      ON CONFLICT (blocker_user_id, blocked_user_id) DO NOTHING
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async unblock(sourceUserId: string, targetUserId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_blocks
      WHERE blocker_user_id = ${sourceUserId}::uuid
        AND blocked_user_id = ${targetUserId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async getFollowersCount(userId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int as count FROM social_follows
      WHERE following_user_id = ${userId}::uuid AND status = 'accepted'
    `;
    return Number(rows[0]?.count ?? 0);
  }

  async getFollowingCount(userId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int as count FROM social_follows
      WHERE follower_user_id = ${userId}::uuid AND status = 'accepted'
    `;
    return Number(rows[0]?.count ?? 0);
  }
}

export class PostgresSocialPostRepository implements SocialPostRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async create(post: SocialPostDto): Promise<SocialPostDto> {
    const rows = await this.sql`
      INSERT INTO social_posts (
        id, user_id, post_type, caption, visibility, likes_count, comments_count, bookmarks_count, created_at
      ) VALUES (
        ${post.id}::uuid, ${post.authorId}::uuid, ${post.type}, ${post.caption ?? null},
        ${post.visibility}, ${post.likesCount}, ${post.commentsCount}, ${post.bookmarksCount}, ${post.createdAt}::timestamptz
      )
      RETURNING *
    `;

    const profileRows = await this.sql`
      SELECT username, display_name, avatar_url FROM social_profiles WHERE user_id = ${post.authorId}::uuid
    `;

    const row = rows[0];
    const prof = profileRows[0];
    return mapPostRow({
      ...row,
      author_username: prof?.username ?? post.authorUsername,
      author_display_name: prof?.display_name ?? post.authorDisplayName,
      author_avatar_url: prof?.avatar_url ?? post.authorAvatarUrl,
    });
  }

  async findById(postId: string): Promise<SocialPostDto | null> {
    const rows = await this.sql`
      SELECT p.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url
      FROM social_posts p
      LEFT JOIN social_profiles prof ON p.user_id = prof.user_id
      WHERE p.id = ${postId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapPostRow(rows[0]);
  }

  async delete(postId: string, authorId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_posts
      WHERE id = ${postId}::uuid AND user_id = ${authorId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async incrementLikes(postId: string, delta: number): Promise<void> {
    await this.sql`
      UPDATE social_posts
      SET likes_count = GREATEST(0, likes_count + ${delta})
      WHERE id = ${postId}::uuid
    `;
  }

  async incrementComments(postId: string, delta: number): Promise<void> {
    await this.sql`
      UPDATE social_posts
      SET comments_count = GREATEST(0, comments_count + ${delta})
      WHERE id = ${postId}::uuid
    `;
  }

  async incrementBookmarks(postId: string, delta: number): Promise<void> {
    await this.sql`
      UPDATE social_posts
      SET bookmarks_count = GREATEST(0, bookmarks_count + ${delta})
      WHERE id = ${postId}::uuid
    `;
  }
}

export class PostgresSocialCommentRepository implements SocialCommentRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async create(comment: SocialCommentDto): Promise<SocialCommentDto> {
    const rows = await this.sql`
      INSERT INTO social_post_comments (
        id, post_id, user_id, body, created_at
      ) VALUES (
        ${comment.id}::uuid, ${comment.postId}::uuid, ${comment.authorId}::uuid, ${comment.text}, ${comment.createdAt}::timestamptz
      )
      RETURNING *
    `;

    const profileRows = await this.sql`
      SELECT username, display_name, avatar_url FROM social_profiles WHERE user_id = ${comment.authorId}::uuid
    `;

    const prof = profileRows[0];
    return mapCommentRow({
      ...rows[0],
      author_username: prof?.username ?? comment.authorUsername,
      author_display_name: prof?.display_name ?? comment.authorDisplayName,
      author_avatar_url: prof?.avatar_url ?? comment.authorAvatarUrl,
    });
  }

  async findByPostId(
    postId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<{ items: SocialCommentDto[]; nextCursor?: string }> {
    const limit = Math.min(options?.limit ?? 20, 50);
    const rows = await this.sql`
      SELECT c.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url
      FROM social_post_comments c
      LEFT JOIN social_profiles prof ON c.user_id = prof.user_id
      WHERE c.post_id = ${postId}::uuid
      ORDER BY c.created_at ASC
      LIMIT ${limit}
    `;

    const items = rows.map((r) => mapCommentRow(r));
    return { items };
  }

  async delete(commentId: string, authorId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_post_comments
      WHERE id = ${commentId}::uuid AND user_id = ${authorId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }
}

export class PostgresSocialReactionRepository implements SocialReactionRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async likePost(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      INSERT INTO social_post_likes (user_id, post_id)
      VALUES (${userId}::uuid, ${postId}::uuid)
      ON CONFLICT (user_id, post_id) DO NOTHING
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async unlikePost(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_post_likes
      WHERE user_id = ${userId}::uuid AND post_id = ${postId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async isLiked(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM social_post_likes
      WHERE user_id = ${userId}::uuid AND post_id = ${postId}::uuid
    `;
    return rows.length > 0;
  }

  async bookmarkPost(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      INSERT INTO social_post_bookmarks (user_id, post_id)
      VALUES (${userId}::uuid, ${postId}::uuid)
      ON CONFLICT (user_id, post_id) DO NOTHING
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async unbookmarkPost(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM social_post_bookmarks
      WHERE user_id = ${userId}::uuid AND post_id = ${postId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }

  async isBookmarked(userId: string, postId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM social_post_bookmarks
      WHERE user_id = ${userId}::uuid AND post_id = ${postId}::uuid
    `;
    return rows.length > 0;
  }
}

export class PostgresSocialFeedRepository implements SocialFeedRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async getTimelineFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);

    const rows = await this.sql`
      SELECT p.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url,
        EXISTS(SELECT 1 FROM social_post_likes l WHERE l.post_id = p.id AND l.user_id = ${viewerId}::uuid) as is_liked,
        EXISTS(SELECT 1 FROM social_post_bookmarks b WHERE b.post_id = p.id AND b.user_id = ${viewerId}::uuid) as is_bookmarked
      FROM social_posts p
      LEFT JOIN social_profiles prof ON p.user_id = prof.user_id
      WHERE (
        p.user_id = ${viewerId}::uuid
        OR p.visibility = 'public'
        OR (p.visibility = 'followers' AND EXISTS (
          SELECT 1 FROM social_follows f WHERE f.follower_user_id = ${viewerId}::uuid AND f.following_user_id = p.user_id AND f.status = 'accepted'
        ))
      )
      AND NOT EXISTS (
        SELECT 1 FROM social_blocks bl
        WHERE (bl.blocker_user_id = ${viewerId}::uuid AND bl.blocked_user_id = p.user_id)
           OR (bl.blocker_user_id = p.user_id AND bl.blocked_user_id = ${viewerId}::uuid)
      )
      ORDER BY p.created_at DESC
      LIMIT ${limit + 1}
    `;

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((r) => mapPostRow(r));
    return { items, hasMore };
  }

  async getDiscoveryFeed(
    viewerId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);
    const validViewer = viewerId && viewerId.length > 0;

    const rows = validViewer
      ? await this.sql`
          SELECT p.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url,
            EXISTS(SELECT 1 FROM social_post_likes l WHERE l.post_id = p.id AND l.user_id = ${viewerId}::uuid) as is_liked,
            EXISTS(SELECT 1 FROM social_post_bookmarks b WHERE b.post_id = p.id AND b.user_id = ${viewerId}::uuid) as is_bookmarked
          FROM social_posts p
          LEFT JOIN social_profiles prof ON p.user_id = prof.user_id
          WHERE p.visibility = 'public'
            AND NOT EXISTS (
              SELECT 1 FROM social_blocks bl
              WHERE (bl.blocker_user_id = ${viewerId}::uuid AND bl.blocked_user_id = p.user_id)
                 OR (bl.blocker_user_id = p.user_id AND bl.blocked_user_id = ${viewerId}::uuid)
            )
          ORDER BY p.created_at DESC
          LIMIT ${limit + 1}
        `
      : await this.sql`
          SELECT p.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url,
            FALSE as is_liked,
            FALSE as is_bookmarked
          FROM social_posts p
          LEFT JOIN social_profiles prof ON p.user_id = prof.user_id
          WHERE p.visibility = 'public'
          ORDER BY p.created_at DESC
          LIMIT ${limit + 1}
        `;

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((r) => mapPostRow(r));
    return { items, hasMore };
  }

  async getUserPosts(
    viewerId: string,
    authorId: string,
    options?: { cursor?: string; limit?: number }
  ): Promise<SocialFeedPageDto> {
    const limit = Math.min(options?.limit ?? 20, 50);
    const isSelf = viewerId === authorId;

    const rows = await this.sql`
      SELECT p.*, prof.username as author_username, prof.display_name as author_display_name, prof.avatar_url as author_avatar_url,
        EXISTS(SELECT 1 FROM social_post_likes l WHERE l.post_id = p.id AND l.user_id = ${viewerId}::uuid) as is_liked,
        EXISTS(SELECT 1 FROM social_post_bookmarks b WHERE b.post_id = p.id AND b.user_id = ${viewerId}::uuid) as is_bookmarked
      FROM social_posts p
      LEFT JOIN social_profiles prof ON p.user_id = prof.user_id
      WHERE p.user_id = ${authorId}::uuid
        AND (
          ${isSelf} = TRUE
          OR p.visibility = 'public'
          OR (p.visibility = 'followers' AND EXISTS (
            SELECT 1 FROM social_follows f WHERE f.follower_user_id = ${viewerId}::uuid AND f.following_user_id = ${authorId}::uuid AND f.status = 'accepted'
          ))
        )
        AND NOT EXISTS (
          SELECT 1 FROM social_blocks bl
          WHERE (bl.blocker_user_id = ${viewerId}::uuid AND bl.blocked_user_id = ${authorId}::uuid)
             OR (bl.blocker_user_id = ${authorId}::uuid AND bl.blocked_user_id = ${viewerId}::uuid)
        )
      ORDER BY p.created_at DESC
      LIMIT ${limit + 1}
    `;

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((r) => mapPostRow(r));
    return { items, hasMore };
  }
}

export class PostgresSocialNotificationRepository implements SocialNotificationRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async create(notification: SocialNotificationDto): Promise<SocialNotificationDto> {
    const rows = await this.sql`
      INSERT INTO social_notifications (
        id, user_id, actor_id, actor_username, type, post_id, comment_id, is_read, created_at
      ) VALUES (
        ${notification.id}::uuid, ${notification.userId}::uuid, ${notification.actorId}::uuid,
        ${notification.actorUsername}, ${notification.type}, ${notification.postId ?? null}::uuid,
        ${notification.commentId ?? null}::uuid, ${notification.isRead}, ${notification.createdAt}::timestamptz
      )
      RETURNING *
    `;

    const r = rows[0];
    return {
      id: String(r.id),
      userId: String(r.user_id),
      actorId: String(r.actor_id),
      actorUsername: String(r.actor_username),
      type: r.type as SocialNotificationDto["type"],
      postId: r.post_id ? String(r.post_id) : undefined,
      commentId: r.comment_id ? String(r.comment_id) : undefined,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    };
  }

  async findByUserId(
    userId: string,
    options?: { limit?: number }
  ): Promise<{ items: SocialNotificationDto[]; unreadCount: number }> {
    const limit = Math.min(options?.limit ?? 30, 100);
    const rows = await this.sql`
      SELECT * FROM social_notifications
      WHERE user_id = ${userId}::uuid
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;

    const countRows = await this.sql`
      SELECT COUNT(*)::int as count FROM social_notifications
      WHERE user_id = ${userId}::uuid AND is_read = FALSE
    `;

    const items: SocialNotificationDto[] = rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      actorId: String(r.actor_id),
      actorUsername: String(r.actor_username),
      type: r.type as SocialNotificationDto["type"],
      postId: r.post_id ? String(r.post_id) : undefined,
      commentId: r.comment_id ? String(r.comment_id) : undefined,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));

    return {
      items,
      unreadCount: Number(countRows[0]?.count ?? 0),
    };
  }

  async markAsRead(userId: string, notificationId: string): Promise<boolean> {
    const rows = await this.sql`
      UPDATE social_notifications
      SET is_read = TRUE
      WHERE id = ${notificationId}::uuid AND user_id = ${userId}::uuid
      RETURNING 1
    `;
    return rows.length > 0;
  }
}

export function createPostgresSocialRepositories(sql: postgres.Sql): SocialRepositories {
  return {
    profiles: new PostgresSocialProfileRepository(sql),
    relationships: new PostgresSocialRelationshipRepository(sql),
    posts: new PostgresSocialPostRepository(sql),
    comments: new PostgresSocialCommentRepository(sql),
    reactions: new PostgresSocialReactionRepository(sql),
    feed: new PostgresSocialFeedRepository(sql),
    notifications: new PostgresSocialNotificationRepository(sql),
  };
}
