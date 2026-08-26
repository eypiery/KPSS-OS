import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { getPostComments } from "@/actions/social/comments";
import { getSocialPost } from "@/actions/social/posts";
import { SocialPostCard } from "../../social-post-card";

export const dynamic = "force-dynamic";

type PostDetailPageProps = {
  params: Promise<{ id: string }>;
};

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
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--app-surface-subtle)] text-xs font-bold text-muted-foreground">
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}

export default async function SocialPostDetailPage({ params }: PostDetailPageProps) {
  const { id } = await params;
  const [postResult, commentsResult] = await Promise.all([
    getSocialPost(id),
    getPostComments(id, { limit: 20 }),
  ]);

  if (!postResult.ok) {
    return (
      <div className="app-page">
        <section className="mx-auto max-w-3xl border-l-2 border-danger bg-danger/10 p-6">
          <Link href="/sosyal" className="mb-5 inline-flex min-h-9 items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Akışa dön
          </Link>
          <h1 className="text-2xl font-semibold">Gönderi açılamadı.</h1>
          <p className="mt-3 text-sm leading-6 text-danger">{postResult.error}</p>
        </section>
      </div>
    );
  }

  const comments = commentsResult.ok ? commentsResult.data.items : [];

  return (
    <div className="app-page">
      <div className="mx-auto max-w-3xl">
        <Link href="/sosyal" className="mb-5 inline-flex min-h-9 items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Akışa dön
        </Link>

        <SocialPostCard post={postResult.data} detail />

        <section id="yorumlar" className="mt-5 border border-[var(--app-soft-line)] bg-[color-mix(in_srgb,var(--app-surface)_82%,transparent)] p-5">
          <div className="mb-4 flex items-center gap-2">
            <MessageCircle className="size-4 text-[var(--section-accent)]" aria-hidden="true" />
            <h2 className="text-lg font-semibold">Yorumlar</h2>
          </div>

          {!commentsResult.ok ? (
            <p className="text-sm leading-6 text-danger" role="alert">{commentsResult.error}</p>
          ) : comments.length === 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">Bu gönderide henüz yorum yok.</p>
          ) : (
            <ol className="space-y-4">
              {comments.map((comment) => {
                const name = comment.author.displayName ?? comment.author.username ?? "KPSS adayı";
                return (
                  <li key={comment.id} className="flex gap-3 border-t border-[var(--app-soft-line)] pt-4 first:border-t-0 first:pt-0">
                    {comment.author.username ? (
                      <Link href={`/sosyal/profil/${comment.author.username}`} className="shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-lg">
                        <CommentAvatar name={name} avatarUrl={comment.author.avatarUrl} />
                      </Link>
                    ) : (
                      <CommentAvatar name={name} avatarUrl={comment.author.avatarUrl} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        {comment.author.username ? (
                          <Link href={`/sosyal/profil/${comment.author.username}`} className="font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 rounded">
                            {name}
                          </Link>
                        ) : (
                          <span className="font-medium">{name}</span>
                        )}
                        {comment.author.username ? <span className="text-muted-foreground">@{comment.author.username}</span> : null}
                        {comment.isPostAuthor ? <span className="rounded-md bg-[var(--app-surface-subtle)] px-1.5 py-0.5 text-[11px] text-muted-foreground">gönderi sahibi</span> : null}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{comment.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
