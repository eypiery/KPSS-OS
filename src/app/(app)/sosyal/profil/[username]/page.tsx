import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, UserX } from "lucide-react";
import { getMySocialProfile, getSocialProfileByUsername } from "@/actions/social/profile";
import { getSocialProfilePosts } from "@/actions/social/profile-posts";
import { ProfileClient } from "./profile-client";
import ProfileLoading from "./loading";

export const dynamic = "force-dynamic";

type ProfilePageProps = {
  params: Promise<{ username: string }>;
};

async function ProfileData({ username }: { username: string }) {
  const [profileResult, postsResult, myProfileResult] = await Promise.all([
    getSocialProfileByUsername(username),
    getSocialProfilePosts(username, { limit: 15 }),
    getMySocialProfile(),
  ]);

  if (!profileResult.ok) {
    return (
      <div className="app-page">
        <div className="mx-auto max-w-2xl space-y-6">
          <Link
            href="/sosyal"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:min-h-9"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Sosyal akışa dön
          </Link>

          <section className="rounded-xl bg-card p-8 text-center ring-1 ring-[var(--app-soft-line)]">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,var(--app-surface))] text-danger">
              <UserX className="size-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-heading text-xl font-semibold text-foreground">Kullanıcı bulunamadı</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
              @{username} adlı kullanıcı mevcut değil veya profili görüntülenemiyor.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/sosyal/kesfet"
                data-primary-action
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                Yeni Adaylar Keşfet
              </Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const viewerUserId = myProfileResult.ok ? myProfileResult.data.userId : null;

  return (
    <ProfileClient
      profile={profileResult.data}
      initialPosts={postsResult.ok ? postsResult.data.items : []}
      initialCursor={postsResult.ok ? postsResult.data.nextCursor : null}
      viewerUserId={viewerUserId}
    />
  );
}

export default async function SocialProfilePage({ params }: ProfilePageProps) {
  const { username } = await params;
  const decodedUsername = decodeURIComponent(username);

  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileData username={decodedUsername} />
    </Suspense>
  );
}
