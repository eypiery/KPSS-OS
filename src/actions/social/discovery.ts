"use server";

import { z } from "zod";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { toSafeError } from "@/application/safe-error";
import { MAX_SEARCH_QUERY_LENGTH, MIN_SEARCH_QUERY_LENGTH } from "@/application/input-limits";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { dtoToSocialPost } from "./converter";
import {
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

export async function searchSocialProfiles(
  query: string,
  opts: PageOptionsInput = {},
): Promise<ActionResult<ListPage<SearchResultItem>>> {
  const parsedQuery = searchQuerySchema.safeParse(query.trim());
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedQuery.success) return { ok: false, error: `Arama sorgusu ${MIN_SEARCH_QUERY_LENGTH}-${MAX_SEARCH_QUERY_LENGTH} karakter olmalı.` };
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    return { ok: true, data: { items: [], nextCursor: null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Arama başarısız.", "searchSocialProfiles") };
  }
}

export async function discoverPeople(opts: PageOptionsInput = {}): Promise<ActionResult<ListPage<DiscoveryItem>>> {
  const parsedOpts = pageOptionsSchema.safeParse(opts);
  if (!parsedOpts.success) return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };

  try {
    const token = await getAuthenticatedUserToken();
    const feedDto = await socialServiceClient.getDiscoveryFeed(token ?? undefined, parsedOpts.data);
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    const items: DiscoveryItem[] = feedDto.items.map((p) => ({
      userId: p.authorId,
      username: p.authorUsername,
      displayName: p.authorDisplayName ?? null,
      avatarUrl: p.authorAvatarUrl ?? null,
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      mutualCount: 0,
      isFollowing: false,
      followsYou: false,
    }));

    return { ok: true, data: { items, nextCursor: feedDto.nextCursor ?? null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Keşif alınamadı.", "discoverPeople") };
  }
}

export async function discoverStudyPosts(
  filters: DiscoverStudyPostsInput = {},
): Promise<ActionResult<ListPage<SocialPost>>> {
  const parsedFilters = discoverStudyPostsSchema.safeParse(filters);
  if (!parsedFilters.success) {
    return { ok: false, error: parsedFilters.error.issues[0]?.message ?? "Geçersiz filtre." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    const feedDto = await socialServiceClient.getDiscoveryFeed(token ?? undefined, parsedFilters.data);
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    const items = feedDto.items.map(dtoToSocialPost);
    return { ok: true, data: { items, nextCursor: feedDto.nextCursor ?? null } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İçerik keşfi alınamadı.", "discoverStudyPosts") };
  }
}

const suggestedProfilesSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(MAX_SUGGESTIONS_LIMIT, `Limit en fazla ${MAX_SUGGESTIONS_LIMIT} olabilir.`).optional(),
});
export type SuggestedSocialProfilesInput = z.infer<typeof suggestedProfilesSchema>;

export async function getSuggestedSocialProfiles(
  opts: SuggestedSocialProfilesInput = {},
): Promise<ActionResult<ListPage<SuggestedSocialProfile>>> {
  const parsedOpts = suggestedProfilesSchema.safeParse(opts);
  if (!parsedOpts.success) {
    return { ok: false, error: parsedOpts.error.issues[0]?.message ?? "Geçersiz sayfalama." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    const feedDto = await socialServiceClient.getDiscoveryFeed(token ?? undefined, { limit: parsedOpts.data.limit });
    if (!feedDto) {
      return { ok: true, data: { items: [], nextCursor: null } };
    }

    const seenUsers = new Set<string>();
    const suggestions: SuggestedSocialProfile[] = [];
    for (const post of feedDto.items) {
      if (!seenUsers.has(post.authorId)) {
        seenUsers.add(post.authorId);
        suggestions.push({
          userId: post.authorId,
          username: post.authorUsername,
          displayName: post.authorDisplayName ?? null,
          avatarUrl: post.authorAvatarUrl ?? null,
          bio: null,
          accountVisibility: "public",
          mutualConnectionsCount: 0,
          followsYou: false,
        });
      }
    }

    return {
      ok: true,
      data: {
        items: suggestions,
        nextCursor: feedDto.nextCursor ?? null,
      },
    };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Önerilen kullanıcılar alınamadı.", "getSuggestedSocialProfiles") };
  }
}
