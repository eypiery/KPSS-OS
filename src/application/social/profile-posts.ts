import { and, desc, eq, lt, or } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialPosts, socialProfiles } from "@/db/schema/legacy";
import {
  buildPostSelectColumns,
  toSocialPost,
  type PostType,
  type SocialPost,
} from "@/application/social/posts";
import {
  clampLimit,
  decodeCreatedAtIdCursor,
  paginateByCreatedAtId,
  type ListPage,
} from "@/application/social/pagination";
import { normalizeUsername } from "@/domain/social/username";

export type ProfilePostPage = ListPage<SocialPost>;

export type ProfilePostsOptions = {
  cursor?: string;
  limit?: number;
  postType?: PostType;
};

/**
 * SOCIAL-S12A — Profil Gönderi Zaman Çizelgesi (Profile Post Timeline).
 *
 * Hedef kullanıcının profil akışını TEK SQL sorgusunda çeker (N+1 = 0).
 * Görünürlük (public/followers/private) ve engelleme kuralları doğrudan
 * `social_posts` tablosunun RLS politikası (`select_visible`) tarafından
 * satır bazında uygulanır.
 *
 * - Profil sahibi: Kendi tüm gönderilerini görür (public, followers, private).
 * - Onaylı takipçi: Hedefin public ve followers gönderilerini görür.
 * - Takip etmeyen / bekleyen: Yalnızca public gönderileri görür (hesap açıksa).
 * - Engelleme (karşılıklı): Akış boş döner, engelleme yönü sızdırılmaz.
 */
export async function getSocialProfilePostsCore(
  tx: RlsTx,
  viewerUserId: string,
  username: string,
  opts: ProfilePostsOptions = {},
): Promise<ProfilePostPage> {
  const normalized = normalizeUsername(username);
  const limit = clampLimit(opts.limit);

  const conditions = [eq(socialProfiles.username, normalized)];

  if (opts.postType) {
    conditions.push(eq(socialPosts.postType, opts.postType));
  }

  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialPosts.createdAt, cursor.createdAt),
        and(eq(socialPosts.createdAt, cursor.createdAt), lt(socialPosts.id, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select(buildPostSelectColumns(viewerUserId))
    .from(socialPosts)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPosts.userId))
    .where(and(...conditions))
    .orderBy(desc(socialPosts.createdAt), desc(socialPosts.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows.map(toSocialPost), limit);
}
