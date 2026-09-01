"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import type { ActionResult } from "@/actions/study-sessions";

const idSchema = z.string().uuid("Geçersiz gönderi.");

export async function likePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.likePost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Beğeni başarısız.", "likePost");
  }
}

export async function unlikePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_interaction");

    await socialServiceClient.unlikePost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Beğeni kaldırılamadı.", "unlikePost");
  }
}
