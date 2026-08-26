"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  getSocialProfilePostsCore,
  type ProfilePostPage,
  type ProfilePostsOptions,
} from "@/application/social/profile-posts";
import type { SocialPost, PostType } from "@/application/social/posts";
import type { ActionResult } from "@/actions/study-sessions";

export type { ProfilePostPage, ProfilePostsOptions, SocialPost, PostType };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const postTypeSchema = z.enum([
  "manual",
  "study_session",
  "topic_completed",
  "exam_result",
  "streak",
]);

const profilePostsOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  postType: postTypeSchema.optional(),
});

const usernameSchema = z.string().trim().min(1, "Kullanıcı adı gerekli.");

/**
 * SOCIAL-S12A — Profil Gönderi Zaman Çizelgesi Server Action.
 *
 * DB-SCALE-A: Salt okunur sorgu, replica-capable (`withRlsReadDb`) yolundan çalışır.
 */
export async function getSocialProfilePosts(
  username: string,
  opts: ProfilePostsOptions = {},
): Promise<ActionResult<ProfilePostPage>> {
  const parsedUsername = usernameSchema.safeParse(username);
  if (!parsedUsername.success) {
    return { ok: false, error: parsedUsername.error.issues[0]?.message ?? "Geçersiz kullanıcı adı." };
  }

  const parsedOpts = profilePostsOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama veya filtre." };
  }

  try {
    const viewerUserId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(viewerUserId, (tx) =>
      getSocialProfilePostsCore(tx, viewerUserId, parsedUsername.data, parsedOpts.data),
    );
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Profil gönderileri alınamadı.", "getSocialProfilePosts") };
  }
}
