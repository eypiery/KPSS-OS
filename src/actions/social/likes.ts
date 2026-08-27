"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import type { ActionResult } from "@/actions/study-sessions";

const idSchema = z.string().uuid("Geçersiz gönderi.");

export async function likePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    await socialServiceClient.likePost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Beğeni başarısız.", "likePost") };
  }
}

export async function unlikePost(postId: string): Promise<ActionResult<null>> {
  const parsed = idSchema.safeParse(postId);
  if (!parsed.success) return { ok: false, error: "Geçersiz gönderi." };

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    await socialServiceClient.unlikePost(token, parsed.data);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Beğeni kaldırılamadı.", "unlikePost") };
  }
}
