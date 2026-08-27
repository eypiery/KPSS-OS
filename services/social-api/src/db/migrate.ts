/**
 * @fileoverview Idempotent migration runner for Social Service PostgreSQL database.
 * Physical Isolation: Executes ONLY against SOCIAL_DATABASE_URL / TEST_SOCIAL_DATABASE_URL.
 */

import postgres from "postgres";

export async function runSocialMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // 1. Social Profiles
    await tx`
      CREATE TABLE IF NOT EXISTS social_profiles (
          user_id UUID PRIMARY KEY,
          username VARCHAR(64) UNIQUE,
          display_name VARCHAR(128),
          bio VARCHAR(512),
          avatar_url TEXT,
          account_visibility VARCHAR(24) NOT NULL DEFAULT 'public',
          target_field VARCHAR(64),
          target_score NUMERIC(5, 2),
          followers_count INTEGER NOT NULL DEFAULT 0,
          following_count INTEGER NOT NULL DEFAULT 0,
          posts_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_profiles_username ON social_profiles(username);
    `;

    // 2. Follows
    await tx`
      CREATE TABLE IF NOT EXISTS social_follows (
          follower_user_id UUID NOT NULL,
          following_user_id UUID NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'accepted',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (follower_user_id, following_user_id),
          CONSTRAINT chk_social_follows_no_self CHECK (follower_user_id <> following_user_id)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_follows_following ON social_follows(following_user_id, status);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_follows_follower ON social_follows(follower_user_id, status);
    `;

    // 3. Blocks
    await tx`
      CREATE TABLE IF NOT EXISTS social_blocks (
          blocker_user_id UUID NOT NULL,
          blocked_user_id UUID NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (blocker_user_id, blocked_user_id),
          CONSTRAINT chk_social_blocks_no_self CHECK (blocker_user_id <> blocked_user_id)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_blocks_pair ON social_blocks(blocker_user_id, blocked_user_id);
    `;

    // 4. Posts
    await tx`
      CREATE TABLE IF NOT EXISTS social_posts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          post_type VARCHAR(32) NOT NULL DEFAULT 'manual',
          caption TEXT,
          visibility VARCHAR(24) NOT NULL DEFAULT 'public',
          verified_snapshot JSONB,
          likes_count INTEGER NOT NULL DEFAULT 0,
          comments_count INTEGER NOT NULL DEFAULT 0,
          bookmarks_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_posts_user ON social_posts(user_id, created_at DESC);
    `;
    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_posts_visibility_created ON social_posts(visibility, created_at DESC);
    `;

    // 5. Comments
    await tx`
      CREATE TABLE IF NOT EXISTS social_post_comments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_comments_post_created ON social_post_comments(post_id, created_at ASC);
    `;

    // 6. Reactions (Likes)
    await tx`
      CREATE TABLE IF NOT EXISTS social_post_likes (
          user_id UUID NOT NULL,
          post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, post_id)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_likes_post ON social_post_likes(post_id);
    `;

    // 7. Bookmarks
    await tx`
      CREATE TABLE IF NOT EXISTS social_post_bookmarks (
          user_id UUID NOT NULL,
          post_id UUID NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, post_id)
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_bookmarks_user ON social_post_bookmarks(user_id);
    `;

    // 8. Notifications
    await tx`
      CREATE TABLE IF NOT EXISTS social_notifications (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          actor_id UUID NOT NULL,
          actor_username VARCHAR(64) NOT NULL,
          type VARCHAR(32) NOT NULL,
          post_id UUID REFERENCES social_posts(id) ON DELETE CASCADE,
          comment_id UUID REFERENCES social_post_comments(id) ON DELETE CASCADE,
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_notifications_user_created ON social_notifications(user_id, created_at DESC);
    `;

    // 9. Reports
    await tx`
      CREATE TABLE IF NOT EXISTS social_reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          reporter_user_id UUID NOT NULL,
          target_type VARCHAR(32) NOT NULL,
          target_id VARCHAR(64) NOT NULL,
          reason VARCHAR(128) NOT NULL,
          description TEXT,
          status VARCHAR(24) NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `;

    await tx`
      CREATE INDEX IF NOT EXISTS idx_social_reports_target ON social_reports(target_type, target_id);
    `;
  });
}

export async function migrateSocialDb(): Promise<void> {
  const dbUrl = process.env.SOCIAL_DATABASE_URL ?? process.env.TEST_SOCIAL_DATABASE_URL;

  if (!dbUrl || dbUrl.trim().length === 0) {
    throw new Error(
      "migrateSocialDb: SOCIAL_DATABASE_URL is not set. Social migrations require explicit Social DB configuration."
    );
  }

  const sql = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    console.log("[social-db] Applying migrations to Social PostgreSQL database...");
    await runSocialMigrations(sql);
    console.log("[social-db] Migrations successfully applied.");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateSocialDb().catch((err) => {
    console.error("[social-db] Migration failed:", err);
    process.exit(1);
  });
}
