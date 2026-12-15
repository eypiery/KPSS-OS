"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  GraduationCap,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import {
  discoverStudyPosts,
  searchSocialProfiles,
  type DiscoverStudyPostsInput,
  type SearchResultItem,
  type SuggestedSocialProfile,
} from "@/actions/social/discovery";
import { followOrRequest } from "@/actions/social/relationships";
import type { SocialPost } from "@/actions/social/posts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SocialPostCard } from "../social-post-card";

export type SubjectOption = { id: string; name: string };
export type TopicOption = { id: string; subjectId: string; name: string };

type DiscoverClientProps = {
  initialSuggestions: SuggestedSocialProfile[];
  suggestionsError: string | null;
  initialPosts: SocialPost[];
  initialPostsCursor: string | null;
  postsError: string | null;
  subjects: SubjectOption[];
  topics: TopicOption[];
};

const POST_TYPES = [
  { value: undefined, label: "Tümü" },
  { value: "study_session", label: "Çalışma" },
  { value: "topic_completed", label: "Konu" },
  { value: "exam_result", label: "Deneme" },
  { value: "streak", label: "Seri" },
  { value: "manual", label: "Paylaşım" },
] as const;

function profileName(profile: SuggestedSocialProfile | SearchResultItem): string {
  return profile.displayName ?? profile.username;
}

function profileInitials(profile: SuggestedSocialProfile | SearchResultItem): string {
  return profileName(profile)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("tr-TR") || "K";
}

function ProfileAvatar({ profile }: { profile: SuggestedSocialProfile | SearchResultItem }) {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_14%,var(--app-surface))] text-xs font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_22%,transparent)]">
      {profile.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        profileInitials(profile)
      )}
    </div>
  );
}

