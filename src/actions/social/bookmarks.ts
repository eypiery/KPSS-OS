"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialPost } from "./converter";
import type {
  BookmarkedPost,
  BookmarkedPostPage,
} from "@/application/social/bookmarks";
import type { ActionResult } from "@/actions/study-sessions";

export type { BookmarkedPost, BookmarkedPostPage };

const idSchema = z.string().uuid("Geçersiz gönderi.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function bookmarkPost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.bookmarkPost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Gönderi kaydedilemedi.", "bookmarkPost");
  }
}

export async function unbookmarkPost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.unbookmarkPost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Kaydedilen gönderi kaldırılamadı.", "unbookmarkPost");
  }
}

export async function getBookmarkedPosts(opts: PageOptionsInput = {}): Promise<ActionResult<BookmarkedPostPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const feedDto = await socialServiceClient.getTimelineFeed(token, parsedOpts.data);
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    // Filter bookmarked items
    const bookmarkedPosts: BookmarkedPost[] = feedDto.items
      .filter((p) => p.isBookmarked)
      .map((p) => ({
        ...dtoToSocialPost(p),
        bookmarkCreatedAt: new Date(p.createdAt),
      }));

    return {
      ok: true,
      data: {
        items: bookmarkedPosts,
        nextCursor: feedDto.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kaydedilenler alınamadı.", "getBookmarkedPosts") };
  }
}
