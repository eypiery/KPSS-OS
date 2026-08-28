import "server-only";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";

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
  /**
   * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — the SR anchor, carried straight from the
   * Progress `SrItemDto` so the workbook retrieval assembler needs no Core
   * `sr_items` read. Unused by the review UI itself.
   */
  topicId: string | null;
  wrongAnswerId: string | null;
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

    const [settingsDto, dueReviewsRes] = await Promise.all([
      token ? settingsServiceClient.getSettings(token) : Promise.resolve(null),
      token ? progressServiceClient.getDueReviews(token) : Promise.resolve(null),
    ]);

    const cap = settingsDto?.dailyReviewCap ?? 40;

    if (dueReviewsRes?.items) {
      const items = dueReviewsRes.items;
      const totalDue = dueReviewsRes.dueTodayCount + dueReviewsRes.overdueCount;

      const queue: TekrarQueueItem[] = items.slice(0, cap).map((item) => ({
        id: item.id,
        refType: item.refType,
        label: item.refType === "konu" ? `Konu Tekrarı (${item.topicId ?? ""})` : "Yanlış Soru Tekrarı",
        currentStep: item.currentStep,
        nextReviewDate: item.nextReviewDate,
        topicId: item.topicId ?? null,
        wrongAnswerId: item.wrongAnswerId ?? null,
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