export function DiscoverClient({
  initialSuggestions,
  suggestionsError,
  initialPosts,
  initialPostsCursor,
  postsError,
  subjects = [],
  topics = [],
}: DiscoverClientProps) {
  const router = useRouter();

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResultItem[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, startSearching] = useTransition();

  // Suggestions state
  const [suggestions, setSuggestions] = useState<SuggestedSocialProfile[]>(initialSuggestions);
  const [pendingFollowUserId, setPendingFollowUserId] = useState<string | null>(null);
  const [followMessage, setFollowMessage] = useState<string | null>(null);

  // Discovery posts and filters state
  const [posts, setPosts] = useState<SocialPost[]>(initialPosts);
  const [postsCursor, setPostsCursor] = useState<string | null>(initialPostsCursor);
  const [activePostType, setActivePostType] = useState<DiscoverStudyPostsInput["postType"]>(undefined);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | undefined>(undefined);
  const [selectedTopicId, setSelectedTopicId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(postsError);
  const [isLoadingMore, startLoadingMore] = useTransition();
  const [isFiltering, startFiltering] = useTransition();

  // Filtered topics belonging to selected subject
  const availableTopics = useMemo(() => {
    if (!selectedSubjectId) return [];
    return topics.filter((topic) => topic.subjectId === selectedSubjectId);
  }, [topics, selectedSubjectId]);

  const hasActiveFilters = Boolean(activePostType || selectedSubjectId || selectedTopicId);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchError("Arama için en az 2 karakter girin.");
      return;
    }

    setSearchError(null);
    startSearching(async () => {
      const result = await searchSocialProfiles(trimmed, { limit: 10 });
      if (!result.ok) {
        setSearchError(result.error);
        setSearchResults(null);
      } else {
        setSearchResults(result.data.items);
      }
    });
  }

  function clearSearch() {
    setSearchQuery("");
    setSearchResults(null);
    setSearchError(null);
  }

  async function handleFollow(profile: SuggestedSocialProfile) {
    setPendingFollowUserId(profile.userId);
    setFollowMessage(null);
    const result = await followOrRequest(profile.userId);
    setPendingFollowUserId(null);

    if (!result.ok) {
      setFollowMessage(result.error);
      return;
    }

    setSuggestions((current) => current.filter((s) => s.userId !== profile.userId));
    router.refresh();
  }

  function applyFilters(
    newPostType: DiscoverStudyPostsInput["postType"],
    newSubjectId: string | undefined,
    newTopicId: string | undefined,
  ) {
    setActivePostType(newPostType);
    setSelectedSubjectId(newSubjectId);
    setSelectedTopicId(newTopicId);
    setError(null);

    startFiltering(async () => {
      const result = await discoverStudyPosts({
        postType: newPostType,
        subjectId: newSubjectId,
        topicId: newTopicId,
        limit: 12,
      });

      if (!result.ok) {
        setError(result.error);
      } else {
        setPosts(result.data.items);
        setPostsCursor(result.data.nextCursor);
      }
    });
  }

  function handlePostTypeChange(type: DiscoverStudyPostsInput["postType"]) {
    applyFilters(type, selectedSubjectId, selectedTopicId);
  }

  function handleSubjectChange(subjectIdStr: string) {
    const newSubjectId = subjectIdStr || undefined;
    let newTopicId = selectedTopicId;

    // Reset topic if incompatible with newly selected subject
    if (newTopicId) {
      const topicBelongs = topics.some((t) => t.id === newTopicId && t.subjectId === newSubjectId);
      if (!topicBelongs) {
        newTopicId = undefined;
      }
    }

    applyFilters(activePostType, newSubjectId, newTopicId);
  }

  function handleTopicChange(topicIdStr: string) {
    const newTopicId = topicIdStr || undefined;
    applyFilters(activePostType, selectedSubjectId, newTopicId);
  }

  function handleClearFilters() {
    applyFilters(undefined, undefined, undefined);
  }

  function handleLoadMore() {
    if (!postsCursor) return;

    startLoadingMore(async () => {
      const result = await discoverStudyPosts({
        postType: activePostType,
        subjectId: selectedSubjectId,
        topicId: selectedTopicId,
        cursor: postsCursor,
        limit: 12,
      });

      if (!result.ok) {
        setError(result.error);
      } else {
        setPosts((current) => [...current, ...result.data.items]);
        setPostsCursor(result.data.nextCursor);
      }
    });
  }

  return (
    <div className="app-page">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Page Header */}
        <header className="border-b border-[var(--app-line)] pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="app-eyebrow inline-flex items-center gap-1.5">
                <Compass className="size-3.5" aria-hidden="true" />
                Sosyal keşif
              </p>
              <h1 className="app-page-heading mt-2">Keşfet</h1>
              <p className="mt-2.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                Yeni çalışma arkadaşları ve KPSS çalışma paylaşımları bul.
              </p>
            </div>
            <nav className="flex w-fit flex-wrap gap-1 rounded-lg border border-[var(--app-soft-line)] bg-card p-1 text-sm" aria-label="Sosyal görünüm">
              <Link
                href="/sosyal"
                className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                Akış
              </Link>
              <span aria-current="page" className="inline-flex min-h-9 items-center rounded-md bg-[var(--app-surface-selected)] px-3 py-1.5 font-semibold text-foreground">
                Keşfet
              </span>
              <Link
                href="/sosyal/bildirimler"
                className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                Bildirimler
              </Link>
            </nav>
          </div>
        </header>

        {/* Section A: Kullanıcı Ara */}
        <section aria-label="Kullanıcı arama" className="space-y-4">
          <form onSubmit={handleSearch} className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <label htmlFor="discover-search" className="sr-only">
                Kullanıcı adı veya isim ile ara
              </label>
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                id="discover-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kullanıcı adı veya isim ile ara..."
                className="h-11 w-full rounded-xl border border-input bg-card pr-11 pl-10 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 md:text-sm"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Aramayı temizle"
                  className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <Button type="submit" disabled={isSearching || searchQuery.trim().length < 2} data-primary-action className="h-11 px-5">
              {isSearching ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
              Ara
            </Button>
          </form>

          {searchError ? (
            <p className="text-sm leading-6 text-danger" role="alert">{searchError}</p>
          ) : null}

          {searchResults !== null ? (
            <div className="rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)]">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="search-heading" className="font-heading text-sm font-semibold text-foreground">Arama Sonuçları</h2>
                <span className="text-xs text-muted-foreground tabular-nums">{searchResults.length} sonuç</span>
              </div>

              {searchResults.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Aramana uygun kullanıcı bulunamadı.</p>
              ) : (
                <ul className="divide-y divide-[var(--app-soft-line)]">
                  {searchResults.map((user) => (
                    <li key={user.userId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <Link
                        href={`/sosyal/profil/${user.username}`}
                        className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        <ProfileAvatar profile={user} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground group-hover:underline">{profileName(user)}</div>
                          <div className="truncate text-xs text-muted-foreground">@{user.username}</div>
                        </div>
                      </Link>
                      <Link
                        href={`/sosyal/profil/${user.username}`}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        Profili Gör
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>

        {/* Section B: Önerilen Çalışma Arkadaşları */}
        {suggestions.length > 0 ? (
          <section aria-labelledby="suggestions-heading" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="suggestions-heading" className="flex items-center gap-2 font-heading text-base font-semibold text-foreground">
                  <UsersRound className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
                  Önerilen Çalışma Arkadaşları
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  KPSS çalışma grafiği ve ortak bağlantılarına göre öneriler.
                </p>
              </div>
            </div>

            {suggestionsError ? (
              <p className="text-sm leading-6 text-danger" role="alert">{suggestionsError}</p>
            ) : null}

            {followMessage ? (
              <p className="text-sm leading-6 text-danger" role="alert">{followMessage}</p>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {suggestions.map((profile) => (
                <div
                  key={profile.userId}
                  className="flex flex-col justify-between rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)] transition-colors hover:ring-[var(--app-line)]"
                >
                  <Link
                    href={`/sosyal/profil/${profile.username}`}
                    className="group flex items-start gap-3 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <ProfileAvatar profile={profile} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground group-hover:underline">{profileName(profile)}</div>
                      <div className="truncate text-xs text-muted-foreground">@{profile.username}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {profile.mutualConnectionsCount > 0
                          ? `${profile.mutualConnectionsCount} ortak bağlantı`
                          : profile.followsYou
                            ? "Seni takip ediyor"
                            : "Yeni aday"}
                      </div>
                    </div>
                  </Link>

                  <div className="mt-4 flex items-center justify-end border-t border-[var(--app-soft-line)] pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleFollow(profile)}
                      disabled={pendingFollowUserId === profile.userId}
                      className="min-h-9 text-xs font-semibold"
                    >
                      {pendingFollowUserId === profile.userId ? (
                        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      ) : (
                        <UserPlus className="size-3.5" aria-hidden="true" />
                      )}
                      Takip Et
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Section C: Çalışma Paylaşımlarını Keşfet */}
        <section aria-labelledby="discover-posts-heading" className="space-y-4">
          <div className="space-y-4 border-t border-[var(--app-line)] pt-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 id="discover-posts-heading" className="flex items-center gap-2 font-heading text-base font-semibold text-foreground">
                  <Sparkles className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
                  Çalışma Paylaşımlarını Keşfet
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Tüm adayların paylaştığı güncel çalışma kayıtları ve deneme sonuçları.
                </p>
              </div>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleClearFilters}
                  disabled={isFiltering}
                  className="min-h-9 gap-1.5 self-start text-xs text-muted-foreground hover:text-foreground sm:self-auto"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Filtreleri Temizle
                </Button>
              ) : null}
            </div>

            {/* Filter Bar: Post Type + Subject + Topic */}
            <div className="flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-[var(--app-soft-line)] sm:p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                {/* Post Type Pills */}
                <fieldset className="flex flex-wrap gap-1.5" aria-label="Gönderi türü filtresi">
                  {POST_TYPES.map((type) => (
                    <button
                      key={type.label}
                      type="button"
                      onClick={() => handlePostTypeChange(type.value)}
                      disabled={isFiltering}
                      aria-pressed={activePostType === type.value}
                      className={cn(
                        "inline-flex min-h-9 cursor-pointer items-center rounded-lg border px-3 text-xs font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40",
                        activePostType === type.value
                          ? "border-[var(--section-accent)] bg-[color-mix(in_srgb,var(--section-accent)_12%,var(--app-surface))] text-foreground"
                          : "border-[var(--app-soft-line)] bg-card text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
                      )}
                    >
                      {type.label}
                    </button>
                  ))}
                </fieldset>

                {/* Relational Subject & Topic Dropdowns */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Subject (Ders) Select */}
                  <div className="flex min-w-36 flex-1 items-center gap-1.5 sm:flex-initial">
                    <label htmlFor="subject-filter" className="sr-only">Ders</label>
                    <div className="relative w-full">
                      <GraduationCap className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <select
                        id="subject-filter"
                        value={selectedSubjectId ?? ""}
                        onChange={(e) => handleSubjectChange(e.target.value)}
                        disabled={isFiltering || subjects.length === 0}
                        className="min-h-10 w-full rounded-lg border border-input bg-background pr-3 pl-8 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 md:min-h-9 md:text-xs dark:bg-[var(--app-surface-subtle)]"
                      >
                        <option value="">Tüm Dersler</option>
                        {subjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Topic (Konu) Select */}
                  <div className="flex min-w-44 flex-1 items-center gap-1.5 sm:flex-initial">
                    <label htmlFor="topic-filter" className="sr-only">Konu</label>
                    <div className="relative w-full">
                      <BookOpen className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                      <select
                        id="topic-filter"
                        value={selectedTopicId ?? ""}
                        onChange={(e) => handleTopicChange(e.target.value)}
                        disabled={isFiltering || !selectedSubjectId || availableTopics.length === 0}
                        className="min-h-10 w-full rounded-lg border border-input bg-background pr-3 pl-8 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 md:min-h-9 md:text-xs dark:bg-[var(--app-surface-subtle)]"
                      >
                        <option value="">
                          {!selectedSubjectId ? "Önce ders seçin" : "Tüm Konular"}
                        </option>
                        {availableTopics.map((topic) => (
                          <option key={topic.id} value={topic.id}>
                            {topic.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {error ? (
            <section className="rounded-xl border-l-2 border-danger bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-4 text-sm leading-6 text-danger" role="alert">
              {error}
            </section>
          ) : null}

          {isFiltering ? (
            <div className="flex justify-center py-12 text-muted-foreground" role="status" aria-label="Paylaşımlar filtreleniyor">
              <Loader2 className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            </div>
          ) : posts.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-dashed border-[var(--app-line)] bg-card p-8 text-center">
              <p className="text-sm text-muted-foreground">Bu filtrelere uygun çalışma paylaşımı bulunamadı.</p>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClearFilters}
                  className="min-h-9 text-xs"
                >
                  Filtreleri Temizle
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <SocialPostCard key={post.id} post={post} onActionError={setError} />
              ))}

              {postsCursor ? (
                <div className="flex justify-center pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleLoadMore}
                    disabled={isLoadingMore}
                    className="min-h-10"
                  >
                    {isLoadingMore ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                    Daha fazla yükle
                  </Button>
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-muted-foreground">Keşif akışının sonuna geldin.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
