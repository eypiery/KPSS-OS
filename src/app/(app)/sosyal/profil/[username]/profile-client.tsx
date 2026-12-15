"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Edit,
  Loader2,
  Lock,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from "lucide-react";
import {
  getSocialProfilePosts,
  type PostType,
} from "@/actions/social/profile-posts";
import type { PublicSocialProfile } from "@/actions/social/profile";
import type { SocialPost } from "@/actions/social/posts";
import {
  blockUser,
  followOrRequest,
  unblockUser,
  unfollowOrCancel,
} from "@/actions/social/relationships";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SocialPostCard } from "../../social-post-card";

type ProfileClientProps = {
  profile: PublicSocialProfile;
  initialPosts: SocialPost[];
  initialCursor: string | null;
  viewerUserId: string | null;
};

const POST_TYPES: { value: PostType | undefined; label: string }[] = [
  { value: undefined, label: "Tümü" },
  { value: "study_session", label: "Çalışma" },
  { value: "topic_completed", label: "Konu" },
  { value: "exam_result", label: "Deneme" },
  { value: "streak", label: "Seri" },
  { value: "manual", label: "Paylaşım" },
];

function formatDate(dateValue: Date | string): string {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(date);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toLocaleUpperCase("tr-TR") || "K";
}

export function ProfileClient({
  profile,
  initialPosts,
  initialCursor,
  viewerUserId,
}: ProfileClientProps) {
  const router = useRouter();

  const isOwner = viewerUserId === profile.userId;
  const isPrivate = profile.accountVisibility === "private";
  const isLocked = isPrivate && !isOwner && profile.followStatus !== "accepted";

  const [followStatus, setFollowStatus] = useState(profile.followStatus);
  const [followersCount, setFollowersCount] = useState(profile.followersCount);
  const [isBlocked, setIsBlocked] = useState(profile.isBlocked);
  const [actionError, setActionError] = useState<string | null>(null);

  // Timeline posts state
  const [posts, setPosts] = useState<SocialPost[]>(initialPosts);
  const [nextCursor, setNextCursor] = useState<string | null>(initialCursor);
  const [activePostType, setActivePostType] = useState<PostType | undefined>(undefined);
  const [isLoadingMore, startLoadingMore] = useTransition();
  const [isFiltering, startFiltering] = useTransition();
  const [isMutatingRelationship, startRelationshipMutation] = useTransition();

  const displayName = profile.displayName ?? profile.username ?? "KPSS Adayı";

  function handleFollowToggle() {
    setActionError(null);
    startRelationshipMutation(async () => {
      if (followStatus === "accepted" || followStatus === "pending") {
        const result = await unfollowOrCancel(profile.userId);
        if (!result.ok) {
          setActionError(result.error);
          return;
        }

        if (followStatus === "accepted") {
          setFollowersCount((c) => Math.max(0, c - 1));
        }
        setFollowStatus("none");
      } else {
        const result = await followOrRequest(profile.userId);
        if (!result.ok) {
          setActionError(result.error);
          return;
        }

        if (result.data.status === "accepted") {
          setFollowersCount((c) => c + 1);
          setFollowStatus("accepted");
        } else {
          setFollowStatus("pending");
        }
      }
      router.refresh();
    });
  }

  function handleBlockToggle() {
    setActionError(null);
    startRelationshipMutation(async () => {
      if (isBlocked) {
        const result = await unblockUser(profile.userId);
        if (!result.ok) {
          setActionError(result.error);
          return;
        }
        setIsBlocked(false);
      } else {
        const result = await blockUser(profile.userId);
        if (!result.ok) {
          setActionError(result.error);
          return;
        }
        setIsBlocked(true);
        setFollowStatus("none");
      }
      router.refresh();
    });
  }

  function handleFilterChange(type: PostType | undefined) {
    if (!profile.username) return;
    setActivePostType(type);
    setActionError(null);

    startFiltering(async () => {
      const result = await getSocialProfilePosts(profile.username!, {
        postType: type,
        limit: 15,
      });

      if (!result.ok) {
        setActionError(result.error);
      } else {
        setPosts(result.data.items);
        setNextCursor(result.data.nextCursor);
      }
    });
  }

  function handleLoadMore() {
    if (!profile.username || !nextCursor) return;

    startLoadingMore(async () => {
      const result = await getSocialProfilePosts(profile.username!, {
        postType: activePostType,
        cursor: nextCursor,
        limit: 15,
      });

      if (!result.ok) {
        setActionError(result.error);
      } else {
        setPosts((current) => [...current, ...result.data.items]);
        setNextCursor(result.data.nextCursor);
      }
    });
  }

  return (
    <div className="app-page">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Navigation back */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/sosyal"
            className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:min-h-9"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Sosyal akışa dön
          </Link>

          <nav className="flex w-fit flex-wrap gap-1 rounded-lg border border-[var(--app-soft-line)] bg-card p-1 text-sm" aria-label="Sosyal görünüm">
            <Link
              href="/sosyal"
              className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              Akış
            </Link>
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

        {/* Profile Card Header */}
        <section
          aria-labelledby="profile-heading"
          className="rounded-xl bg-card p-6 ring-1 ring-[var(--app-soft-line)] sm:p-8"
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            {/* Avatar & Identifiers */}
            <div className="flex items-start gap-4 sm:gap-5">
              <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[color-mix(in_srgb,var(--section-accent)_14%,var(--app-surface))] font-heading text-xl font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_28%,transparent)] sm:size-24 sm:text-2xl">
                {profile.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
                ) : (
                  initials(displayName)
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 id="profile-heading" className="font-heading text-xl font-semibold text-foreground [overflow-wrap:anywhere] sm:text-2xl">
                    {displayName}
                  </h1>
                  {isPrivate ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      <Lock className="size-3" aria-hidden="true" />
                      Gizli
                    </span>
                  ) : null}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span className="[overflow-wrap:anywhere]">@{profile.username}</span>
                  {profile.followsYou ? (
                    <span className="rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs font-medium text-foreground">
                      Seni takip ediyor
                    </span>
                  ) : null}
                </div>

                {profile.bio ? (
                  <p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-6 text-foreground">
                    {profile.bio}
                  </p>
                ) : null}

                <div className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Calendar className="size-3.5" aria-hidden="true" />
                  <span>Katılım: {formatDate(profile.createdAt)}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
              {isOwner ? (
                <Link
                  href="/ayarlar"
                  data-primary-action
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground outline-none transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:min-h-9"
                >
                  <Edit className="size-3.5" aria-hidden="true" />
                  Profili Düzenle
                </Link>
              ) : isBlocked ? (
                <Button
                  variant="outline"
                  onClick={handleBlockToggle}
                  disabled={isMutatingRelationship}
                  data-primary-action
                  className="min-h-10 text-xs font-semibold sm:min-h-9"
                >
                  {isMutatingRelationship ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                  Engeli Kaldır
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={followStatus === "accepted" ? "outline" : "default"}
                    onClick={handleFollowToggle}
                    disabled={isMutatingRelationship}
                    data-primary-action
                    className="min-h-10 gap-1.5 text-xs font-semibold sm:min-h-9"
                  >
                    {isMutatingRelationship ? (
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : followStatus === "accepted" ? (
                      <>
                        <UserCheck className="size-3.5" aria-hidden="true" />
                        Takip Ediliyor
                      </>
                    ) : followStatus === "pending" ? (
                      <>
                        <Clock className="size-3.5" aria-hidden="true" />
                        İstek Gönderildi
                      </>
                    ) : (
                      <>
                        <UserPlus className="size-3.5" aria-hidden="true" />
                        Takip Et
                      </>
                    )}
                  </Button>

                  <button
                    type="button"
                    onClick={handleBlockToggle}
                    disabled={isMutatingRelationship}
                    className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground outline-none transition-colors hover:bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:size-9"
                    title="Kullanıcıyı engelle"
                    aria-label="Kullanıcıyı engelle"
                  >
                    <ShieldAlert className="size-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Stats Bar */}
          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[var(--app-soft-line)] pt-5">
            <div>
              <div className="font-heading text-xl font-bold text-foreground tabular-nums">{followersCount}</div>
              <div className="text-xs text-muted-foreground">Takipçi</div>
            </div>
            <div>
              <div className="font-heading text-xl font-bold text-foreground tabular-nums">{profile.followingCount}</div>
              <div className="text-xs text-muted-foreground">Takip Edilen</div>
            </div>
            <div>
              <div className="font-heading text-xl font-bold text-foreground tabular-nums">{posts.length}</div>
              <div className="text-xs text-muted-foreground">Gönderi</div>
            </div>
          </div>

          {actionError ? (
            <p className="mt-4 text-sm leading-6 text-danger" role="alert">{actionError}</p>
          ) : null}
        </section>

        {/* Section: Timeline */}
        {isBlocked ? (
          <div className="rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-subtle)] p-8 text-center">
            <ShieldAlert className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 font-heading text-base font-semibold text-foreground">Bu kullanıcı engellendi</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paylaşımları ve profil etkinlikleri gizlenmiştir.
            </p>
          </div>
        ) : isLocked ? (
          <div className="rounded-xl border border-dashed border-[var(--app-line)] bg-card p-10 text-center sm:p-12">
            <Lock className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 font-heading text-base font-semibold text-foreground">Bu hesap gizlidir</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              Paylaşımlarını görebilmek için kullanıcıya takip isteği gönderebilirsin.
            </p>
          </div>
        ) : (
          <section aria-labelledby="timeline-heading" className="space-y-4">
            <div className="flex flex-col gap-3 border-b border-[var(--app-line)] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="timeline-heading" className="font-heading text-base font-semibold text-foreground">
                Paylaşımlar
              </h2>

              {/* Filter pills */}
              <fieldset className="flex flex-wrap gap-1.5" aria-label="Gönderi türü filtresi">
                {POST_TYPES.map((type) => (
                  <button
                    key={type.label}
                    type="button"
                    onClick={() => handleFilterChange(type.value)}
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
            </div>

            {isFiltering ? (
              <div className="flex justify-center py-12 text-muted-foreground" role="status" aria-label="Paylaşımlar yükleniyor">
                <Loader2 className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--app-line)] bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">Henüz paylaşım yok.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post) => (
                  <SocialPostCard key={post.id} post={post} onActionError={setActionError} />
                ))}

                {nextCursor ? (
                  <div className="flex justify-center pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleLoadMore}
                      disabled={isLoadingMore}
                      className="min-h-10"
                    >
                      {isLoadingMore ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                      Daha fazla gönderi
                    </Button>
                  </div>
                ) : (
                  <p className="py-4 text-center text-xs text-muted-foreground">Tüm paylaşımlar görüntülendi.</p>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
