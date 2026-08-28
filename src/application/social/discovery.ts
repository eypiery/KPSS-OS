import { and, asc, desc, eq, gt, isNotNull, lt, or, sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { socialPosts, socialProfiles } from "@/db/schema/legacy";
import { DomainError } from "@/application/safe-error";
import { MAX_SEARCH_QUERY_LENGTH, MIN_SEARCH_QUERY_LENGTH } from "@/application/input-limits";
import { normalizeUsername, USERNAME_MAX_LENGTH } from "@/domain/social/username";
import { clampLimit, decodeCreatedAtIdCursor, paginateByCreatedAtId, type ListPage } from "@/application/social/pagination";
import { buildPostSelectColumns, toSocialPost, type PostType, type SocialPost } from "@/application/social/posts";

/**
 * SOCIAL-S6 §3 — bu dosya arama/keşif için TEK application boundary'sidir.
 * Bugün doğrudan PostgreSQL sorgular; ileride bir `SearchProvider` (OpenSearch/
 * Typesense/Meilisearch) arkasına taşınacaksa, taşınması gereken TEK yer
 * burasıdır — Server Action'lar veya çağıranlar PostgreSQL'e özgü hiçbir
 * detay (LIKE, index, EXPLAIN) BİLMEZ, yalnızca bu fonksiyonların imzasını
 * ve `SearchResultItem`/`DiscoveryItem` şeklini bilir.
 */

export type SearchResultItem = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

function toSearchResultItem(row: {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}): SearchResultItem {
  // `username IS NOT NULL` sorgu koşuluyla zaten garanti edilir (aşağı bkz.) —
  // Drizzle'ın statik tipi nullable'ı korur, burada yalnızca bunu yansıtırız.
  return { userId: row.userId, username: row.username as string, displayName: row.displayName, avatarUrl: row.avatarUrl };
}

/** Yalnızca `username`i taşır — `username` UNIQUE olduğundan tek başına sıralama/imleç anahtarı olarak yeterlidir. */
function encodeSearchCursor(username: string): string {
  return Buffer.from(username, "utf8").toString("base64url");
}

const MAX_CURSOR_LENGTH = 200;

function decodeSearchCursor(cursor: string): string {
  if (cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) throw new DomainError("Geçersiz sayfalama imleci.");
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }
  if (decoded.length === 0 || decoded.length > USERNAME_MAX_LENGTH) throw new DomainError("Geçersiz sayfalama imleci.");
  return decoded;
}

/**
 * SOCIAL-S6 §2/§11 — sınırlı, index-dostu ÖNEK (prefix) araması. Substring/
 * fuzzy arama BİLEREK yok — `pg_trgm` gibi bir uzantı yalnızca EXPLAIN gerçek
 * bir ihtiyaç kanıtlarsa eklenir (§11), ve TEST ölçeğinde/bu fazda öyle bir
 * kanıt yok (bkz. final rapor EXPLAIN bölümü).
 *
 * Engelleme (§2 "A and B blocking each other: neither should appear in the
 * other's search results") `social_profiles`in KENDİ RLS'i tarafından
 * UYGULANMAZ (`select_all_authenticated` politikası tüm satırları açar,
 * bkz. migration 0038) — bu yüzden burada UYGULAMA SEVİYESİNDE, S2.1'in
 * caller-bound `social_has_block_with_current_user`iyle (arayana bağlı,
 * keyfi iki-taraflı sorgu YOK) filtrelenir.
 */
export async function searchSocialProfilesCore(
  tx: RlsTx,
  viewerUserId: string,
  rawQuery: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<ListPage<SearchResultItem>> {
  const trimmed = rawQuery.trim();
  if (trimmed.length < MIN_SEARCH_QUERY_LENGTH || trimmed.length > MAX_SEARCH_QUERY_LENGTH) {
    throw new DomainError(`Arama sorgusu ${MIN_SEARCH_QUERY_LENGTH}-${MAX_SEARCH_QUERY_LENGTH} karakter olmalı.`);
  }
  const limit = clampLimit(opts.limit);

  // `username` zaten kanonik küçük harfle saklanır (S1) — sorgu tarafında
  // `normalizeUsername` ile eşlenir. `displayName` orijinal casing'i korur,
  // bu yüzden karşılaştırma `lower(...)` ile yapılır.
  const usernamePrefix = `${normalizeUsername(trimmed)}%`;
  const displayNamePrefix = `${trimmed.toLowerCase()}%`;

  const conditions = [
    isNotNull(socialProfiles.username),
    sql`not public.social_has_block_with_current_user(${socialProfiles.userId})`,
    or(sql`${socialProfiles.username} like ${usernamePrefix}`, sql`lower(${socialProfiles.displayName}) like ${displayNamePrefix}`)!,
  ];
  if (opts.cursor) {
    conditions.push(gt(socialProfiles.username, decodeSearchCursor(opts.cursor)));
  }

  const rows = await tx
    .select({
      userId: socialProfiles.userId,
      username: socialProfiles.username,
      displayName: socialProfiles.displayName,
      avatarUrl: socialProfiles.avatarUrl,
    })
    .from(socialProfiles)
    .where(and(...conditions))
    .orderBy(asc(socialProfiles.username))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map(toSearchResultItem);
  const nextCursor = hasMore ? encodeSearchCursor(items[items.length - 1].username) : null;
  return { items, nextCursor };
}

export type DiscoveryItem = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  mutualCount: number;
};

