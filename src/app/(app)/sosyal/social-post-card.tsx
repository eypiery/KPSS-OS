"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTransition } from "react";
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Heart,
  MessageCircle,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { bookmarkPost, unbookmarkPost } from "@/actions/social/bookmarks";
import { likePost, unlikePost } from "@/actions/social/likes";
import type { SocialPost } from "@/actions/social/posts";
import { cn } from "@/lib/utils";

type PostAction = "like" | "bookmark";

type SocialPostCardProps = {
  post: SocialPost;
  detail?: boolean;
  onActionError?: (message: string) => void;
};

const postTypeLabels: Record<SocialPost["postType"], string> = {
  manual: "Paylaşım",
  study_session: "Çalışma oturumu",
  topic_completed: "Konu tamamlandı",
  exam_result: "Deneme sonucu",
  streak: "Seri",
};

function displayName(post: SocialPost): string {
  return post.author.displayName ?? post.author.username ?? "KPSS adayı";
}

function username(post: SocialPost): string {
  return post.author.username ? `@${post.author.username}` : "@aday";
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("tr-TR") || "K";
}

function formatTime(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Şimdi";

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60_000));
  if (minutes < 1) return "Şimdi";
  if (minutes < 60) return `${minutes} dk`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün`;

  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short" }).format(date);
}

function Avatar({ post }: { post: SocialPost }) {
  const name = displayName(post);

  return (
    <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_16%,var(--app-surface))] text-sm font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_24%,transparent)]">
      {post.author.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.author.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </div>
  );
}

function VerifiedSnapshot({ post }: { post: SocialPost }) {
  if (!post.verified || !post.verifiedSnapshot) return null;

  const snapshot = post.verifiedSnapshot;

  if (post.postType === "study_session" && "questionCount" in snapshot) {
    return (
      <div className="mt-4 rounded-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ClipboardCheck className="size-4 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
          Çalışma oturumu doğrulandı
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Metric label="Soru" value={snapshot.questionCount} />
          <Metric label="Doğru" value={snapshot.correct} />
          <Metric label="Yanlış" value={snapshot.wrong} />
          <Metric label="Boş" value={snapshot.blank} />
        </div>
      </div>
    );
  }

  if (post.postType === "topic_completed" && "topicId" in snapshot) {
    return (
      <div className="mt-4 rounded-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <CheckCircle2 className="size-4 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
          Konu tamamlanma kaydı
        </div>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          KPSS-OS çalışma ilerlemesinden üretilmiş doğrulanmış paylaşım.
        </p>
      </div>
    );
  }

  if (post.postType === "exam_result" && "totalNet" in snapshot) {
    return (
      <div className="mt-4 rounded-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Trophy className="size-4 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
          {snapshot.examName}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Metric label="Net" value={snapshot.totalNet.toFixed(2)} />
          <Metric label="Doğru" value={snapshot.totalCorrect} />
          <Metric label="Yanlış" value={snapshot.totalWrong} />
          <Metric label="Boş" value={snapshot.totalBlank} />
        </div>
      </div>
    );
  }

  if (post.postType === "streak" && "streakDays" in snapshot) {
    return (
      <div className="mt-4 rounded-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Flame className="size-4 shrink-0 text-[var(--section-accent)]" aria-hidden="true" />
          <span className="tabular-nums">{snapshot.streakDays} günlük çalışma serisi</span>
        </div>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Günlük çalışma ritminden doğrulanmış seri kaydı.
        </p>
      </div>
    );
  }

  return null;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="font-heading text-lg font-semibold text-foreground tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function Metadata({ post }: { post: SocialPost }) {
  if (!post.subjectId && !post.topicId) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
      {post.subjectId ? <span className="rounded-md bg-[var(--app-surface-subtle)] px-2.5 py-1">Ders bağlantısı</span> : null}
      {post.topicId ? <span className="rounded-md bg-[var(--app-surface-subtle)] px-2.5 py-1">Konu bağlantısı</span> : null}
    </div>
  );
}

export function SocialPostCard({ post, detail = false, onActionError }: SocialPostCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const cardContent = (
    <>
      <div className="flex items-start gap-3">
        {detail && post.author.username ? (
          <Link
            href={`/sosyal/profil/${post.author.username}`}
            className="group flex min-w-0 flex-1 items-start gap-3 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Avatar post={post} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-foreground group-hover:underline">{displayName(post)}</span>
                <span className="text-sm text-muted-foreground">{username(post)}</span>
                <span className="text-muted-foreground" aria-hidden="true">·</span>
                <time className="text-sm text-muted-foreground" dateTime={new Date(post.createdAt).toISOString()}>
                  {formatTime(post.createdAt)}
                </time>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{postTypeLabels[post.postType]}</span>
                {post.verified ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--section-accent)]">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    KPSS-OS doğruladı
                  </span>
                ) : null}
              </div>
            </div>
          </Link>
        ) : (
          <>
            <Avatar post={post} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-foreground">{displayName(post)}</span>
                <span className="text-sm text-muted-foreground">{username(post)}</span>
                <span className="text-muted-foreground" aria-hidden="true">·</span>
                <time className="text-sm text-muted-foreground" dateTime={new Date(post.createdAt).toISOString()}>
                  {formatTime(post.createdAt)}
                </time>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{postTypeLabels[post.postType]}</span>
                {post.verified ? (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--section-accent)]">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    KPSS-OS doğruladı
                  </span>
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>

      {post.caption ? (
        <p className="mt-4 whitespace-pre-wrap [overflow-wrap:anywhere] text-[0.95rem] leading-7 text-foreground">
          {post.caption}
        </p>
      ) : null}
      <VerifiedSnapshot post={post} />
      <Metadata post={post} />
    </>
  );

  function runPostAction(action: PostAction) {
    startTransition(async () => {
      const result =
        action === "like"
          ? post.viewerHasLiked
            ? await unlikePost(post.id)
            : await likePost(post.id)
          : post.viewerHasBookmarked
            ? await unbookmarkPost(post.id)
            : await bookmarkPost(post.id);

      if (!result.ok) {
        onActionError?.(result.error);
        return;
      }

      router.refresh();
    });
  }

  return (
    <article className="rounded-xl bg-card p-4 ring-1 ring-[var(--app-soft-line)] transition-colors hover:ring-[var(--app-line)] sm:p-5">
      {detail ? cardContent : <Link href={`/sosyal/gonderi/${post.id}`} className="block rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40">{cardContent}</Link>}

      <div className="mt-4 flex items-center justify-between border-t border-[var(--app-soft-line)] pt-3 text-sm text-muted-foreground">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => runPostAction("like")}
            disabled={isPending}
            aria-pressed={post.viewerHasLiked}
            aria-label={post.viewerHasLiked ? "Beğeniyi kaldır" : "Gönderiyi beğen"}
            className={cn(
              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 sm:min-h-9",
              post.viewerHasLiked && "text-danger",
            )}
          >
            <Heart className={cn("size-4", post.viewerHasLiked && "fill-current")} aria-hidden="true" />
            <span className="tabular-nums">{post.likesCount}</span>
          </button>
          <Link
            href={`/sosyal/gonderi/${post.id}#yorumlar`}
            aria-label={`Yorumları aç (${post.commentsCount} yorum)`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:min-h-9"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            <span className="tabular-nums">{post.commentsCount}</span>
          </Link>
        </div>
        <button
          type="button"
          onClick={() => runPostAction("bookmark")}
          disabled={isPending}
          aria-pressed={post.viewerHasBookmarked}
          aria-label={post.viewerHasBookmarked ? "Kaydedilenlerden çıkar" : "Gönderiyi kaydet"}
          className={cn(
            "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3 outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 sm:min-h-9",
            post.viewerHasBookmarked && "text-[var(--section-accent)]",
          )}
        >
          {post.viewerHasBookmarked ? <BookmarkCheck className="size-4" aria-hidden="true" /> : <Bookmark className="size-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{post.viewerHasBookmarked ? "Kaydedildi" : "Kaydet"}</span>
        </button>
      </div>
    </article>
  );
}
