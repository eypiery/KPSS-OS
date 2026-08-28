import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialPostComments, socialPosts, socialProfiles } from "@/db/schema/legacy";
import { causeChainIncludes, DomainError } from "@/application/safe-error";
import { MAX_COMMENT_BODY_LENGTH } from "@/application/input-limits";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";
import { persistSocialMentionsCore } from "@/application/social/mentions";

/** SOCIAL-S4 §21 + SOCIAL-S7A — safe comment projection: yalnızca beklenen alanlar, e-posta/internal profil/governance yok. */
export type SafeComment = {
  id: string;
  body: string;
  createdAt: Date;
  isPostAuthor: boolean;
  author: {
    userId: string;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  };
};

const COMMENT_SELECT_COLUMNS = {
  id: socialPostComments.id,
  body: socialPostComments.body,
  createdAt: socialPostComments.createdAt,
  authorUserId: socialPostComments.userId,
  authorUsername: socialProfiles.username,
  authorDisplayName: socialProfiles.displayName,
  authorAvatarUrl: socialProfiles.avatarUrl,
  isPostAuthor: sql<boolean>`${socialPostComments.userId} = ${socialPosts.userId}`,
} as const;

function toSafeComment(row: {
  id: string;
  body: string;
  createdAt: Date;
  isPostAuthor: boolean;
  authorUserId: string;
  authorUsername: string | null;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
}): SafeComment {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt,
    isPostAuthor: Boolean(row.isPostAuthor),
    author: {
      userId: row.authorUserId,
      username: row.authorUsername,
      displayName: row.authorDisplayName,
      avatarUrl: row.authorAvatarUrl,
    },
  };
}

/** §7 — boş/yalnızca-boşluk metni AÇIKÇA reddeder (bio/caption'daki gibi sessizce null'a indirmez — bir yorumun içeriksiz olması anlamsızdır). */
function normalizeCommentBody(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_COMMENT_BODY_LENGTH) {
    throw new DomainError(`Yorum 1-${MAX_COMMENT_BODY_LENGTH} karakter olmalı.`);
  }
  return trimmed;
}

/** `likes.ts`teki AYNI desen — gizli/yok bir gönderiye yorum denemesi tek, jenerik bir mesaja eşlenir (§4 ile aynı anti-oracle ilkesi, §9). */
function isHiddenOrMissingPostError(err: unknown): boolean {
  return (
    causeChainIncludes(err, "row-level security policy") ||
    causeChainIncludes(err, "social_post_comments_post_id_social_posts_id_fk")
  );
}

export async function createCommentCore(tx: RlsTx, actorUserId: string, postId: string, rawBody: string): Promise<SafeComment> {
  const body = normalizeCommentBody(rawBody);

  let inserted: { id: string } | undefined;
  try {
    [inserted] = await tx
      .insert(socialPostComments)
      .values({ postId, userId: actorUserId, body })
      .returning({ id: socialPostComments.id });
  } catch (err) {
    if (isHiddenOrMissingPostError(err)) throw new DomainError("Bu gönderiye yorum yapılamıyor.");
    throw err;
  }

  // SOCIAL-S12B §2/§8 — yorum gövdesindeki @mention'lar, kaynak INSERT ile
  // AYNI transaction'da (bu fonksiyon HER ZAMAN `withRlsDb` ile çağrılır,
  // bkz. `actions/social/comments.ts`) kalıcılaştırılır. `social_mentions`
  // üzerindeki `insert_own_mention` RLS politikası (migration 0048) bu yolun
  // `authenticated` bağlamından çalışmasını sağlayan TEK meşru INSERT kapısı.
  await persistSocialMentionsCore(tx, actorUserId, postId, inserted.id, body);

  const [row] = await tx
    .select(COMMENT_SELECT_COLUMNS)
    .from(socialPostComments)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPostComments.userId))
    .innerJoin(socialPosts, eq(socialPosts.id, socialPostComments.postId))
    .where(eq(socialPostComments.id, inserted.id));
  return toSafeComment(row);
}

/**
 * §8 — RLS'in `delete_own_or_post_owner` politikası (yorum sahibi VEYA
 * gönderi sahibi) zaten kimin silebileceğini belirler; burada AYRICA bir
 * sahiplik kontrolü YOK — WHERE yalnızca hedef satırı seçer, RLS filtreler.
 * Silinen satır yoksa (ya hiç olmadığından ya da yetkisiz olduğundan) AYNI
 * jenerik mesaj döner — `deletePostCore` (S2) ile birebir aynı desen.
 */
export async function deleteCommentCore(tx: RlsTx, commentId: string): Promise<void> {
  const [deleted] = await tx.delete(socialPostComments).where(eq(socialPostComments.id, commentId)).returning({ id: socialPostComments.id });
  if (!deleted) throw new DomainError("Yorum bulunamadı.");
}

export type CommentPage = ListPage<SafeComment>;

/**
 * §20 — newest-first (ürün kararı: bir "yorum sayfası" için en yeni önce,
 * `getUserPostsCore`/`getHomeFeedCore` ile AYNI sıralama sözleşmesi).
 * §16 görünürlüğü (üst gönderi görünür + yorum yazarıyla engelleme yok)
 * BURADA tekrar uygulanmaz — `select_visible` RLS politikası (migration
 * 0041) bunu satır bazında zaten sağlar; gizli bir gönderi için bu
 * sayfa yalnızca BOŞ döner (hata fırlatmaz) — beğeni/yorum yazma
 * girişimlerinin aksine, bir LİSTE okumasında "boş" zaten en az bilgi
 * sızdıran, doğru cevaptır (§26 test 40 "hidden-post interactions cannot
 * be used as visibility oracle" ile aynı ilke, `getUserPostsCore`/
 * `getHomeFeedCore`nin de hiç "bu hesap kapalı" hatası fırlatmaması gibi).
 */
export async function getPostCommentsCore(
  tx: RlsTx,
  postId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<CommentPage> {
  const limit = clampLimit(opts.limit);
  const conditions = [eq(socialPostComments.postId, postId)];
  if (opts.cursor) {
    const cursor = decodeCreatedAtIdCursor(opts.cursor);
    conditions.push(
      or(
        lt(socialPostComments.createdAt, cursor.createdAt),
        and(eq(socialPostComments.createdAt, cursor.createdAt), lt(socialPostComments.id, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select(COMMENT_SELECT_COLUMNS)
    .from(socialPostComments)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPostComments.userId))
    .innerJoin(socialPosts, eq(socialPosts.id, socialPostComments.postId))
    .where(and(...conditions))
    .orderBy(desc(socialPostComments.createdAt), desc(socialPostComments.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows.map(toSafeComment), limit);
}
