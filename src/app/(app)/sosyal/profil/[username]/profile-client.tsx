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
        <div className="flex items-center justify-between">
          <Link
            href="/sosyal"
            className="inline-flex min-h-9 items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Sosyal akışa dön
          </Link>

          <nav className="flex w-fit rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-1 text-sm" aria-label="Sosyal görünüm">
            <Link href="/sosyal" className="rounded-md px-3 py-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">Akış</Link>
            <Link href="/sosyal/kesfet" className="rounded-md px-3 py-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">Keşfet</Link>
            <Link href="/sosyal/bildirimler" className="rounded-md px-3 py-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">Bildirimler</Link>
          </nav>
        </div>

        {/* Profile Card Header */}
        <section
          aria-labelledby="profile-heading"
          className="rounded-2xl border border-[var(--app-line)] bg-[color-mix(in_srgb,var(--app-surface)_88%,transparent)] p-6 shadow-sm sm:p-8"
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            {/* Avatar & Identifiers */}
            <div className="flex items-start gap-5">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[color-mix(in_srgb,var(--section-accent)_16%,var(--app-surface))] text-2xl font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_28%,transparent)] sm:size-24">
                {profile.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
                ) : (
                  initials(displayName)
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 id="profile-heading" className="text-xl font-bold sm:text-2xl">{displayName}</h1>
                  {isPrivate ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--app-surface-subtle)] px-2 py-0.5 text-xs text-muted-foreground">
                      <Lock className="size-3" aria-hidden="true" />
                      Gizli
                    </span>
                  ) : null}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>@{profile.username}</span>
                  {profile.followsYou ? (
                    <span className="rounded-md bg-[var(--app-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                      Seni takip ediyor
                    </span>
                  ) : null}
                </div>

                {profile.bio ? (
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground/90">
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
                <Link href="/ayarlar">
                  <Button variant="outline" className="gap-2 text-xs font-semibold">
                    <Edit className="size-3.5" aria-hidden="true" />
                    Profili Düzenle
                  </Button>
                </Link>
              ) : isBlocked ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBlockToggle}
                  disabled={isMutatingRelationship}
                  className="text-xs font-semibold"
                >
                  {isMutatingRelationship ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                  Engeli Kaldır
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={followStatus === "accepted" ? "outline" : "default"}
                    onClick={handleFollowToggle}
                    disabled={isMutatingRelationship}
                    className="gap-1.5 text-xs font-semibold"
                  >
                    {isMutatingRelationship ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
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
                    className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--app-soft-line)] text-muted-foreground outline-none hover:bg-danger/10 hover:text-danger focus-visible:ring-2 focus-visible:ring-ring/50"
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
          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--app-soft-line)] pt-5 sm:grid-cols-3">
            <div>
              <div className="text-xl font-bold tabular-nums">{followersCount}</div>
              <div className="text-xs text-muted-foreground">Takipçi</div>
            </div>
            <div>
              <div className="text-xl font-bold tabular-nums">{profile.followingCount}</div>
              <div className="text-xs text-muted-foreground">Takip Edilen</div>
            </div>
            <div>
              <div className="text-xl font-bold tabular-nums">{posts.length}</div>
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
            <h2 className="mt-3 text-base font-semibold">Bu kullanıcı engellendi</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paylaşımları ve profil etkinlikleri gizlenmiştir.
            </p>
          </div>
        ) : isLocked ? (
          <div className="rounded-xl border border-dashed border-[var(--app-line)] p-12 text-center">
            <Lock className="mx-auto size-8 text-muted-foreground/60" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold">Bu hesap gizlidir</h2>
            <p className="mt-1 max-w-md mx-auto text-sm text-muted-foreground">
              Paylaşımlarını görebilmek için kullanıcıya takip isteği gönderebilirsin.
            </p>
          </div>
        ) : (
          <section aria-labelledby="timeline-heading" className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--app-line)] pb-4">
              <h2 id="timeline-heading" className="text-base font-semibold">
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
                    className={cn(
                      "inline-flex min-h-8 items-center rounded-lg border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                      activePostType === type.value
                        ? "border-[color-mix(in_srgb,var(--section-accent)_42%,transparent)] bg-[color-mix(in_srgb,var(--section-accent)_14%,transparent)] text-foreground"
                        : "border-[var(--app-soft-line)] text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
                    )}
                  >
                    {type.label}
                  </button>
                ))}
              </fieldset>
            </div>

            {isFiltering ? (
              <div className="flex justify-center py-12 text-muted-foreground">
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--app-line)] p-8 text-center">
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
                      className="h-10"
                    >
                      {isLoadingMore ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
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
