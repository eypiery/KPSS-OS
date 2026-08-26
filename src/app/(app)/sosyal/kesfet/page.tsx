import { Suspense } from "react";
import { discoverStudyPosts, getSuggestedSocialProfiles } from "@/actions/social/discovery";
import { DiscoverClient } from "./discover-client";
import DiscoverLoading from "./loading";

export const dynamic = "force-dynamic";

async function DiscoverData() {
  const [suggestionsResult, postsResult] = await Promise.all([
    getSuggestedSocialProfiles({ limit: 6 }),
    discoverStudyPosts({ limit: 12 }),
  ]);

  return (
    <DiscoverClient
      initialSuggestions={suggestionsResult.ok ? suggestionsResult.data.items : []}
      suggestionsError={suggestionsResult.ok ? null : suggestionsResult.error}
      initialPosts={postsResult.ok ? postsResult.data.items : []}
      initialPostsCursor={postsResult.ok ? postsResult.data.nextCursor : null}
      postsError={postsResult.ok ? null : postsResult.error}
    />
  );
}

export default function KesfetPage() {
  return (
    <Suspense fallback={<DiscoverLoading />}>
      <DiscoverData />
    </Suspense>
  );
}
