"use client";

import { FormEvent, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, Compass, Loader2, Send, UserPlus, UsersRound } from "lucide-react";
import { getSuggestedSocialProfiles, type SuggestedSocialProfile } from "@/actions/social/discovery";
import { getHomeFeed, type FeedPage } from "@/actions/social/feed";
import { createManualPost, type PostVisibility, type SocialPost } from "@/actions/social/posts";
import { followOrRequest } from "@/actions/social/relationships";
import { MAX_CAPTION_LENGTH } from "@/application/input-limits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SocialPostCard } from "./social-post-card";

type SocialHomeProps = {
  initialFeed: FeedPage | null;
  feedError: string | null;
  initialSuggestions: SuggestedSocialProfile[];
  suggestionsError: string | null;
};

type Status = { type: "idle" | "success" | "error"; message: string | null };

const visibilityLabels: Record<PostVisibility, string> = {
  public: "Herkese açık",
  followers: "Takipçiler",
  private: "Özel",
};

function profileName(profile: SuggestedSocialProfile): string {
  return profile.displayName ?? profile.username;
}

function profileInitials(profile: SuggestedSocialProfile): string {
  return profileName(profile)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("tr-TR") || "K";
}

function SuggestedAvatar({ profile }: { profile: SuggestedSocialProfile }) {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_14%,var(--app-surface))] text-xs font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_22%,transparent)]">
      {profile.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        profileInitials(profile)
      )}
    </div>
  );
}

function Composer({ onCreated }: { onCreated: () => void }) {
  const router = useRouter();
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<PostVisibility>("public");
  const [status, setStatus] = useState<Status>({ type: "idle", message: null });
  const [isPending, startTransition] = useTransition();
  const remaining = MAX_CAPTION_LENGTH - caption.length;
  const isOverLimit = remaining < 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus({ type: "idle", message: null });

    startTransition(async () => {
      const result = await createManualPost({ caption, visibility });
      if (!result.ok) {
        setStatus({ type: "error", message: result.error });
        return;
      }

      setCaption("");
      setVisibility("public");
      setStatus({ type: "success", message: "Paylaşım akışa eklendi." });
      onCreated();
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)] sm:p-5"
    >
      <label htmlFor="social-caption" className="mb-2 block text-xs font-semibold text-muted-foreground">
        Çalışma paylaşımı
      </label>
      <textarea
        id="social-caption"
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        placeholder="Bugün ne çalıştın?"
        rows={3}
        className="min-h-24 w-full resize-y rounded-lg border border-input bg-[var(--app-surface-subtle)] px-3 py-2.5 text-base leading-6 text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 md:text-sm"
      />

      <div className="mt-4 flex flex-col gap-3 border-t border-[var(--app-soft-line)] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div role="radiogroup" aria-label="Görünürlük" className="flex flex-wrap gap-2">
          {(["public", "followers", "private"] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={visibility === item}
              onClick={() => setVisibility(item)}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center rounded-lg border px-3 text-sm font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:min-h-9",
                visibility === item
                  ? "border-[var(--section-accent)] bg-[color-mix(in_srgb,var(--section-accent)_12%,var(--app-surface))] text-foreground"
                  : "border-[var(--app-soft-line)] bg-card text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
              )}
            >
              {visibilityLabels[item]}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className={cn("text-xs font-medium tabular-nums", isOverLimit ? "text-danger" : "text-muted-foreground")}>
            {remaining}
          </span>
          <Button type="submit" disabled={isPending || caption.trim().length === 0 || isOverLimit} data-primary-action className="min-h-10 px-4">
            {isPending ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            Paylaş
          </Button>
        </div>
      </div>

      {status.message ? (
        <p className={cn("mt-3 text-sm font-medium", status.type === "error" ? "text-danger" : "text-success")} role={status.type === "error" ? "alert" : "status"}>
          {status.message}
        </p>
      ) : null}
    </form>
  );
}

