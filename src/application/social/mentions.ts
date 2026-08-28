import { and, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialMentions, socialProfiles } from "@/db/schema/legacy";
import { cleanMentionUsernames, extractSocialMentions } from "@/domain/social/mentions";

/**
 * SOCIAL-S8B — Safe mention profile projection.
 * Yalnızca genel-güvenli sosyal profil alanları; e-posta/rol/dahili alanlar yok.
 */
export type SafeMentionProfile = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/**
 * SOCIAL-S8B — Safe Mention Resolution.
 * Çözümlenecek kullanıcı adlarını temizler, tek bir SQL sorgusunda topluca
 * `social_profiles` üzerinden sorgular.
 *
 * Gizlilik ve Güvenlik:
 * - `not public.social_has_block_with_current_user(user_id)` ile engelli kullanıcılar filtrelenir (çift yönlü).
 * - Yalnızca genel güvenli profil alanları döner (userId, username, displayName, avatarUrl).
 * - E-posta, roller, auth metadataları veya dahili alanlar KESİNLİKLE sızdırılmaz.
 * - N+1 YOK: Kaç kullanıcı adı verilirse verilsin tam olarak 1 SQL sorgusu.
 */
export async function resolveMentionedProfilesCore(
  tx: RlsTx,
  viewerUserId: string,
  rawUsernames: string[],
): Promise<SafeMentionProfile[]> {
  if (!rawUsernames || rawUsernames.length === 0) return [];

  const cleanedUsernames = cleanMentionUsernames(rawUsernames);
  if (cleanedUsernames.length === 0) return [];

  const rows = await tx
    .select({
      userId: socialProfiles.userId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
    })
    .from(socialProfiles)
    .where(
      and(
        inArray(socialProfiles.username, cleanedUsernames),
        isNotNull(socialProfiles.username),
        sql`not public.social_has_block_with_current_user(${socialProfiles.userId})`,
      ),
    );

  return rows.map((r) => ({
    userId: r.userId,
    username: r.username as string,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
  }));
}

/**
 * SOCIAL-S12B — GÜVENİLİR KALICILIK çözümleyicisi. `resolveMentionedProfilesCore`den
 * (yukarısı, UI-hint okuması) BİLEREK AYRI: o fonksiyon `social_has_block_
 * with_current_user`e dayanır, ki bu `auth.uid()` gerektirir — post oluşturma
 * SERVICE-ROLE `db.transaction()` ile çalıştığından (RLS/`auth.uid()` YOK,
 * bkz. `db/schema/social/post.ts` dosya-üstü yorumu) o filtre orada HER ZAMAN
 * `auth.uid() is null → true → not true → false` olur ve TÜM adayları
 * yanlışlıkla ELER. Bu yüzden engelleme filtrelemesi BURADA YAPILMAZ —
 * `social_mentions` üzerindeki `trg_social_mentions_block_guard` (migration
 * 0048, `social_follows`in AYNI SECURITY DEFINER guard-trigger deseni) bunu
 * INSERT anında, ÇAĞIRANIN transaction bağlamından (service-role/RLS) TAMAMEN
 * BAĞIMSIZ olarak, satırı sessizce düşürerek yapar (§11 "do not leak who
 * blocked whom" — hata fırlatmadan). Burada yalnızca VAR OLMA + KENDİ KENDİNİ
 * BAHSETME (§4) filtrelenir; block SORUMLULUĞU BİLİNÇLİ OLARAK trigger'a
 * bırakılır.
 */
export async function resolveMentionsForPersistenceCore(
  tx: RlsTx,
  actorUserId: string,
  rawUsernames: string[],
): Promise<SafeMentionProfile[]> {
  if (!rawUsernames || rawUsernames.length === 0) return [];

  const cleanedUsernames = cleanMentionUsernames(rawUsernames);
  if (cleanedUsernames.length === 0) return [];

  const rows = await tx
    .select({
      userId: socialProfiles.userId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
    })
    .from(socialProfiles)
    .where(
      and(
        inArray(socialProfiles.username, cleanedUsernames),
        isNotNull(socialProfiles.username),
        ne(socialProfiles.userId, actorUserId),
      ),
    );

  return rows.map((r) => ({
    userId: r.userId,
    username: r.username as string,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
  }));
}

/**
 * SOCIAL-S12B §8/§9 — post/yorum oluşturmanın TEK, paylaşılan @mention
 * kalıcılık adımı. `extractSocialMentions`i (S8B, DEĞİŞTİRİLMEDİ — §9 "do not
 * create a second grammar") METNİN KENDİSİNE uygular, adayları çözer, sonra
 * `social_mentions`e bulk INSERT eder. `commentId` `null` ise kaynak POST'tur,
 * doluysa kaynak o post'a ait bir YORUMDUR (§2) — ÇAĞIRAN (insertPost/
 * createManualPostCore veya createCommentCore) HANGİ durumda olduğunu zaten
 * bilir, burada AYRICA saptanmaz.
 *
 * Atomiklik (§8): `tx` çağıranın KENDİ transaction'ıdır — service-role
 * (post'lar) veya `withRlsDb` (yorumlar) fark etmez, bu fonksiyon HER İKİSİYLE
 * de çalışır (`resolveMentionsForPersistenceCore`nin `auth.uid()`den bağımsız
 * tasarımı sayesinde). Ayrı bir commit/yeni transaction AÇILMAZ — kaynak
 * post/yorum INSERT'i başarısız/rollback olursa bu satırlar da geri alınır.
 *
 * Dedupe (§5): `.onConflictDoNothing()` `social_mentions`in KENDİ kısmi
 * unique index'ini (migration 0048) hedefler — "@ali @ali @ali" TEK satır
 * üretir, ayrıca bir JS Set'e GÜVENİLMEZ (parser zaten dedupe eder, ama DB
 * kısıtı BAĞIMSIZ ikinci bir garantidir, §5 "do not rely only on JS Set").
 * Engelleme bastırması (§11) `trg_social_mentions_block_guard`e (migration
 * 0048) bırakılır — burada TEKRAR uygulanmaz.
 */
export async function persistSocialMentionsCore(
  tx: RlsTx,
  actorUserId: string,
  postId: string,
  commentId: string | null,
  text: string | null | undefined,
): Promise<void> {
  const usernames = extractSocialMentions(text);
  if (usernames.length === 0) return;

  const candidates = await resolveMentionsForPersistenceCore(tx, actorUserId, usernames);
  if (candidates.length === 0) return;

  await tx
    .insert(socialMentions)
    .values(
      candidates.map((candidate) => ({
        actorUserId,
        mentionedUserId: candidate.userId,
        postId,
        commentId,
      })),
    )
    .onConflictDoNothing(
      commentId === null
        ? { target: [socialMentions.postId, socialMentions.mentionedUserId], where: sql`${socialMentions.commentId} is null` }
        : { target: [socialMentions.commentId, socialMentions.mentionedUserId], where: sql`${socialMentions.commentId} is not null` },
    );
}
