"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import { getHomeFeedCore, type FeedPage } from "@/application/social/feed";
import type { ActionResult } from "@/actions/study-sessions";

export type { FeedPage };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

/**
 * §16 — RLS bypass EDİLMEZ: kimlik çerezden çözülür, gerçek `withRlsReadDb`
 * (authenticated + auth.uid()) bağlamında okunur. `actingAs` YOK — hedef
 * kullanıcı parametre olarak bile alınmaz, "ev akışı" her zaman ARAYANIN
 * kendisidir.
 *
 * DB-SCALE-A — saf okuma, mutasyon YOK: replica-capable okuma yolu
 * (`withRlsReadDb`) kullanır. Kendi yazımını hemen görmesi gereken bir
 * "read-after-write" akışı DEĞİL.
 */
export async function getHomeFeed(opts: PageOptionsInput = {}): Promise<ActionResult<FeedPage>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => getHomeFeedCore(tx, userId, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Akış alınamadı.", "getHomeFeed") };
  }
}
