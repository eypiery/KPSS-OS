"use client";

import { FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageCircle, Send } from "lucide-react";
import {
  createComment,
  getPostComments,
  type SafeComment,
} from "@/actions/social/comments";
import { MAX_COMMENT_BODY_LENGTH } from "@/application/input-limits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type CommentsSectionProps = {
  postId: string;
  initialComments: SafeComment[];
  initialCursor: string | null;
  initialError: string | null;
};

type Status = { type: "idle" | "success" | "error"; message: string | null };

function formatTime(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Şimdi";

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60_000));
  if (minutes < 1) return "Şimdi";
  if (minutes < 60) return `${minutes} dk önce`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün önce`;

  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short" }).format(date);
}

function CommentAvatar({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toLocaleUpperCase("tr-TR") || "K";

  return (
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--app-surface-subtle)] text-xs font-bold text-muted-foreground ring-1 ring-[var(--app-soft-line)]">
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}

export function CommentsSection({
  postId,
  initialComments,
  initialCursor,
  initialError,
}: CommentsSectionProps) {
  const router = useRouter();
  const [comments, setComments] = useState<SafeComment[]>(initialComments);
  const [nextCursor, setNextCursor] = useState<string | null>(initialCursor);
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<Status>({
    type: initialError ? "error" : "idle",
    message: initialError,
  });
  const [isSubmitting, startSubmitting] = useTransition();
  const [isLoadingMore, startLoadingMore] = useTransition();

  const remaining = MAX_COMMENT_BODY_LENGTH - body.length;
  const isOverLimit = remaining < 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || isOverLimit) return;

    setStatus({ type: "idle", message: null });

    startSubmitting(async () => {
      const result = await createComment(postId, trimmed);
      if (!result.ok) {
        setStatus({ type: "error", message: result.error });
        return;
      }

      setBody("");
      setStatus({ type: "success", message: "Yorumun eklendi." });

      // Add the new authoritative comment
      setComments((current) => [...current, result.data]);
      router.refresh();
    });
  }

  function handleLoadMore() {
    if (!nextCursor) return;

    startLoadingMore(async () => {
      const result = await getPostComments(postId, { cursor: nextCursor, limit: 20 });
      if (!result.ok) {
        setStatus({ type: "error", message: result.error });
        return;
      }

      setComments((current) => [...current, ...result.data.items]);
      setNextCursor(result.data.nextCursor);
    });
  }

  return (
    <section id="yorumlar" className="mt-6 rounded-xl bg-card p-5 ring-1 ring-[var(--app-soft-line)] sm:p-6">
      <div className="mb-5 flex items-center justify-between border-b border-[var(--app-soft-line)] pb-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
          <h2 className="font-heading text-base font-semibold text-foreground">Yorumlar</h2>
          <span className="rounded-full bg-[var(--app-surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {comments.length}
          </span>
        </div>
      </div>

      {/* Comment Composer */}
      <form onSubmit={handleSubmit} className="mb-6 rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] p-3 sm:p-4">
        <label htmlFor="comment-body" className="mb-2 block text-xs font-semibold text-muted-foreground">
          Yorumunu yaz
        </label>
        <textarea
          id="comment-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Yorumunu yaz... (@kullanıcıadı ile bahsedebilirsin)"
          rows={2}
          className="min-h-20 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base leading-6 text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 md:text-sm"
        />

        <div className="mt-3 flex items-center justify-between border-t border-[var(--app-soft-line)] pt-3">
          <span className={cn("text-xs font-medium tabular-nums", isOverLimit ? "text-danger" : "text-muted-foreground")}>
            {remaining}
          </span>
          <Button
            type="submit"
            disabled={isSubmitting || body.trim().length === 0 || isOverLimit}
            data-primary-action
            className="min-h-10 gap-1.5 text-xs font-semibold sm:min-h-9"
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Send className="size-3.5" aria-hidden="true" />
            )}
            Yorum yap
          </Button>
        </div>

        {status.message ? (
          <p
            className={cn("mt-2 text-xs font-medium", status.type === "error" ? "text-danger" : "text-success")}
            role={status.type === "error" ? "alert" : "status"}
          >
            {status.message}
          </p>
        ) : null}
      </form>

      {/* Comments List */}
      {comments.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Bu gönderide henüz yorum yok.</p>
      ) : (
        <ol className="space-y-4">
          {comments.map((comment) => {
            const name = comment.author.displayName ?? comment.author.username ?? "KPSS adayı";
            return (
              <li
                key={comment.id}
                className="flex gap-3.5 border-t border-[var(--app-soft-line)] pt-4 first:border-t-0 first:pt-0"
              >
                {comment.author.username ? (
                  <Link
                    href={`/sosyal/profil/${comment.author.username}`}
                    aria-label={`${name} profilini aç`}
                    className="shrink-0 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <CommentAvatar name={name} avatarUrl={comment.author.avatarUrl} />
                  </Link>
                ) : (
                  <CommentAvatar name={name} avatarUrl={comment.author.avatarUrl} />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    {comment.author.username ? (
                      <Link
                        href={`/sosyal/profil/${comment.author.username}`}
                        className="inline-flex min-h-6 items-center rounded py-0.5 font-medium text-foreground outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="font-medium text-foreground">{name}</span>
                    )}

                    {comment.author.username ? (
                      <span className="text-xs text-muted-foreground">@{comment.author.username}</span>
                    ) : null}

                    {comment.isPostAuthor ? (
                      <span className="rounded-md bg-[color-mix(in_srgb,var(--section-accent)_12%,var(--app-surface))] px-2 py-0.5 text-xs font-semibold text-foreground">
                        gönderi sahibi
                      </span>
                    ) : null}

                    <span className="text-xs text-muted-foreground" aria-hidden="true">·</span>
                    <time
                      dateTime={new Date(comment.createdAt).toISOString()}
                      className="text-xs text-muted-foreground"
                    >
                      {formatTime(comment.createdAt)}
                    </time>
                  </div>

                  <p className="mt-1.5 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-6 text-foreground">
                    {comment.body}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {nextCursor ? (
        <div className="mt-6 flex justify-center border-t border-[var(--app-soft-line)] pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="min-h-10 text-xs font-semibold sm:min-h-9"
          >
            {isLoadingMore ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            Daha fazla yorum yükle
          </Button>
        </div>
      ) : null}
    </section>
  );
}
