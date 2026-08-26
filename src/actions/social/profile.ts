"use server";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  getMySocialProfileCore,
  getSocialProfileByUsernameCore,
  updateMySocialProfileCore,
  updateSocialProfileSchema,
  type PublicSocialProfile,
  type SocialProfile,
  type UpdateSocialProfileInput,
} from "@/application/social/profile";
import type { ActionResult } from "@/actions/study-sessions";

export type { PublicSocialProfile, SocialProfile, UpdateSocialProfileInput };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getMySocialProfile(): Promise<ActionResult<SocialProfile>> {
  try {
    const userId = await getAuthenticatedUserId();
    const profile = await withRlsReadDb(userId, (tx) => getMySocialProfileCore(tx, userId));
    return { ok: true, data: profile };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Profil alınamadı.", "getMySocialProfile") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getSocialProfileByUsername(username: string): Promise<ActionResult<PublicSocialProfile>> {
  try {
    const userId = await getAuthenticatedUserId();
    const profile = await withRlsReadDb(userId, (tx) => getSocialProfileByUsernameCore(tx, userId, username));
    return { ok: true, data: profile };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Profil alınamadı.", "getSocialProfileByUsername") };
  }
}

export async function updateMySocialProfile(input: UpdateSocialProfileInput): Promise<ActionResult<SocialProfile>> {
  const parsed = updateSocialProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const profile = await withRlsDb(userId, (tx) => updateMySocialProfileCore(tx, userId, parsed.data));
    return { ok: true, data: profile };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Profil güncellenemedi.", "updateMySocialProfile") };
  }
}
