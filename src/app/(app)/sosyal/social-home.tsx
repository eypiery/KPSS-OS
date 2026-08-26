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
      className="border border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_88%,transparent)] p-4 shadow-sm sm:p-5"
    >
      <label htmlFor="social-caption" className="sr-only">Bugün ne çalıştın?</label>
      <textarea
        id="social-caption"
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        placeholder="Bugün ne çalıştın?"
        rows={3}
        className="min-h-24 w-full resize-y rounded-lg border border-transparent bg-transparent text-base leading-7 outline-none placeholder:text-muted-foreground focus-visible:border-[var(--app-line)] focus-visible:bg-[var(--app-surface-subtle)] focus-visible:px-3 focus-visible:py-2"
      />

      <div className="mt-4 flex flex-col gap-3 border-t border-[var(--app-soft-line)] pt-3 sm:flex-row sm:items-center sm:justify-between">
        <fieldset className="flex flex-wrap gap-2" aria-label="Görünürlük">
          {(["public", "followers", "private"] as const).map((item) => (
            <label
              key={item}
              className={cn(
                "inline-flex min-h-9 cursor-pointer items-center rounded-lg border px-3 text-sm outline-none transition-colors",
                visibility === item
                  ? "border-[color-mix(in_srgb,var(--section-accent)_42%,transparent)] bg-[color-mix(in_srgb,var(--section-accent)_14%,transparent)] text-foreground"
                  : "border-[var(--app-soft-line)] text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name="visibility"
                value={item}
                checked={visibility === item}
                onChange={() => setVisibility(item)}
                className="sr-only"
              />
              {visibilityLabels[item]}
            </label>
          ))}
        </fieldset>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className={cn("text-xs tabular-nums", isOverLimit ? "text-danger" : "text-muted-foreground")}>
            {remaining}
          </span>
          <Button type="submit" disabled={isPending || caption.trim().length === 0 || isOverLimit} className="h-10">
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            Paylaş
          </Button>
        </div>
      </div>

      {status.message ? (
        <p className={cn("mt-3 text-sm", status.type === "error" ? "text-danger" : "text-success")} role={status.type === "error" ? "alert" : "status"}>
          {status.message}
        </p>
      ) : null}
    </form>
  );
}

function EmptyFeed() {
  return (
    <section className="border-l-2 border-[var(--section-accent)] bg-[color-mix(in_srgb,var(--app-surface)_76%,transparent)] p-5">
      <h2 className="text-xl font-semibold">Henüz akışında gönderi yok.</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
        Yeni çalışma arkadaşları keşfet veya ilk paylaşımını yap.
      </p>
      <Link href="/sosyal/kesfet" className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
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
      <section id="onerilenler" className="border border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_78%,transparent)] p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Önerilen çalışma arkadaşları</h2>
            <p className="mt-1 text-xs text-muted-foreground">Çalışma grafiğine göre.</p>
          </div>
          <UsersRound className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
        </div>

        {error ? (
          <p className="text-sm leading-6 text-danger" role="alert">{error}</p>
        ) : suggestions.length === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">Şu anda öneri yok.</p>
        ) : (
          <ul className="space-y-3">
            {suggestions.map((profile) => (
              <li key={profile.userId} className="flex items-center gap-3">
                <Link href={`/sosyal/profil/${profile.username}`} className="flex items-center gap-3 min-w-0 flex-1 outline-none group focus-visible:ring-2 focus-visible:ring-ring/50 rounded-lg">
                  <SuggestedAvatar profile={profile} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium group-hover:underline">{profileName(profile)}</div>
                    <div className="truncate text-xs text-muted-foreground">@{profile.username}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {profile.mutualConnectionsCount > 0 ? `${profile.mutualConnectionsCount} ortak bağlantı` : profile.followsYou ? "Seni takip ediyor" : "Yeni aday"}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => follow(profile)}
                  disabled={pendingUserId === profile.userId}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--app-soft-line)] px-2.5 text-xs font-semibold outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60"
                  aria-label={`${profileName(profile)} kullanıcısını takip et`}
                >
                  {pendingUserId === profile.userId ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <UserPlus className="size-3.5" aria-hidden="true" />}
                  Takip
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_70%,transparent)] p-3">
        <Link href="/sosyal/kesfet" className="flex min-h-10 items-center justify-between rounded-lg px-2 text-sm outline-none hover:bg-[var(--app-hover)] focus-visible:ring-2 focus-visible:ring-ring/50">
          <span className="inline-flex items-center gap-2"><Compass className="size-4 text-muted-foreground" aria-hidden="true" />Keşfet</span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
        <Link href="/sosyal/bildirimler" className="flex min-h-10 items-center justify-between rounded-lg px-2 text-sm outline-none hover:bg-[var(--app-hover)] focus-visible:ring-2 focus-visible:ring-ring/50">
          <span className="inline-flex items-center gap-2"><Bell className="size-4 text-muted-foreground" aria-hidden="true" />Bildirimler</span>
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
                <h1 className="app-page-heading">Sosyal</h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Çalışmanı paylaş, diğer adaylarla ilerle.
                </p>
              </div>
              <nav className="flex w-fit rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-1 text-sm" aria-label="Sosyal görünüm">
                <span className="rounded-md bg-[var(--app-surface-selected)] px-3 py-1.5 font-semibold">Akış</span>
                <Link href="/sosyal/kesfet" className="rounded-md px-3 py-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">Keşfet</Link>
                <Link href="/sosyal/bildirimler" className="rounded-md px-3 py-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">Bildirimler</Link>
              </nav>
            </div>
          </header>

          <div className="space-y-4">
            <Composer onCreated={refreshAfterCreate} />

            {error ? (
              <section className="border-l-2 border-danger bg-danger/10 p-4 text-sm leading-6 text-danger" role="alert">
                {error}
              </section>
            ) : null}

            {!error && posts.length === 0 ? <EmptyFeed /> : null}

            {posts.map((post) => (
              <SocialPostCard key={post.id} post={post} onActionError={setError} />
            ))}

            {nextCursor ? (
              <div className="flex justify-center pt-2">
                <Button type="button" variant="outline" onClick={loadMore} disabled={isLoadingMore} className="h-10">
                  {isLoadingMore ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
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
