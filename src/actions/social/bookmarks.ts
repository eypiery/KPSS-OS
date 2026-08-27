"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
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
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    await socialServiceClient.bookmarkPost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi kaydedilemedi.", "bookmarkPost") };
  }
}

export async function unbookmarkPost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    await socialServiceClient.unbookmarkPost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kaydedilen gönderi kaldırılamadı.", "unbookmarkPost") };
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
