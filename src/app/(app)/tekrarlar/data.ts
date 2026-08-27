import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type TekrarQueueItem = {
  id: string;
  refType: "konu" | "yanlis";
  label: string;
  currentStep: number;
  nextReviewDate: string;
};

export type TekrarlarData = {
  queue: TekrarQueueItem[];
  totalDue: number;
};

const EMPTY: TekrarlarData = { queue: [], totalDue: 0 };

/**
 * PROGRESS-CUTOVER-A: Spaced repetition review queue read through Standalone Progress API.
 */
export async function getTekrarlarData(): Promise<TekrarlarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const token = await getAuthenticatedUserToken();

    const [settingsRow, dueReviewsRes] = await Promise.all([
      withRlsDb(userId, async (tx) => {
        const [row] = await tx.execute<{ dailyReviewCap: number }>(sql`
          select daily_review_cap as "dailyReviewCap" from settings where user_id = ${userId}
        `);
        return row?.dailyReviewCap ?? 40;
      }),
      token ? progressServiceClient.getDueReviews(token) : Promise.resolve(null),
    ]);

    const cap = settingsRow ?? 40;

    if (dueReviewsRes?.items) {
      const items = dueReviewsRes.items;
      const totalDue = dueReviewsRes.dueTodayCount + dueReviewsRes.overdueCount;

      const queue: TekrarQueueItem[] = items.slice(0, cap).map((item) => ({
        id: item.id,
        refType: item.refType,
        label: item.refType === "konu" ? `Konu Tekrarı (${item.topicId ?? ""})` : "Yanlış Soru Tekrarı",
        currentStep: item.currentStep,
        nextReviewDate: item.nextReviewDate,
      }));

      return { queue, totalDue };
    }

    return EMPTY;
  } catch {
    return EMPTY;
  }
}

/**
 * Dashboard review count indicator.
 */
export async function getReviewQueueCount(): Promise<number> {
  const token = await getAuthenticatedUserToken();
  if (!token) return 0;

  try {
    const dueRes = await progressServiceClient.getDueReviews(token);
    if (!dueRes) return 0;
    return dueRes.dueTodayCount + dueRes.overdueCount;
  } catch {
    return 0;
  }
}
