import "server-only";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import type { TopicMasteryAnalysisDto } from "@kpss/contracts";

export type KonuListItem = TopicMasteryAnalysisDto;

/**
 * ANALYTICS-CUTOVER-A: Konular mastery list routed through Standalone Analytics API.
 * Uses verified JWT for actor identity; zero direct Core Progress DB access.
 */
export async function getKonularData(): Promise<KonuListItem[]> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return [];

    const topics = await analyticsServiceClient.getTopicMasteryList(token);
    return topics ?? [];
  } catch {
    return [];
  }
}
