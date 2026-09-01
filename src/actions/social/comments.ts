"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSafeComment } from "./converter";
import type { CommentPage, SafeComment } from "@/application/social/comments";
import type { ActionResult } from "@/actions/study-sessions";

export type { CommentPage, SafeComment };

const idSchema = z.string().uuid("Geçersiz kimlik.");
const bodySchema = z.string().min(1, "Yorum boş olamaz.").max(2000, "Yorum çok uzun.");
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function createComment(postId: string, body: string): Promise<ActionResult<SafeComment>> {
  const parsedId = idSchema.safeParse(postId);
  const parsedBody = bodySchema.safeParse(body);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };
  if (!parsedBody.success) return { ok: false, error: parsedBody.error.issues[0]?.message ?? "Geçersiz yorum.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_comment_create");

    const commentDto = await socialServiceClient.createComment(token, parsedId.data, {
      text: parsedBody.data,
    });
    if (!commentDto) return { ok: false, error: "Yorum servisine ulaşılamadı." };

    return { ok: true, data: dtoToSafeComment(commentDto) };
  } catch (err) {
    return toActionResultError(err, "Yorum eklenemedi.", "createComment");
  }
}

export async function deleteComment(commentId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(commentId);
  if (!parsed.success) return { ok: false, error: "Geçersiz yorum.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_comment_create");

    const success = await socialServiceClient.deleteComment(token, parsed.data);
    if (!success) return { ok: false, error: "Yorum silinemedi veya yetki yok." };

    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Yorum silinemedi.", "deleteComment");
  }
}

export async function getPostComments(postId: string, opts: PageOptionsInput = {}): Promise<ActionResult<CommentPage>> {
  const parsedId = idSchema.safeParse(postId);
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedId.success) return { ok: false, error: "Geçersiz gönderi." };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const token = await getAuthenticatedUserToken();
    const res = await socialServiceClient.getComments(token ?? undefined, parsedId.data, parsedOpts.data);
    if (!res) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    return {
      ok: true,
      data: {
        items: res.items.map((c) => dtoToSafeComment(c)),
        nextCursor: res.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Yorumlar alınamadı.", "getPostComments") };
  }
}