function encodeDiscoveryCursor(mutualCount: number, username: string): string {
  return Buffer.from(`${mutualCount}|${username}`, "utf8").toString("base64url");
}

function decodeDiscoveryCursor(cursor: string): { mutualCount: number; username: string } {
  if (cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) throw new DomainError("Geçersiz sayfalama imleci.");
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }
  const sepIndex = decoded.indexOf("|");
  if (sepIndex < 1) throw new DomainError("Geçersiz sayfalama imleci.");
  const mutualCountRaw = decoded.slice(0, sepIndex);
  const username = decoded.slice(sepIndex + 1);
  const mutualCount = Number(mutualCountRaw);
  if (!/^\d+$/.test(mutualCountRaw) || !Number.isSafeInteger(mutualCount)) throw new DomainError("Geçersiz sayfalama imleci.");
  if (username.length === 0 || username.length > USERNAME_MAX_LENGTH) throw new DomainError("Geçersiz sayfalama imleci.");
  return { mutualCount, username };
}

type DiscoveryRow = { user_id: string; username: string; display_name: string | null; avatar_url: string | null; mutual_count: number };

/**
 * SOCIAL-S6 §8/§9 — basit, deterministik keşif. ML/tavsiye motoru DEĞİL.
 * Sıralama: (1) mutual-follow sinyali — viewer'ın takip ettiği kişilerden
 * kaçının bu adayı takip ettiği (`social_follows` üzerinde iki-adımlı bir
 * self-join, YALNIZCA bu tablo üzerinde — `social_profiles`e dokunmadan
 * önce zaten `social_follows_follower_idx` ile sınırlı/index-dostu); (2)
 * kararlı `username` (mevcut UNIQUE btree index'i kullanır, YENİ index YOK,
 * §11 "do not add speculative indexes"). Havuz `social_profiles` üzerinden
 * LEFT JOIN ile genişletilir (mutual sinyali sıfır olan adaylar da geri
 * dolgu/fallback olarak görünsün diye — yeni kullanıcıların boş bir keşif
 * akışı görmemesi için gerekli) — TEST ölçeğinde EXPLAIN ile doğrulanmıştır
 * (bkz. final rapor); GERÇEK milyon-satır ölçeğinde bu LEFT JOIN'in
 * `social_profiles`i tam taradığı NOT edilir — o zaman mutual-adaylar ve
 * fallback ayrı, sınırlı sorgulara bölünmelidir (bu faz kapsamında DEĞİL,
 * §8 "if mutual computation produces a bad query plan, use a simpler
 * deterministic ordering" ile tutarlı, dürüst bir ölçek notu).
 */
export async function discoverPeopleCore(
  tx: RlsTx,
  viewerUserId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<ListPage<DiscoveryItem>> {
  const limit = clampLimit(opts.limit);

  let cursorClause = sql``;
  if (opts.cursor) {
    const c = decodeDiscoveryCursor(opts.cursor);
    cursorClause = sql`and (candidate.mutual_count < ${c.mutualCount} or (candidate.mutual_count = ${c.mutualCount} and candidate.username > ${c.username}))`;
  }

  const rows = await tx.execute<DiscoveryRow>(sql`
    with candidate as (
      select
        sp.user_id,
        sp.username,
        sp.display_name,
        sp.avatar_url,
        (
          select count(*)::int from social_follows mutual
          where mutual.following_user_id = sp.user_id
            and mutual.status = 'accepted'
            and mutual.follower_user_id in (
              select following_user_id from social_follows
              where follower_user_id = ${viewerUserId}::uuid and status = 'accepted'
            )
        ) as mutual_count
      from social_profiles sp
      where sp.user_id <> ${viewerUserId}::uuid
        and sp.username is not null
        and not public.social_has_block_with_current_user(sp.user_id)
        and not exists (
          select 1 from social_follows f
          where f.follower_user_id = ${viewerUserId}::uuid and f.following_user_id = sp.user_id
        )
    )
    select user_id, username, display_name, avatar_url, mutual_count
    from candidate
    where true ${cursorClause}
    order by mutual_count desc, username asc
    limit ${limit + 1}
  `);

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items: DiscoveryItem[] = sliced.map((row) => ({
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    mutualCount: row.mutual_count,
  }));
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeDiscoveryCursor(last.mutualCount, last.username) : null;
  return { items, nextCursor };
}

export type SuggestedSocialProfile = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  accountVisibility: "public" | "private";
  mutualConnectionsCount: number;
  followsYou: boolean;
};

