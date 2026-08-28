import { and, desc, eq, exists, lt, ne, or } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialFollows, socialPosts, socialProfiles } from "@/db/schema/legacy";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";
import { buildPostSelectColumns, toSocialPost, type SocialPost } from "@/application/social/posts";

export type FeedPage = ListPage<SocialPost>;

/**
 * SOCIAL-S3 — PULL/feed-on-read home timeline. Kasıtlı olarak `getUserPostsCore`
 * (S2, tek yazarlı profil okuması) İLE BİRLEŞTİRİLMEDİ — §11 "keep it separate,
 * do not overload one function with dozens of conditional paths". İkisi de
 * `buildPostSelectColumns`/`toSocialPost` (güvenli projeksiyon + S4'ün
 * `likesCount`/`commentsCount`/`viewerHasLiked` eklentisi) ve
 * `application/social/pagination.ts` (imleç) modüllerini PAYLAŞIR.
 *
 * ADAY KÜME — tek WHERE, N+1 yok, JS tarafında "takip edilenler" listesi
 * çekilip döngüye girilmiyor (§5/§6):
 *   - kendi gönderilerim (HER görünürlük — sahip her zaman kendi içeriğini görür)
 *   - VEYA: (a) accepted bir takip ilişkim olan bir yazarın (b) private
 *     OLMAYAN bir gönderisi.
 *
 * Neden (a)+(b) tek başına yeterli (hesap-visibility'yi AYRICA kontrol
 * etmeye GEREK YOK): S2'nin `select_visible` RLS formülü zaten
 * `visibility <> 'private' and (public+public-hesap OR accepted-follow)`
 * şeklindeydi — burada zaten "accepted-follow" koşulunu ÖNCEDEN sağladığımız
 * için ikinci OR dalı HER ZAMAN doğrudur; `public`/`followers` ayrımı takip
 * edilen yazarlar için anlamsız hale gelir, yalnızca `private` hâlâ dışlanır
 * (bkz. S2 §9 karşılaştırma tablosunun S3 §15'teki AYNI sonucu).
 *
 * BLOK — burada AYRICA kontrol edilmez: `social_posts` üzerindeki
 * `select_visible` RLS politikası (migration 0039/0040, `social_has_block_
 * with_current_user`) bu sorgu da dahil HER SELECT'e otomatik olarak
 * uygulanır — engellenen/engelleyen yazarların satırları RLS tarafından
 * satır-bazında filtrelenir (§17 "do not call the block helper once per
 * post from application code" — zaten çağırmıyoruz, RLS motoru çağırıyor).
 * `visibility <> 'private'` filtresi burada YİNE DE eklenir çünkü ucuz,
 * index-dostu bir ön-eleme sağlar (RLS'in daha pahalı fonksiyon çağrısını
 * yalnızca gerçekten adayı olan satırlara indirger) — RLS'in YERİNE değil,
 * ÖNÜNE bir performans katmanı.
 */
export async function getHomeFeedCore(
  tx: RlsTx,
  viewerUserId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<FeedPage> {
  const limit = clampLimit(opts.limit);

  const followedNonPrivate = and(
    ne(socialPosts.visibility, "private"),
    exists(
      tx
        .select({ one: socialFollows.followerUserId })
        .from(socialFollows)
        .where(
          and(
            eq(socialFollows.followerUserId, viewerUserId),
            eq(socialFollows.followingUserId, socialPosts.userId),
            eq(socialFollows.status, "accepted"),
          ),
        ),
    ),
  );

  const conditions = [or(eq(socialPosts.userId, viewerUserId), followedNonPrivate)!];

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
