"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  bookmarkPostCore,
  getBookmarkedPostsCore,
  unbookmarkPostCore,
  type BookmarkedPost,
  type BookmarkedPostPage,
} from "@/application/social/bookmarks";
import type { ActionResult } from "@/actions/study-sessions";

export type { BookmarkedPost, BookmarkedPostPage };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const idSchema = z.string().uuid("Geçersiz gönderi.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

/** §7 — mutasyon, `withRlsDb`/PRIMARY. `userId` HER ZAMAN oturumdan (actor identity server-derived) — istemci başka bir kullanıcı için bookmark oluşturamaz. */
export async function bookmarkPost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => bookmarkPostCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Gönderi kaydedilemedi.", "bookmarkPost") };
  }
}

export async function unbookmarkPost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => unbookmarkPostCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kaydedilen gönderi kaldırılamadı.", "unbookmarkPost") };
  }
}

/** §7 — saf okuma, replica-capable yol (DB-SCALE-A). Hedef kullanıcı parametresi BİLEREK yok — bookmarklar tamamen özeldir (§3), her zaman arayanın kendi listesi. */
export async function getBookmarkedPosts(opts: PageOptionsInput = {}): Promise<ActionResult<BookmarkedPostPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => getBookmarkedPostsCore(tx, userId, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kaydedilenler alınamadı.", "getBookmarkedPosts") };
  }
}
