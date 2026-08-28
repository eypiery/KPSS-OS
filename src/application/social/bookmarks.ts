import { and, desc, eq, lt, or } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialPostBookmarks, socialPosts, socialProfiles } from "@/db/schema/legacy";
import { causeChainIncludes, DomainError } from "@/application/safe-error";
import { buildPostSelectColumns, toSocialPost, type SocialPost } from "@/application/social/posts";
import { clampLimit, decodeCreatedAtIdCursor, encodeCreatedAtIdCursor, type ListPage } from "@/application/social/pagination";

/**
 * SOCIAL-S7B — özel "kaydedilenler" (bookmarks). `application/social/
 * posts.ts`nin (SOCIAL-S7A, Gemini) `buildPostSelectColumns`/`toSocialPost`
 * dışa aktarımlarını REUSE eder — o dosya HİÇ DEĞİŞTİRİLMEZ (bkz. faz
 * kısıtı), yalnızca zaten public export edilen fonksiyonlar import edilir.
 *
 * §5/§19 — "bookmark existence is not authorization": her okuma
 * `social_posts`e bir INNER JOIN içerir; RLS'in `select_visible` politikası
 * (migration 0040) bu JOIN'e SATIR BAZINDA uygulanır — engellenen/artık
 * takip edilmeyen/gizliye alınmış bir gönderi INNER JOIN'den DÜŞER, bookmark
 * satırının kendisi veritabanında kalsa bile sonuçta görünmez. Bu, `getUserPostsCore`
 * (S2/S7A) ile AYNI "burada ayrıca bir görünürlük kontrolü YOK, RLS zaten
 * uyguluyor" ilkesidir.
 */

/** `social_post_likes`in (S4) AYNI anti-oracle deseni — gizli/yok bir gönderiye bookmark denemesi tek, jenerik bir mesaja eşlenir. */
function isHiddenOrMissingPostError(err: unknown): boolean {
  return (
    causeChainIncludes(err, "row-level security policy") ||
    causeChainIncludes(err, "social_post_bookmarks_post_id_social_posts_id_fk")
  );
}

/** §6 — idempotent: `(post_id, user_id)` composite PK'si üzerinde `ON CONFLICT DO NOTHING`, yinelenen bookmark YENİ satır üretmez (`likePostCore`nin AYNI deseni). */
export async function bookmarkPostCore(tx: RlsTx, actorUserId: string, postId: string): Promise<void> {
  try {
    await tx.insert(socialPostBookmarks).values({ postId, userId: actorUserId }).onConflictDoNothing();
  } catch (err) {
    if (isHiddenOrMissingPostError(err)) throw new DomainError("Bu gönderi kaydedilemiyor.");
    throw err;
  }
}

/** §6 — idempotent: bookmark yoksa DELETE 0 satır etkiler, hata değildir (`unlikePostCore`nin AYNI deseni). */
export async function unbookmarkPostCore(tx: RlsTx, actorUserId: string, postId: string): Promise<void> {
  await tx.delete(socialPostBookmarks).where(and(eq(socialPostBookmarks.postId, postId), eq(socialPostBookmarks.userId, actorUserId)));
}

export type BookmarkedPost = SocialPost & { bookmarkCreatedAt: Date };
export type BookmarkedPostPage = ListPage<BookmarkedPost>;

/**
 * §8/§9 — TEK sorgu: `social_post_bookmarks` → `social_posts` (RLS-filtreli
 * INNER JOIN) → `social_profiles` (yazar). `buildPostSelectColumns`nin
 * `viewerHasLiked` EXISTS alt-sorgusu AYNI SELECT'in bir parçası olarak
 * gelir — post-başına ayrı bir beğeni sorgusu YOK (§9 "no per-post like
 * query"). Sıralama `bookmark.created_at DESC, bookmark.post_id DESC`
 * (§8) — imleç `encodeCreatedAtIdCursor`/`decodeCreatedAtIdCursor`i (S3'ten
 * beri paylaşılan modül) REUSE eder: bu iki fonksiyon yalnızca bir
 * `(Date, uuid)` çiftini kodlar/çözer, alan ADLARINA bağımlı değildir —
 * burada "id" konumu `post_id` taşır (post'un KENDİ `createdAt`siyle
 * KARIŞTIRILMAMALI, bu yüzden sonuç tipinde ayrı bir `bookmarkCreatedAt`
 * alanı vardır).
 */
export async function getBookmarkedPostsCore(
  tx: RlsTx,
  viewerUserId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<BookmarkedPostPage> {
  const limit = clampLimit(opts.limit);
  const conditions = [eq(socialPostBookmarks.userId, viewerUserId)];
  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialPostBookmarks.createdAt, cursor.createdAt),
        and(eq(socialPostBookmarks.createdAt, cursor.createdAt), lt(socialPostBookmarks.postId, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select({ bookmarkCreatedAt: socialPostBookmarks.createdAt, ...buildPostSelectColumns(viewerUserId) })
    .from(socialPostBookmarks)
    .innerJoin(socialPosts, eq(socialPosts.id, socialPostBookmarks.postId))
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPosts.userId))
    .where(and(...conditions))
    .orderBy(desc(socialPostBookmarks.createdAt), desc(socialPostBookmarks.postId))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items: BookmarkedPost[] = sliced.map((row) => ({ ...toSocialPost(row), bookmarkCreatedAt: row.bookmarkCreatedAt }));
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeCreatedAtIdCursor(last.bookmarkCreatedAt, last.id) : null;
  return { items, nextCursor };
}
