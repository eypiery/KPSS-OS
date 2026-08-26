"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import { likePostCore, unlikePostCore } from "@/application/social/likes";
import type { ActionResult } from "@/actions/study-sessions";

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const idSchema = z.string().uuid("Geçersiz gönderi.");

export async function likePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => likePostCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Beğeni başarısız.", "likePost") };
  }
}

export async function unlikePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => unlikePostCore(tx, userId, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Beğeni kaldırılamadı.", "unlikePost") };
  }
}
