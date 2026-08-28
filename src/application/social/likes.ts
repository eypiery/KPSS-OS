import { and, eq } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialPostLikes } from "@/db/schema/legacy";
import { causeChainIncludes, DomainError } from "@/application/safe-error";

/**
 * SOCIAL-S4 §3/§4/§15 — normal `withRlsDb` (authenticated) yolundan gider,
 * `application/social/posts.ts`nin service-role kaçış yolunun AKSİNE: bir
 * beğeninin "sahtelenebilecek" bir doğrulanmış payload'ı yok — RLS'in
 * `insert_own_like`/`delete_own_like` politikaları (migration 0041) zaten
 * yeterince kısıtlayıcı (§17 "normal authenticated RLS mutations are
 * acceptable IF policies are strict").
 *
 * Görünürlük BURADA AYRICA kontrol edilmez: `insert_own_like`nın WITH CHECK
 * alt sorgusu (`exists (select 1 from social_posts where id = post_id)`)
 * `social_posts`in KENDİ `select_visible` politikasına RLS-transitively
 * tabidir — gizli bir gönderiyi beğenme girişimi FK hatası DEĞİL, bir RLS
 * politika ihlali olarak (satır "yokmuş" gibi) reddedilir; ikisi de AYNI
 * jenerik mesaja eşlenir (§4 "do not reveal whether it was hidden because
 * of: block / private account / followers-only / missing post").
 */
function isHiddenOrMissingPostError(err: unknown): boolean {
  return (
    causeChainIncludes(err, "row-level security policy") ||
    causeChainIncludes(err, "social_post_likes_post_id_social_posts_id_fk")
  );
}

export async function likePostCore(tx: RlsTx, actorUserId: string, postId: string): Promise<void> {
  try {
    await tx.insert(socialPostLikes).values({ postId, userId: actorUserId }).onConflictDoNothing();
  } catch (err) {
    if (isHiddenOrMissingPostError(err)) throw new DomainError("Bu gönderi beğenilemiyor.");
    throw err;
  }
}

/** §5 — idempotent: beğeni yoksa DELETE 0 satır etkiler, hata değildir. */
export async function unlikePostCore(tx: RlsTx, actorUserId: string, postId: string): Promise<void> {
  await tx.delete(socialPostLikes).where(and(eq(socialPostLikes.postId, postId), eq(socialPostLikes.userId, actorUserId)));
}
