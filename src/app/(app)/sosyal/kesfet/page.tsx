import { Suspense } from "react";
import { sql } from "drizzle-orm";
import { discoverStudyPosts, getSuggestedSocialProfiles } from "@/actions/social/discovery";
import { withRlsReadDb } from "@/db/rls-client";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { DiscoverClient, type SubjectOption, type TopicOption } from "./discover-client";
import DiscoverLoading from "./loading";

export const dynamic = "force-dynamic";

async function DiscoverData() {
  const user = await getAuthenticatedUser();
  const userId = user?.id;

  const [suggestionsResult, postsResult, subjects, topics] = await Promise.all([
    getSuggestedSocialProfiles({ limit: 6 }),
    discoverStudyPosts({ limit: 12 }),
    userId
      ? withRlsReadDb(userId, (tx) =>
          tx.execute<SubjectOption>(sql`
            select id as "id", name as "name" from subjects order by sort_order
          `),
        )
      : Promise.resolve([]),
    userId
      ? withRlsReadDb(userId, (tx) =>
          tx.execute<TopicOption>(sql`
            select id as "id", subject_id as "subjectId", name as "name" from topics order by sort_order
          `),
        )
      : Promise.resolve([]),
  ]);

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
