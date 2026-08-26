import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { RlsTx } from "@/db/rls-client";
import { socialFollows, socialProfiles } from "@/db/schema";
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

const SOCIAL_PROFILE_COLUMNS = {
  userId: socialProfiles.userId,
  username: socialProfiles.username,
  displayName: socialProfiles.displayName,
  bio: socialProfiles.bio,
  avatarUrl: socialProfiles.avatarUrl,
  accountVisibility: socialProfiles.accountVisibility,
  createdAt: socialProfiles.createdAt,
} as const;

async function getFollowCounts(tx: RlsTx, userId: string): Promise<{ followersCount: number; followingCount: number }> {
  const [[followers], [following]] = await Promise.all([
    tx
      .select({ value: sql<number>`count(*)`.mapWith(Number) })
      .from(socialFollows)
      .where(and(eq(socialFollows.followingUserId, userId), eq(socialFollows.status, "accepted"))),
    tx
      .select({ value: sql<number>`count(*)`.mapWith(Number) })
      .from(socialFollows)
      .where(and(eq(socialFollows.followerUserId, userId), eq(socialFollows.status, "accepted"))),
  ]);
  return { followersCount: followers.value, followingCount: following.value };
}

export async function getMySocialProfileCore(tx: RlsTx, userId: string): Promise<SocialProfile> {
  const [row] = await tx.select(SOCIAL_PROFILE_COLUMNS).from(socialProfiles).where(eq(socialProfiles.userId, userId));
  if (!row) throw new DomainError("Profil bulunamadı.");
  const counts = await getFollowCounts(tx, userId);
  return { ...row, ...counts };
}

/**
 * SOCIAL-S6 §4/§5 — "canonical public-safe profile read by username" +
 * ARAYANA ÖZEL ilişki durumu. `isBlocked` S2.1'in caller-bound
 * `social_has_block_with_current_user`i ile hesaplanır: BÖLÜCÜ hiçbir zaman
 * "kim kimi engelledi" sorusunu SORAMAZ (fonksiyon imzasında bu soru zaten
 * ifade edilemez, §5 "do not introduce getBlockRelationship(userA, userB)
 * with arbitrary two-user parameters") — yalnızca "viewer ile target arasında
 * bir engelleme VAR MI" öğrenir, yön sızdırılmaz.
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
  const [row] = await tx.select(SOCIAL_PROFILE_COLUMNS).from(socialProfiles).where(eq(socialProfiles.username, normalized));
  if (!row) throw new DomainError("Kullanıcı bulunamadı.");
  const counts = await getFollowCounts(tx, row.userId);

  if (row.userId === viewerUserId) {
    return { ...row, ...counts, isFollowing: false, followStatus: "none", followsYou: false, isBlocked: false };
  }

  const [[outgoing], [incoming], [blockRow]] = await Promise.all([
    tx
      .select({ status: socialFollows.status })
      .from(socialFollows)
      .where(and(eq(socialFollows.followerUserId, viewerUserId), eq(socialFollows.followingUserId, row.userId))),
    tx
      .select({ status: socialFollows.status })
      .from(socialFollows)
      .where(
        and(eq(socialFollows.followerUserId, row.userId), eq(socialFollows.followingUserId, viewerUserId), eq(socialFollows.status, "accepted")),
      ),
    tx.execute<{ result: boolean }>(sql`select public.social_has_block_with_current_user(${row.userId}::uuid) as result`),
  ]);

  const followStatus: ProfileFollowStatus = outgoing?.status ?? "none";
  return {
    ...row,
    ...counts,
    isFollowing: followStatus === "accepted",
    followStatus,
    followsYou: Boolean(incoming),
    isBlocked: blockRow?.result ?? false,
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
