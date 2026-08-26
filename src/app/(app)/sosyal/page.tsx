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
    <div className="app-page">
      <div className="mx-auto grid max-w-7xl gap-6 xl:grid-cols-[minmax(0,740px)_320px]">
        <div className="space-y-4">
          <div className="skeleton h-28 rounded-xl" />
          <div className="skeleton h-40 rounded-xl" />
          <div className="skeleton h-56 rounded-xl" />
        </div>
        <div className="hidden xl:block">
          <div className="skeleton h-72 rounded-xl" />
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
