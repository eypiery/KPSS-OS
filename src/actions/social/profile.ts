"use server";

import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialProfile } from "./converter";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import {
  updateSocialProfileSchema,
  type PublicSocialProfile,
  type SocialProfile,
  type UpdateSocialProfileInput,
} from "@/application/social/profile";
import type { ActionResult } from "@/actions/study-sessions";

export type { PublicSocialProfile, SocialProfile, UpdateSocialProfileInput };

export async function getMySocialProfile(): Promise<ActionResult<SocialProfile>> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    const token = await getAuthenticatedUserToken();
    const profileDto = await socialServiceClient.getProfile(token ?? undefined, user.id);
    if (!profileDto) {
      // Fallback empty profile for seamless bootstrap
      return {
        ok: true,
        data: {
          userId: user.id,
          username: user.email ? user.email.split("@")[0] : `user_${user.id.slice(0, 8)}`,
          displayName: null,
          bio: null,
          avatarUrl: null,
          accountVisibility: "public",
          followersCount: 0,
          followingCount: 0,
          createdAt: new Date(),
        },
      };
    }

    return { ok: true, data: dtoToSocialProfile(profileDto) };
  } catch (err) {
    return toActionResultError(err, "Profil alınamadı.", "getMySocialProfile");
  }
}

export async function getSocialProfileByUsername(username: string): Promise<ActionResult<PublicSocialProfile>> {
  try {
    const token = await getAuthenticatedUserToken();
    const profileDto = await socialServiceClient.getProfileByUsername(token ?? undefined, username);
    if (!profileDto) return { ok: false, error: "Profil bulunamadı." };

    const baseProfile = dtoToSocialProfile(profileDto);
    const publicProfile: PublicSocialProfile = {
      ...baseProfile,
      isFollowing: Boolean(profileDto.isFollowing),
      followStatus: profileDto.isFollowing ? "accepted" : "none",
      followsYou: Boolean(profileDto.isFollowedBy),
      isBlocked: Boolean(profileDto.isBlocked),
    };

    return { ok: true, data: publicProfile };
  } catch (err) {
    return toActionResultError(err, "Profil alınamadı.", "getSocialProfileByUsername");
  }
}

export async function updateMySocialProfile(input: UpdateSocialProfileInput): Promise<ActionResult<SocialProfile>> {
  const parsed = updateSocialProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "settings_write");

    const updatedDto = await socialServiceClient.updateProfile(token, {
      displayName: parsed.data.displayName ?? undefined,
      bio: parsed.data.bio ?? undefined,
      avatarUrl: parsed.data.avatarUrl ?? undefined,
    });
    if (!updatedDto) return { ok: false, error: "Profil güncellenemedi." };

    return { ok: true, data: dtoToSocialProfile(updatedDto) };
  } catch (err) {
    return toActionResultError(err, "Profil güncellenemedi.", "updateMySocialProfile");
  }
}
