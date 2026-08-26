"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import { MAX_SEARCH_QUERY_LENGTH, MIN_SEARCH_QUERY_LENGTH } from "@/application/input-limits";
import {
  discoverPeopleCore,
  searchSocialProfilesCore,
  type DiscoveryItem,
  type SearchResultItem,
} from "@/application/social/discovery";
import type { ListPage } from "@/application/social/pagination";
import type { ActionResult } from "@/actions/study-sessions";

export type { DiscoveryItem, SearchResultItem };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const searchQuerySchema = z.string().min(MIN_SEARCH_QUERY_LENGTH).max(MAX_SEARCH_QUERY_LENGTH);
const pageOptionsSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type PageOptionsInput = z.infer<typeof pageOptionsSchema>;

/** SOCIAL-S6 §2/§3 — replica-capable saf okuma. `searchSocialProfilesCore`nin kendisi PostgreSQL'e özgü hiçbir şeyi buraya sızdırmaz. */
export async function searchSocialProfiles(
  query: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<SearchResultItem>>> {
  const parsedQuery = searchQuerySchema.safeParse(query.trim());
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedQuery.success) return { ok: false, error: `Arama sorgusu ${MIN_SEARCH_QUERY_LENGTH}-${MAX_SEARCH_QUERY_LENGTH} karakter olmalı.` };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => searchSocialProfilesCore(tx, userId, parsedQuery.data, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Arama başarısız.", "searchSocialProfiles") };
  }
}

/** SOCIAL-S6 §8 — replica-capable saf okuma. Hedef parametresi BİLEREK yok — her zaman arayanın kendi keşif akışı. */
export async function discoverPeople(opts: PageOptionsInput = {}): Promise<ActionResult<ListPage<DiscoveryItem>>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) => discoverPeopleCore(tx, userId, parsedOpts.data));
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Keşif alınamadı.", "discoverPeople") };
  }
}
