"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialPost } from "./converter";
import type { FeedPage } from "@/application/social/feed";
import type { ActionResult } from "@/actions/study-sessions";

export type { FeedPage };

const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

export async function getHomeFeed(opts: PageOptionsInput = {}): Promise<ActionResult<FeedPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) {
      return { ok: false, error: "Oturum bulunamadı." };
    }

    const feedDto = await socialServiceClient.getTimelineFeed(token, parsedOpts.data);
    if (!feedDto) {
      return {
        ok: true,
        data: {
          items: [],
          nextCursor: null,
        },
      };
    }

    const items = feedDto.items.map(dtoToSocialPost);
    return {
      ok: true,
      data: {
        items,
        nextCursor: feedDto.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Akış alınamadı.", "getHomeFeed") };
  }
}
