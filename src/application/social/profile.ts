import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { RlsTx } from "@/db/rls-client";
import { socialFollows, socialProfiles } from "@/db/schema/legacy";
import { causeChainIncludes, DomainError } from "@/application/safe-error";
import { MAX_BIO_LENGTH, MAX_DISPLAY_NAME_LENGTH } from "@/application/input-limits";
import { normalizeUsername, usernameValidationError } from "@/domain/social/username";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * SOCIAL-S6 §6 — `getFollowers`/`getFollowing` "username/userId" ikisini de
 * kabul etmeli. UUID biçimli girdi HİÇBİR ek sorgu olmadan doğrudan kullanılır
 * (yaygın yol — URL zaten çözülmüş bir userId taşıyorsa); yalnızca username
 * biçimli girdi TEK ek arama sorgusu gerektirir — her iki durumda da sabit
 * (veri hacminden bağımsız) sorgu sayısı korunur (§13).
 */
export async function resolveSocialUserIdCore(tx: RlsTx, identifier: string): Promise<string> {
  if (UUID_PATTERN.test(identifier)) return identifier;
  const normalized = normalizeUsername(identifier);
  const [row] = await tx.select({ userId: socialProfiles.userId }).from(socialProfiles).where(eq(socialProfiles.username, normalized));
  if (!row) throw new DomainError("Kullanıcı bulunamadı.");
  return row.userId;
}

/**
 * SOCIAL-S1 §7 — `profiles.*`i asla döndürmeyiz (o tablo bu domain'e hiç
 * girmez); bu tip zaten `social_profiles`'ın KENDİSİ (yalnızca public-güvenli
 * kolonlar taşıyan ayrı tablo, bkz. `db/schema/social/profile.ts`) — güvenlik
 * burada bir "hangi alanları seçtim" disipliniyle değil, kaynak tabloda
 * hassas kolonun hiç OLMAMASIYLA sağlanır.
 */
export type SocialProfile = {
  userId: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  accountVisibility: "public" | "private";
  followersCount: number;
  followingCount: number;
  createdAt: Date;
};

/**
 * SOCIAL-S9B — Kendi profilini tek SQL sorgusunda takipçi/takip sayılarıyla
 * birlikte çeker.
 */
export async function getMySocialProfileCore(tx: RlsTx, userId: string): Promise<SocialProfile> {
  const [row] = await tx
    .select({
      userId: socialProfiles.userId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      bio: socialProfiles.bio,
      avatarUrl: socialProfiles.avatarUrl,
      accountVisibility: socialProfiles.accountVisibility,
      createdAt: socialProfiles.createdAt,
      followersCount: sql<number>`(
        select coalesce(count(*), 0)
        from ${socialFollows}
        where ${socialFollows.followingUserId} = ${socialProfiles.userId}
          and ${socialFollows.status} = 'accepted'
      )`.mapWith(Number),
      followingCount: sql<number>`(
        select coalesce(count(*), 0)
        from ${socialFollows}
        where ${socialFollows.followerUserId} = ${socialProfiles.userId}
          and ${socialFollows.status} = 'accepted'
      )`.mapWith(Number),
    })
    .from(socialProfiles)
    .where(eq(socialProfiles.userId, userId));

  if (!row) throw new DomainError("Profil bulunamadı.");
  return row;
}

/**
 * SOCIAL-S6 §4/§5 + SOCIAL-S9B — "canonical public-safe profile read by username" +
 * ARAYANA ÖZEL ilişki durumu.
 *
 * TEK SQL SORGUSU (S9B): Profil kolonları, takipçi sayısı, takip sayısı,
 * arayanın takip durumu (outgoing followStatus), hedef kullanıcının arayanı
 * takip edip etmediği (incoming followsYou) ve çift yönlü engel durumu (isBlocked)
 * skalar alt-sorgular ve EXISTS ile tek bir SELECT sorgusunda hesaplanır.
 *
 * `isBlocked` S2.1'in caller-bound `social_has_block_with_current_user`i ile
 * hesaplanır: yön sızdırılmaz (yalnızca viewer ile target arasında engel var mı).
 *
 * Self-profile durumu (arayanın kendi profili): CASE WHEN ile `isFollowing: false`,
 * `followStatus: 'none'`, `followsYou: false`, `isBlocked: false` döner; ek sorgu yok.
 */
export type ProfileFollowStatus = "none" | "pending" | "accepted";

export type PublicSocialProfile = SocialProfile & {
  isFollowing: boolean;
  followStatus: ProfileFollowStatus;
  followsYou: boolean;
  isBlocked: boolean;
};

