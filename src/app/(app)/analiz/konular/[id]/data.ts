import "server-only";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import type { TopicDetailDto } from "@kpss/contracts";

export type KonuDetay = TopicDetailDto;

/**
 * ANALYTICS-CUTOVER-CLOSE-A: Konu detayı routed strictly through Analytics API.
 * Uses verified JWT for actor identity; zero direct ProgressServiceClient or Core DB imports.
 */
export async function getKonuDetay(topicId: string): Promise<KonuDetay | null> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return null;

    return await analyticsServiceClient.getTopicDetail(token, topicId);
  } catch {
    return null;
  }
}
