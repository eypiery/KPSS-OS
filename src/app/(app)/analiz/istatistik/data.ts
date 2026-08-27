import "server-only";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";

export type SubjectMeta = { id: string; name: string; color: string };

export type ExamNetTrendPoint = { examId: string; date: string; subjectId: string; net: number };
export type DailyVolumeRow = { date: string; [subjectId: string]: string | number };
export type SubjectAccuracyComparison = {
  subjectId: string;
  last14Pct: number | null;
  previous14Pct: number | null;
};
export type HeatmapDay = { date: string; questionCount: number };
export type MistakeReasonSlice = { reason: string; count: number };
export type WeightComplianceBar = {
  subjectId: string;
  targetSharePct: number | null;
  actualSharePct: number | null;
};

export type IstatistikData = {
  subjects: SubjectMeta[];
  examNetTrend: ExamNetTrendPoint[];
  dailyVolume: DailyVolumeRow[];
  accuracyComparison: SubjectAccuracyComparison[];
  heatmap: HeatmapDay[];
  mistakeReasons: MistakeReasonSlice[];
  weightCompliance: WeightComplianceBar[];
};

const EMPTY: IstatistikData = {
  subjects: [],
  examNetTrend: [],
  dailyVolume: [],
  accuracyComparison: [],
  heatmap: [],
  mistakeReasons: [],
  weightCompliance: [],
};

/**
 * ANALYTICS-CUTOVER-A: İstatistik charts ham verisi routed through Standalone Analytics API.
 * Uses verified JWT for actor identity; zero direct Core Progress DB access.
 */
export async function getIstatistikData(): Promise<IstatistikData> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return EMPTY;

    const [trends, subjectCards] = await Promise.all([
      analyticsServiceClient.getTrends(token),
      analyticsServiceClient.getSubjectHealthCards(token),
    ]);

    if (!trends || !subjectCards) return EMPTY;

    const subjects: SubjectMeta[] = subjectCards.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
    }));

    const weightCompliance: WeightComplianceBar[] = subjectCards.map((s) => ({
      subjectId: s.id,
      targetSharePct: s.weightTargetSharePct,
      actualSharePct: s.weightActualSharePct,
    }));

    return {
      subjects,
      examNetTrend: [],
      dailyVolume: trends.dailyVolume,
      accuracyComparison: trends.accuracyComparison,
      heatmap: trends.heatmap,
      mistakeReasons: trends.mistakeReasons,
      weightCompliance,
    };
  } catch {
    return EMPTY;
  }
}
