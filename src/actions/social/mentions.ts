"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { MAX_MENTIONS_PER_TEXT } from "@/domain/social/mentions";
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/domain/social/username";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import type { SafeMentionProfile } from "@/application/social/mentions";
import type { ActionResult } from "@/actions/study-sessions";

export type { SafeMentionProfile };

const resolveMentionsSchema = z
  .array(z.string().min(USERNAME_MIN_LENGTH, "Kullanıcı adı çok kısa.").max(USERNAME_MAX_LENGTH, "Kullanıcı adı çok uzun."))
  .max(MAX_MENTIONS_PER_TEXT, `En fazla ${MAX_MENTIONS_PER_TEXT} kullanıcı adı çözümlenebilir.`);

export async function resolveSocialMentions(
  usernames: string[],
): Promise<ActionResult<SafeMentionProfile[]>> {
  const parsed = resolveMentionsSchema.safeParse(usernames);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı adları." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    const results: SafeMentionProfile[] = [];

    for (const username of parsed.data) {
      const profile = await socialServiceClient.getProfileByUsername(token ?? undefined, username);
      if (profile) {
        results.push({
          userId: profile.userId,
          username: profile.username,
          displayName: profile.displayName ?? null,
          avatarUrl: profile.avatarUrl ?? null,
        });
      }
    }

    return { ok: true, data: results };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bahsedilen profiller alınamadı.", "resolveSocialMentions") };
  }
}
