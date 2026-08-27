import "server-only";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import type { SubjectHealthCardDto } from "@kpss/contracts";

export type DersCard = SubjectHealthCardDto;

/**
 * ANALYTICS-CUTOVER-A: Dersler health cards routed through Standalone Analytics API.
 * Uses verified JWT for actor identity; zero direct Core Progress DB access.
 */
export async function getDerslerData(): Promise<DersCard[]> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return [];

    const cards = await analyticsServiceClient.getSubjectHealthCards(token);
    return cards ?? [];
  } catch {
    return [];
  }
}
