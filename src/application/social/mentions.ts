import { and, inArray, isNotNull, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialProfiles } from "@/db/schema";
import { normalizeUsername, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/domain/social/username";
import { MAX_MENTIONS_PER_TEXT } from "@/domain/social/mentions";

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

  const cleanedUsernames = Array.from(
    new Set(
      rawUsernames
        .map((u) => normalizeUsername(u))
        .filter((u) => u.length >= USERNAME_MIN_LENGTH && u.length <= USERNAME_MAX_LENGTH),
    ),
  ).slice(0, MAX_MENTIONS_PER_TEXT);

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
