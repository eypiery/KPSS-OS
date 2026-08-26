"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import {
  createCommentCore,
  deleteCommentCore,
  getPostCommentsCore,
  type CommentPage,
  type SafeComment,
} from "@/application/social/comments";
import type { ActionResult } from "@/actions/study-sessions";

export type { CommentPage, SafeComment };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const idSchema = z.string().uuid("Geçersiz kimlik.");
const bodySchema = z.string().max(2000, "Yorum çok uzun.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function createComment(postId: string, body: string): Promise<ActionResult<SafeComment>> {
  const parsedId = idSchema.safeParse(postId);
  const parsedBody = bodySchema.safeParse(body);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi." };
  if (!parsedBody.success) return { ok: false, error: parsedBody.error.issues[0]?.message ?? "Geçersiz yorum." };

  try {
    const userId = await getAuthenticatedUserId();
    const comment = await withRlsDb(userId, (tx) => createCommentCore(tx, userId, parsedId.data, parsedBody.data));
    return { ok: true, data: comment };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Yorum eklenemedi.", "createComment") };
  }
}

export async function deleteComment(commentId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(commentId);
  if (!parsed.success) return { ok: false, error: "Geçersiz yorum." };

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => deleteCommentCore(tx, parsed.data));
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Yorum silinemedi.", "deleteComment") };
  }
}

/** DB-SCALE-A — saf okuma, replica-capable yol. */
export async function getPostComments(postId: string, opts: PageOptionsInput = {}): Promise<ActionResult<CommentPage>> {
  const parsedId = idSchema.safeParse(postId);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => getPostCommentsCore(tx, parsedId.data, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Yorumlar alınamadı.", "getPostComments") };
  }
}