function EmptyFeed() {
  return (
    <section className="rounded-xl border-l-2 border-[var(--section-accent)] bg-card p-6 ring-1 ring-[var(--app-soft-line)]">
      <h2 className="font-heading text-lg font-semibold text-foreground">Henüz akışında gönderi yok</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
        Yeni çalışma arkadaşları keşfet veya yukarıdan ilk çalışma paylaşımını yap.
      </p>
      <Link
        href="/sosyal/kesfet"
        className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        Keşfet <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

function RightRail({
  suggestions,
  error,
  onActionError,
}: {
  suggestions: SuggestedSocialProfile[];
  error: string | null;
  onActionError: (message: string) => void;
}) {
  const router = useRouter();
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  async function follow(profile: SuggestedSocialProfile) {
    setPendingUserId(profile.userId);
    const result = await followOrRequest(profile.userId);
    setPendingUserId(null);

    if (!result.ok) {
      onActionError(result.error);
      return;
    }

    router.refresh();
  }

  return (
    <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start" aria-label="Sosyal yardımcı alan">
      <section id="onerilenler" className="rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-sm font-semibold text-foreground">Önerilen çalışma arkadaşları</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Çalışma grafiğine göre adaylar</p>
          </div>
          <UsersRound className="size-4 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
        </div>

        {error ? (
          <p className="text-sm leading-6 text-danger" role="alert">{error}</p>
        ) : suggestions.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">Şu anda öneri yok.</p>
        ) : (
          <ul className="space-y-3">
            {suggestions.map((profile) => (
              <li key={profile.userId} className="flex items-center gap-3">
                <Link
                  href={`/sosyal/profil/${profile.username}`}
                  className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <SuggestedAvatar profile={profile} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground group-hover:underline">{profileName(profile)}</div>
                    <div className="truncate text-xs text-muted-foreground">@{profile.username}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {profile.mutualConnectionsCount > 0 ? `${profile.mutualConnectionsCount} ortak bağlantı` : profile.followsYou ? "Seni takip ediyor" : "Yeni aday"}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => follow(profile)}
                  disabled={pendingUserId === profile.userId}
                  className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-60"
                  aria-label={`${profileName(profile)} kullanıcısını takip et`}
                >
                  {pendingUserId === profile.userId ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UserPlus className="size-3.5" aria-hidden="true" />}
                  Takip
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl bg-card p-2 ring-1 ring-[var(--app-soft-line)]">
        <Link
          href="/sosyal/kesfet"
          className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <span className="inline-flex items-center gap-2.5"><Compass className="size-4 text-muted-foreground" aria-hidden="true" />Keşfet</span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
        <Link
          href="/sosyal/bildirimler"
          className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <span className="inline-flex items-center gap-2.5"><Bell className="size-4 text-muted-foreground" aria-hidden="true" />Bildirimler</span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
      </section>
    </aside>
  );
}

export function SocialHome({ initialFeed, feedError, initialSuggestions, suggestionsError }: SocialHomeProps) {
  const [posts, setPosts] = useState<SocialPost[]>(initialFeed?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(initialFeed?.nextCursor ?? null);
  const [error, setError] = useState<string | null>(feedError);
  const [suggestions, setSuggestions] = useState<SuggestedSocialProfile[]>(initialSuggestions);
  const [railError, setRailError] = useState<string | null>(suggestionsError);
  const [isLoadingMore, startLoadingMore] = useTransition();

  useEffect(() => {
    setPosts(initialFeed?.items ?? []);
    setNextCursor(initialFeed?.nextCursor ?? null);
    setError(feedError);
  }, [initialFeed, feedError]);

  useEffect(() => {
    setSuggestions(initialSuggestions);
    setRailError(suggestionsError);
  }, [initialSuggestions, suggestionsError]);

  function loadMore() {
    if (!nextCursor) return;

    startLoadingMore(async () => {
      const result = await getHomeFeed({ cursor: nextCursor, limit: 12 });
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setPosts((current) => [...current, ...result.data.items]);
      setNextCursor(result.data.nextCursor);
    });
  }

  function refreshAfterCreate() {
    setError(null);
    startLoadingMore(async () => {
      const [feedResult, suggestionsResult] = await Promise.all([
        getHomeFeed({ limit: 12 }),
        getSuggestedSocialProfiles({ limit: 5 }),
      ]);

      if (feedResult.ok) {
        setPosts(feedResult.data.items);
        setNextCursor(feedResult.data.nextCursor);
      } else {
        setError(feedResult.error);
      }

      if (suggestionsResult.ok) {
        setSuggestions(suggestionsResult.data.items);
        setRailError(null);
      } else {
        setRailError(suggestionsResult.error);
      }
    });
  }

  return (
    <div className="app-page">
      <div className="mx-auto grid max-w-7xl gap-6 xl:grid-cols-[minmax(0,740px)_320px]">
        <div className="min-w-0">
          <header className="mb-6 border-b border-[var(--app-line)] pb-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="app-eyebrow">Topluluk akışı</p>
                <h1 className="app-page-heading mt-2">Sosyal</h1>
                <p className="mt-2.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Çalışmanı paylaş, diğer adaylarla düzenli ilerle.
                </p>
              </div>
              <nav className="flex w-fit flex-wrap gap-1 rounded-lg border border-[var(--app-soft-line)] bg-card p-1 text-sm" aria-label="Sosyal görünüm">
                <span aria-current="page" className="inline-flex min-h-9 items-center rounded-md bg-[var(--app-surface-selected)] px-3 py-1.5 font-semibold text-foreground">
                  Akış
                </span>
                <Link
                  href="/sosyal/kesfet"
                  className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  Keşfet
                </Link>
                <Link
                  href="/sosyal/bildirimler"
                  className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  Bildirimler
                </Link>
              </nav>
            </div>
          </header>

          <div className="space-y-4">
            <Composer onCreated={refreshAfterCreate} />

            {error ? (
              <section className="rounded-xl border-l-2 border-danger bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-4 text-sm leading-6 text-danger" role="alert">
                {error}
              </section>
            ) : null}

            {!error && posts.length === 0 ? <EmptyFeed /> : null}

            {posts.map((post) => (
              <SocialPostCard key={post.id} post={post} onActionError={setError} />
            ))}

            {nextCursor ? (
              <div className="flex justify-center pt-2">
                <Button type="button" variant="outline" onClick={loadMore} disabled={isLoadingMore} className="min-h-10">
                  {isLoadingMore ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                  Daha fazla
                </Button>
              </div>
            ) : posts.length > 0 ? (
              <p className="py-3 text-center text-xs text-muted-foreground">Akışın sonuna geldin.</p>
            ) : null}
          </div>
        </div>

        <RightRail suggestions={suggestions} error={railError} onActionError={setError} />
      </div>
    </div>
  );
}
