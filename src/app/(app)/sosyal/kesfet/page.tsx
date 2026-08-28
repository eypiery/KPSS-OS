import { Suspense } from "react";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "@kpss/curriculum";
import { discoverStudyPosts, getSuggestedSocialProfiles } from "@/actions/social/discovery";
import { DiscoverClient, type SubjectOption, type TopicOption } from "./discover-client";
import DiscoverLoading from "./loading";

export const dynamic = "force-dynamic";

async function DiscoverData() {
  const [suggestionsResult, postsResult] = await Promise.all([
    getSuggestedSocialProfiles({ limit: 6 }),
    discoverStudyPosts({ limit: 12 }),
  ]);

  const subjects: SubjectOption[] = CANONICAL_SUBJECTS.map((s) => ({
    id: s.key,
    name: s.name,
  }));

  const topics: TopicOption[] = CANONICAL_TOPICS.map((t) => ({
    id: t.key,
    subjectId: t.subjectKey,
    name: t.name,
  }));

  return (
    <DiscoverClient
      initialSuggestions={suggestionsResult.ok ? suggestionsResult.data.items : []}
      suggestionsError={suggestionsResult.ok ? null : suggestionsResult.error}
      initialPosts={postsResult.ok ? postsResult.data.items : []}
      initialPostsCursor={postsResult.ok ? postsResult.data.nextCursor : null}
      postsError={postsResult.ok ? null : postsResult.error}
      subjects={subjects}
      topics={topics}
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