export type SuggestedSocialProfilesOptions = {
  cursor?: string;
  limit?: number;
};

export const DEFAULT_SUGGESTIONS_LIMIT = 10;
export const MAX_SUGGESTIONS_LIMIT = 30;

function clampSuggestionsLimit(raw?: number): number {
  if (raw === undefined || raw === null || Number.isNaN(raw)) return DEFAULT_SUGGESTIONS_LIMIT;
  return Math.min(Math.max(1, Math.floor(raw)), MAX_SUGGESTIONS_LIMIT);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SuggestedCursorPayload = {
  m: number;
  c: string;
  u: string;
};

function encodeSuggestedCursor(mutualCount: number, createdAt: Date, userId: string): string {
  const payload: SuggestedCursorPayload = {
    m: mutualCount,
    c: createdAt.toISOString(),
    u: userId,
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeSuggestedCursor(cursor: string): { mutualCount: number; createdAt: Date; userId: string } {
  if (!cursor || cursor.length > 300) throw new DomainError("Geçersiz sayfalama imleci.");
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as SuggestedCursorPayload;
    if (
      typeof parsed.m !== "number" ||
      typeof parsed.c !== "string" ||
      typeof parsed.u !== "string" ||
      !UUID_PATTERN.test(parsed.u)
    ) {
      throw new DomainError("Geçersiz sayfalama imleci.");
    }
    const createdAt = new Date(parsed.c);
    if (isNaN(createdAt.getTime())) throw new DomainError("Geçersiz sayfalama imleci.");
    return { mutualCount: parsed.m, createdAt, userId: parsed.u };
  } catch {
    throw new DomainError("Geçersiz sayfalama imleci.");
  }
}

type SuggestedProfileRow = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  account_visibility: "public" | "private";
  created_at: Date;
  mutual_count: number;
  follows_you: boolean;
};

/**
 * SOCIAL-S10A — Suggested Users / Social Graph Discovery ("Önerilen çalışma arkadaşları").
 *
 * Deterministik, ML-içermeyen, saf ilişkisel sosyal grafik önerisi.
 *
 * Sıralama ve Sinyaller:
 * 1. Ortak kabul edilmiş takipler (mutual_count DESC — arayanın takip ettiği kişileri takip eden adaylar)
 * 2. Sıfır-grafik ve eşitlik durumunda en yeni güvenli profiller (created_at DESC, user_id DESC)
 *
 * Dışlamalar:
 * - Arayanın kendisi (sp.user_id <> viewerUserId)
 * - Arayanın zaten takip ettiği kullanıcılar (accepted)
 * - Arayanın bekleyen takip isteği gönderdiği kullanıcılar (pending)
 * - Çift yönlü engellenmiş kullanıcılar (not social_has_block_with_current_user)
 *
 * Performans ve Güvenlik:
 * - TEK SQL SORGUSU (N+1 = 0)
 * - Yalnızca güvenli profil projeksiyonu (e-posta/rol/dahili alanlar yok)
 * - OFFSET YOK: (mutual_count, created_at, user_id) bileşik anahtarı ile deterministik keyset sayfalama
 */
export async function getSuggestedSocialProfilesCore(
  tx: RlsTx,
  viewerUserId: string,
  opts: SuggestedSocialProfilesOptions = {},
): Promise<ListPage<SuggestedSocialProfile>> {
  const limit = clampSuggestionsLimit(opts.limit);

  let cursorClause = sql``;
  if (opts.cursor) {
    const c = decodeSuggestedCursor(opts.cursor);
    cursorClause = sql`and (
      candidate.mutual_count < ${c.mutualCount}
      or (candidate.mutual_count = ${c.mutualCount} and candidate.created_at < ${c.createdAt.toISOString()}::timestamptz)
      or (candidate.mutual_count = ${c.mutualCount} and candidate.created_at = ${c.createdAt.toISOString()}::timestamptz and candidate.user_id < ${c.userId}::uuid)
    )`;
  }

  const rows = await tx.execute<SuggestedProfileRow>(sql`
    with candidate as (
      select
        sp.user_id,
        sp.username,
        sp.display_name,
        sp.avatar_url,
        sp.bio,
        sp.account_visibility,
        sp.created_at,
        (
          select count(*)::int from social_follows mutual
          where mutual.follower_user_id = sp.user_id
            and mutual.status = 'accepted'
            and mutual.following_user_id in (
              select following_user_id from social_follows
              where follower_user_id = ${viewerUserId}::uuid and status = 'accepted'
            )
        ) as mutual_count,
        exists (
          select 1 from social_follows f_in
          where f_in.follower_user_id = sp.user_id
            and f_in.following_user_id = ${viewerUserId}::uuid
            and f_in.status = 'accepted'
        ) as follows_you
      from social_profiles sp
      where sp.user_id <> ${viewerUserId}::uuid
        and sp.username is not null
        and not public.social_has_block_with_current_user(sp.user_id)
        and not exists (
          select 1 from social_follows f_out
          where f_out.follower_user_id = ${viewerUserId}::uuid and f_out.following_user_id = sp.user_id
        )
    )
    select user_id, username, display_name, avatar_url, bio, account_visibility, created_at, mutual_count, follows_you
    from candidate
    where true ${cursorClause}
    order by mutual_count desc, created_at desc, user_id desc
    limit ${limit + 1}
  `);

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items: SuggestedSocialProfile[] = sliced.map((row) => ({
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    accountVisibility: row.account_visibility,
    mutualConnectionsCount: row.mutual_count,
    followsYou: Boolean(row.follows_you),
  }));

  const lastRow = sliced[sliced.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeSuggestedCursor(lastRow.mutual_count, new Date(lastRow.created_at), lastRow.user_id)
      : null;

  return { items, nextCursor };
}

export type DiscoverStudyPostsFilters = {
  postType?: PostType;
  authorUserId?: string;
  subjectId?: string;
  topicId?: string;
  cursor?: string;
  limit?: number;
};

/**
 * SOCIAL-S8A/SOCIAL-S11A — Study Content Discovery Read Model.
 * Deterministik, en yeni önce çalışma içeriği keşif akışı.
 * Desteklenen filtreler: postType, authorUserId, subjectId, topicId, cursor, limit.
 *
 * SOCIAL-S11A — subjectId/topicId filtreleri artık `social_posts.subject_id`/
 * `social_posts.topic_id`in (migration 0047, güvenli/sunucu-türetilmiş keşif
 * projeksiyonu, bkz. `db/schema/social/post.ts`) DOĞRUDAN sütun eşitliğiyle
 * çalışır — S8A'nın bıraktığı bilinen sınırlama artık KAPALI. `study_sessions`/
 * `user_topic_progress` gibi sahiplik-RLS'li tablolara okuma anında HİÇBİR
 * cross-user JOIN YOK, JSONB filtre de YOK — tek kaynak, herkese-açık
 * kataloğa (subjects/topics) FK'li bu iki kolon.
 *
 * N+1 YOK: sayfa başına tam olarak 1 SQL sorgusu, keyset cursor `(createdAt, id)`
 * ve `social_profiles` JOIN'li, `viewerHasLiked` inline alt sorgulu.
 *
 * PostgreSQL RLS `select_visible` politikası görünürlüğü (public, followers,
 * private, block izolasyonu) satır bazında denetler — IDOR bypass imkânsızdır.
 * Yeni filtreler bu politikanın YERİNE GEÇMEZ, yalnızca EK `and()` koşuludur.
 */
export async function discoverStudyPostsCore(
  tx: RlsTx,
  viewerUserId: string,
  filters: DiscoverStudyPostsFilters = {},
): Promise<ListPage<SocialPost>> {
  const limit = clampLimit(filters.limit);
  const conditions = [];

  if (filters.postType) {
    conditions.push(eq(socialPosts.postType, filters.postType));
  }

  if (filters.authorUserId) {
    conditions.push(eq(socialPosts.userId, filters.authorUserId));
  }

  if (filters.subjectId) {
    conditions.push(eq(socialPosts.subjectId, filters.subjectId));
  }

  if (filters.topicId) {
    conditions.push(eq(socialPosts.topicId, filters.topicId));
  }

  if (filters.cursor) {
    const cursor = decodeCreatedAtIdCursor(filters.cursor);
    conditions.push(
      or(
        lt(socialPosts.createdAt, cursor.createdAt),
        and(eq(socialPosts.createdAt, cursor.createdAt), lt(socialPosts.id, cursor.id)),
      )!,
    );
  }

  const rows = await tx
    .select(buildPostSelectColumns(viewerUserId))
    .from(socialPosts)
    .innerJoin(socialProfiles, eq(socialProfiles.userId, socialPosts.userId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(socialPosts.createdAt), desc(socialPosts.id))
    .limit(limit + 1);

  return paginateByCreatedAtId(rows.map(toSocialPost), limit);
}
