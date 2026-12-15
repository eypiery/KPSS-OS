import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getPostComments } from "@/actions/social/comments";
import { getSocialPost } from "@/actions/social/posts";
import { SocialPostCard } from "../../social-post-card";
import { CommentsSection } from "./comments-section";

export const dynamic = "force-dynamic";

type PostDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function SocialPostDetailPage({ params }: PostDetailPageProps) {
  const { id } = await params;
  const [postResult, commentsResult] = await Promise.all([
    getSocialPost(id),
    getPostComments(id, { limit: 20 }),
  ]);

  if (!postResult.ok) {
    return (
      <div className="app-page">
        <section className="mx-auto max-w-3xl border-l-2 border-danger bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-6">
          <Link href="/sosyal" className="mb-5 inline-flex min-h-10 items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:min-h-9">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Akışa dön
          </Link>
          <h1 className="text-2xl font-semibold">Gönderi açılamadı.</h1>
          <p className="mt-3 text-sm leading-6 text-danger">{postResult.error}</p>
        </section>
      </div>
    );
  }

  return (
    <div className="app-page">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/sosyal"
            className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:min-h-9"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Akışa dön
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

        <header className="border-b border-[var(--app-line)] pb-5">
          <p className="app-eyebrow">Topluluk gönderisi</p>
          <h1 className="app-page-heading mt-2">Gönderi detayı</h1>
        </header>

        <SocialPostCard post={postResult.data} detail />

        <CommentsSection
          postId={id}
          initialComments={commentsResult.ok ? commentsResult.data.items : []}
          initialCursor={commentsResult.ok ? commentsResult.data.nextCursor : null}
          initialError={commentsResult.ok ? null : commentsResult.error}
        />
      </div>
    </div>
  );
}