export async function getSocialProfileByUsernameCore(
  tx: RlsTx,
  viewerUserId: string,
  rawUsername: string,
): Promise<PublicSocialProfile> {
  const normalized = normalizeUsername(rawUsername);

  const [row] = await tx
    .select({
      userId: socialProfiles.userId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      bio: socialProfiles.bio,
      avatarUrl: socialProfiles.avatarUrl,
      accountVisibility: socialProfiles.accountVisibility,
      createdAt: socialProfiles.createdAt,

      followersCount: sql<number>`(
        select coalesce(count(*), 0)
        from ${socialFollows}
        where ${socialFollows.followingUserId} = ${socialProfiles.userId}
          and ${socialFollows.status} = 'accepted'
      )`.mapWith(Number),

      followingCount: sql<number>`(
        select coalesce(count(*), 0)
        from ${socialFollows}
        where ${socialFollows.followerUserId} = ${socialProfiles.userId}
          and ${socialFollows.status} = 'accepted'
      )`.mapWith(Number),

      outgoingStatus: sql<string | null>`(
        case when ${socialProfiles.userId} = ${viewerUserId}::uuid then null
        else (
          select ${socialFollows.status}
          from ${socialFollows}
          where ${socialFollows.followerUserId} = ${viewerUserId}::uuid
            and ${socialFollows.followingUserId} = ${socialProfiles.userId}
          limit 1
        ) end
      )`,

      followsYou: sql<boolean>`(
        case when ${socialProfiles.userId} = ${viewerUserId}::uuid then false
        else exists (
          select 1
          from ${socialFollows}
          where ${socialFollows.followerUserId} = ${socialProfiles.userId}
            and ${socialFollows.followingUserId} = ${viewerUserId}::uuid
            and ${socialFollows.status} = 'accepted'
        ) end
      )`,

      isBlocked: sql<boolean>`(
        case when ${socialProfiles.userId} = ${viewerUserId}::uuid then false
        else public.social_has_block_with_current_user(${socialProfiles.userId})
        end
      )`,
    })
    .from(socialProfiles)
    .where(eq(socialProfiles.username, normalized));

  if (!row) throw new DomainError("Kullanıcı bulunamadı.");

  const followStatus: ProfileFollowStatus = (row.outgoingStatus as ProfileFollowStatus) ?? "none";
  return {
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    accountVisibility: row.accountVisibility,
    createdAt: row.createdAt,
    followersCount: row.followersCount,
    followingCount: row.followingCount,
    isFollowing: followStatus === "accepted",
    followStatus,
    followsYou: Boolean(row.followsYou),
    isBlocked: Boolean(row.isBlocked),
  };
}

/**
 * Şekil (tip/optional/nullable) doğrulaması burada; format/uzunluk/rezerve/
 * benzersizlik gibi anlamsal kurallar `updateMySocialProfileCore` içinde
 * (bkz. o fonksiyonun yorumu — `updateSettingsSchema`dan farklı olarak bu
 * alanların doğrulaması DB sorgusu (benzersizlik) gerektirdiğinden salt
 * zod'da ifade edilemez).
 */
export const updateSocialProfileSchema = z
  .object({
    username: z.string().max(200, "Kullanıcı adı çok uzun.").nullable().optional(),
    displayName: z.string().max(200, "Görünen ad çok uzun.").nullable().optional(),
    bio: z.string().max(1000, "Biyografi çok uzun.").nullable().optional(),
    avatarUrl: z.string().max(2048, "Avatar URL'i çok uzun.").nullable().optional(),
    accountVisibility: z.enum(["public", "private"]).optional(),
  })
  .strict();

export type UpdateSocialProfileInput = z.infer<typeof updateSocialProfileSchema>;

export async function updateMySocialProfileCore(
  tx: RlsTx,
  userId: string,
  input: UpdateSocialProfileInput,
): Promise<SocialProfile> {
  const patch: Partial<typeof socialProfiles.$inferInsert> = {};

  if (input.username !== undefined) {
    if (input.username === null) {
      patch.username = null;
    } else {
      const normalized = normalizeUsername(input.username);
      const error = usernameValidationError(normalized);
      if (error) throw new DomainError(error);
      patch.username = normalized;
    }
  }

  if (input.displayName !== undefined) {
    if (input.displayName === null) {
      patch.displayName = null;
    } else {
      const trimmed = input.displayName.trim();
      if (trimmed.length < 1 || trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
        throw new DomainError(`Görünen ad 1-${MAX_DISPLAY_NAME_LENGTH} karakter olmalı.`);
      }
      patch.displayName = trimmed;
    }
  }

  if (input.bio !== undefined) {
    if (input.bio === null) {
      patch.bio = null;
    } else {
      const trimmed = input.bio.trim();
      if (trimmed.length > MAX_BIO_LENGTH) {
        throw new DomainError(`Biyografi en fazla ${MAX_BIO_LENGTH} karakter olabilir.`);
      }
      patch.bio = trimmed.length > 0 ? trimmed : null;
    }
  }

  if (input.avatarUrl !== undefined) {
    if (input.avatarUrl === null || input.avatarUrl.trim().length === 0) {
      patch.avatarUrl = null;
    } else {
      const trimmed = input.avatarUrl.trim();
      let parsed: URL;
      try {
        parsed = new URL(trimmed);
      } catch {
        throw new DomainError("Geçerli bir avatar URL'i girin.");
      }
      if (parsed.protocol !== "https:") throw new DomainError("Avatar URL'i https ile başlamalı.");
      patch.avatarUrl = trimmed;
    }
  }

  if (input.accountVisibility !== undefined) {
    patch.accountVisibility = input.accountVisibility;
  }

  if (Object.keys(patch).length > 0) {
    try {
      await tx.update(socialProfiles).set(patch).where(eq(socialProfiles.userId, userId));
    } catch (err) {
      if (causeChainIncludes(err, "social_profiles_username_key")) {
        throw new DomainError("Bu kullanıcı adı zaten kullanılıyor.");
      }
      throw err;
    }
  }

  return getMySocialProfileCore(tx, userId);
}
