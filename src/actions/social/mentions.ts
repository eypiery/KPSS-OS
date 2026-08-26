"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  resolveMentionedProfilesCore,
  type SafeMentionProfile,
} from "@/application/social/mentions";
import { MAX_MENTIONS_PER_TEXT } from "@/domain/social/mentions";
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "@/domain/social/username";
import type { ActionResult } from "@/actions/study-sessions";

export type { SafeMentionProfile };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const resolveMentionsSchema = z
  .array(z.string().min(USERNAME_MIN_LENGTH, "Kullanıcı adı çok kısa.").max(USERNAME_MAX_LENGTH, "Kullanıcı adı çok uzun."))
  .max(MAX_MENTIONS_PER_TEXT, `En fazla ${MAX_MENTIONS_PER_TEXT} kullanıcı adı çözümlenebilir.`);

/** SOCIAL-S8B — replica-safe read action for mention resolution. */
export async function resolveSocialMentions(
  usernames: string[],
): Promise<ActionResult<SafeMentionProfile[]>> {
  const parsed = resolveMentionsSchema.safeParse(usernames);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz kullanıcı adları." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const profiles = await withRlsReadDb(userId, (tx) =>
      resolveMentionedProfilesCore(tx, userId, parsed.data),
    );
    return { ok: true, data: profiles };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bahsedilen profiller alınamadı.", "resolveSocialMentions") };
  }
}
