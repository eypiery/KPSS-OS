"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import { MAX_SEARCH_QUERY_LENGTH, MIN_SEARCH_QUERY_LENGTH } from "@/application/input-limits";
import {
  discoverPeopleCore,
  discoverStudyPostsCore,
  getSuggestedSocialProfilesCore,
  searchSocialProfilesCore,
  MAX_SUGGESTIONS_LIMIT,
  type DiscoverStudyPostsFilters,
  type DiscoveryItem,
  type SearchResultItem,
  type SuggestedSocialProfile,
  type SuggestedSocialProfilesOptions,
} from "@/application/social/discovery";
import type { ListPage } from "@/application/social/pagination";
import type { SocialPost } from "@/application/social/posts";
import type { ActionResult } from "@/actions/study-sessions";

export type {
  DiscoverStudyPostsFilters,
  DiscoveryItem,
  SearchResultItem,
  SuggestedSocialProfile,
  SuggestedSocialProfilesOptions,
};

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

const discoverStudyPostsSchema = z.object({
  postType: z.enum(["manual", "study_session", "topic_completed", "exam_result", "streak"]).optional(),
  authorUserId: z.string().uuid("Geçersiz kullanıcı.").optional(),
  subjectId: z.string().uuid("Geçersiz ders.").optional(),
  topicId: z.string().uuid("Geçersiz konu.").optional(),
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export type DiscoverStudyPostsInput = z.infer<typeof discoverStudyPostsSchema>;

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

/** SOCIAL-S8A — replica-capable saf okuma. KPSS çalışma içeriği keşif akışı. */
export async function discoverStudyPosts(
  filters: DiscoverStudyPostsInput = {},
): Promise<ActionResult<ListPage<SocialPost>>> {
  const parsedFilters = discoverStudyPostsSchema.safeParse(filters);
  if (!parsedFilters.success) {
    return { ok: false, error: parsedFilters.error.issues[0]?.message ?? "Geçersiz filtre." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) =>
      discoverStudyPostsCore(tx, userId, parsedFilters.data),
    );
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İçerik keşfi alınamadı.", "discoverStudyPosts") };
  }
}

const suggestedProfilesSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(MAX_SUGGESTIONS_LIMIT, `Limit en fazla ${MAX_SUGGESTIONS_LIMIT} olabilir.`).optional(),
});
export type SuggestedSocialProfilesInput = z.infer<typeof suggestedProfilesSchema>;

/** SOCIAL-S10A — replica-capable saf okuma. Önerilen çalışma arkadaşları ("Who to Follow"). */
export async function getSuggestedSocialProfiles(
  opts: SuggestedSocialProfilesInput = {},
): Promise<ActionResult<ListPage<SuggestedSocialProfile>>> {
  const parsedOpts = suggestedProfilesSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const page = await withRlsReadDb(userId, (tx) =>
      getSuggestedSocialProfilesCore(tx, userId, parsedOpts.data),
    );
    return { ok: true, data: page };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Önerilen kullanıcılar alınamadı.", "getSuggestedSocialProfiles") };
  }
}

