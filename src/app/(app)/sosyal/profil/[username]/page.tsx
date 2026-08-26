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
            className="inline-flex min-h-9 items-center gap-2 rounded-lg text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Sosyal akışa dön
          </Link>

          <section className="rounded-2xl border border-danger/30 bg-danger/10 p-8 text-center">
            <UserX className="mx-auto size-10 text-danger" aria-hidden="true" />
            <h1 className="mt-4 text-xl font-bold">Kullanıcı bulunamadı</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              @{username} adlı kullanıcı mevcut değil veya profili görüntülenemiyor.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/sosyal/kesfet"
                className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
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
