"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialPost } from "./converter";
import type {
  ProfilePostPage,
  ProfilePostsOptions,
} from "@/application/social/profile-posts";
import type { SocialPost, PostType } from "@/application/social/posts";
import type { ActionResult } from "@/actions/study-sessions";

export type { ProfilePostPage, ProfilePostsOptions, SocialPost, PostType };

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
    const token = await getAuthenticatedUserToken();
    const profile = await socialServiceClient.getProfileByUsername(token ?? undefined, parsedUsername.data);
    if (!profile) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    const feedDto = await socialServiceClient.getUserPosts(token ?? undefined, profile.userId, parsedOpts.data);
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    return {
      ok: true,
      data: {
        items: feedDto.items.map(dtoToSocialPost),
        nextCursor: feedDto.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Profil gönderileri alınamadı.", "getSocialProfilePosts") };
  }
}
