import { Suspense } from "react";
import { getSuggestedSocialProfiles } from "@/actions/social/discovery";
import { getHomeFeed } from "@/actions/social/feed";
import { SocialHome } from "./social-home";

export const dynamic = "force-dynamic";

async function SocialHomeData() {
  const [feedResult, suggestionsResult] = await Promise.all([
    getHomeFeed({ limit: 12 }),
    getSuggestedSocialProfiles({ limit: 5 }),
  ]);

  return (
    <SocialHome
      initialFeed={feedResult.ok ? feedResult.data : null}
      feedError={feedResult.ok ? null : feedResult.error}
      initialSuggestions={suggestionsResult.ok ? suggestionsResult.data.items : []}
      suggestionsError={suggestionsResult.ok ? null : suggestionsResult.error}
    />
  );
}

function SocialHomeSkeleton() {
  return (
    <div className="app-page" aria-busy="true" aria-label="Sosyal akış yükleniyor">
      <div className="mx-auto grid max-w-7xl gap-6 xl:grid-cols-[minmax(0,740px)_320px]">
        <div className="space-y-4">
          <div className="space-y-3 border-b border-[var(--app-line)] pb-6">
            <div className="skeleton h-3.5 w-24 rounded-md" />
            <div className="skeleton h-9 w-48 rounded-lg" />
            <div className="skeleton h-4 w-72 max-w-full rounded-md" />
          </div>
          <div className="skeleton h-36 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-48 rounded-xl border border-[var(--app-soft-line)]" />
          <div className="skeleton h-48 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
        <div className="hidden xl:block">
          <div className="skeleton h-72 rounded-xl border border-[var(--app-soft-line)]" />
        </div>
      </div>
    </div>
  );
}

export default function SosyalPage() {
  return (
    <Suspense fallback={<SocialHomeSkeleton />}>
      <SocialHomeData />
    </Suspense>
  );
}
