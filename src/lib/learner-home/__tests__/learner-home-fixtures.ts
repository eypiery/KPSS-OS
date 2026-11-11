/**
 * Synthetic LearnerHome fixtures for the W4-P / W4-Q tests: contract-valid read-model responses built with the contract's
 * own composer, and the dashboard (fan-out) values they correspond to. Every id, title and number is synthetic.
 */

import {
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_SOURCES,
  composeLearnerHomeTiles,
  isLearnerHomeResponse,
  type LearnerHomeResponse,
  type LearnerHomeSourceFreshness,
  type LearnerHomeSourceName,
  type LearnerHomeTileName,
  type LearnerHomeTileValues,
} from "@kpss/contracts";
import type { DashboardTileValues } from "../dashboard-tiles";

export const FIXTURE_USER_ID = "5e1f0c2a-7b3d-4c8e-9a6f-1d2e3f4a5b6c";
export const FIXTURE_PREPARATION = "8a7b6c5d-4e3f-4a2b-9c1d-0e1f2a3b4c5d";
export const FIXTURE_TODAY = "2026-11-11";

/** Read-model tile values that DIFFER from {@link FAN_OUT_VALUES} in every tile (so the serving path is observable). */
export const READ_MODEL_VALUES: LearnerHomeTileValues = {
  todayTasks: [{ id: "2b3c4d5e-6f70-4a81-92a3-b4c5d6e7f809", title: "READMODEL-GOREV-BASLIGI", type: "soru_cozumu", status: "tamamlandi" }],
  programStart: { startsInDays: 5, startDate: "2026-11-16" },
  weekSummary: { tasksCompleted: 7, tasksTotal: 8, tasksCarried: 0, questionsActual: 210, questionsTarget: 300, reviewsDone: 0, reviewsDue: 0 },
  atRiskTopics: [{ id: "3c4d5e6f-7081-4b92-a3b4-c5d6e7f8091a", topicId: "paragraf" }],
  reviewQueueCount: 9,
  examTrend: { latestNet: 70.5, previousNet: 60.25 },
  activeInsight: { id: "4d5e6f70-8192-4ca3-b4c5-d6e7f8091a2b", title: "READMODEL-ICGORU-BASLIGI", body: "READMODEL-ICGORU-GOVDESI", severity: "kritik" },
  disciplineScore: 88,
  streak: 12,
};

/** The dashboard (fan-out) values of the mocked owners in the routing tests. */
export const FAN_OUT_VALUES: DashboardTileValues = {
  todayTasks: [{ id: "6f708192-a3b4-4c5d-8e7f-8091a2b3c4d5", title: "FANOUT-GOREV-BASLIGI", type: "konu_calisma", status: "bekliyor" }],
  programStart: { startsInDays: 3, startDate: "2026-11-14" },
  weekSummary: { tasksCompleted: 5, tasksTotal: 10, tasksCarried: 1, questionsActual: 40, questionsTarget: 100, reviewsDone: 0, reviewsDue: 0 },
  atRiskTopics: [
    { id: "708192a3-b4c5-4d6e-9f80-91a2b3c4d5e6", label: "Matematik · Sayı Problemleri" },
    { id: "8192a3b4-c5d6-4e7f-8091-a2b3c4d5e6f7", label: "Tekrar maddesi" },
  ],
  reviewQueueCount: 3,
  examTrend: { latestNet: 50.123, previousNet: 40 },
  activeInsight: { id: "92a3b4c5-d6e7-4f80-91a2-b3c4d5e6f708", title: "FANOUT-ICGORU-BASLIGI", body: "FANOUT-ICGORU-GOVDESI", severity: "uyari" },
  disciplineScore: 61,
  streak: 4,
};

/**
 * What a LISTED tile falls back to (read model unavailable, tile warming, source behind): its fan-out value, except
 * `reviewQueueCount`, whose listed fallback keeps the read model's meaning and counts each due item ONCE (2 = Progress's
 * `dueTodayCount` of the mocked owners), never the fan-out's double count — otherwise the count rises right after the
 * learner's own review (W4-R review finding). The unlisted rollback path still serves {@link FAN_OUT_VALUES}.
 */
export const LISTED_FALLBACK_VALUES: DashboardTileValues = { ...FAN_OUT_VALUES, reviewQueueCount: 2 };

/**
 * Read-model values EQUIVALENT to {@link FAN_OUT_VALUES} under the W4-O allowlist: same values everywhere except the review
 * count (each due item once: 2 instead of the fan-out's 3 = 2 due + 1 overdue counted twice), the exam net at 2 decimals,
 * and the at-risk items carrying `topicId` instead of a label.
 */
export const EQUIVALENT_READ_MODEL_VALUES: LearnerHomeTileValues = {
  todayTasks: [{ id: "6f708192-a3b4-4c5d-8e7f-8091a2b3c4d5", title: "FANOUT-GOREV-BASLIGI", type: "konu_calisma", status: "bekliyor" }],
  programStart: { startsInDays: 3, startDate: "2026-11-14" },
  weekSummary: { tasksCompleted: 5, tasksTotal: 10, tasksCarried: 1, questionsActual: 40, questionsTarget: 100, reviewsDone: 0, reviewsDue: 0 },
  atRiskTopics: [
    { id: "708192a3-b4c5-4d6e-9f80-91a2b3c4d5e6", topicId: "sayi-problemleri" },
    { id: "8192a3b4-c5d6-4e7f-8091-a2b3c4d5e6f7", topicId: null },
  ],
  reviewQueueCount: 2,
  examTrend: { latestNet: 50.12, previousNet: 40 },
  activeInsight: { id: "92a3b4c5-d6e7-4f80-91a2-b3c4d5e6f708", title: "FANOUT-ICGORU-BASLIGI", body: "FANOUT-ICGORU-GOVDESI", severity: "uyari" },
  disciplineScore: 61,
  streak: 4,
};

function sources(warming: ReadonlySet<LearnerHomeSourceName>): LearnerHomeSourceFreshness[] {
  return LEARNER_HOME_SOURCE_NAMES.map((source, i) => ({ source, watermark: 20 + i, streamState: warming.has(source) ? "WARMING" : "LIVE" }));
}

export interface ResponseOptions {
  readonly values?: LearnerHomeTileValues;
  /** Sources reported WARMING (their tiles are then warming). */
  readonly warmingSources?: readonly LearnerHomeSourceName[];
  readonly today?: string;
  readonly userId?: string;
}

/** A contract-valid read-model response. */
export function learnerHomeResponse(options: ResponseOptions = {}): LearnerHomeResponse {
  const values = options.values ?? READ_MODEL_VALUES;
  const src = sources(new Set(options.warmingSources ?? []));
  const response: LearnerHomeResponse = {
    userId: options.userId ?? FIXTURE_USER_ID,
    preparationId: FIXTURE_PREPARATION,
    projectionVersion: 1,
    asOf: "2026-11-11T09:30:00.000000Z",
    today: options.today ?? FIXTURE_TODAY,
    sources: src,
    tiles: composeLearnerHomeTiles(src, true, {
      todayTasks: () => values.todayTasks,
      programStart: () => values.programStart,
      weekSummary: () => values.weekSummary,
      atRiskTopics: () => values.atRiskTopics,
      reviewQueueCount: () => values.reviewQueueCount,
      examTrend: () => values.examTrend,
      activeInsight: () => values.activeInsight,
      disciplineScore: () => values.disciplineScore,
      streak: () => values.streak,
    }),
  };
  if (!isLearnerHomeResponse(response)) throw new Error("fixture response violates the LearnerHome contract");
  return response;
}

/** A response in which exactly the sources of `tile` are WARMING (so `tile` is warming). */
export function responseWithWarmingTile(tile: LearnerHomeTileName, values?: LearnerHomeTileValues): LearnerHomeResponse {
  return learnerHomeResponse({ values, warmingSources: LEARNER_HOME_TILE_SOURCES[tile] });
}

/** Every business value of the fixtures that must never appear in a log line. */
export const FIXTURE_BUSINESS_STRINGS: readonly string[] = [
  FIXTURE_USER_ID,
  FIXTURE_PREPARATION,
  "READMODEL-GOREV-BASLIGI",
  "FANOUT-GOREV-BASLIGI",
  "READMODEL-ICGORU-BASLIGI",
  "READMODEL-ICGORU-GOVDESI",
  "FANOUT-ICGORU-BASLIGI",
  "FANOUT-ICGORU-GOVDESI",
  "Matematik",
  "Sayı Problemleri",
  "sayi-problemleri",
  "paragraf",
  "2026-11-14",
  "2026-11-16",
  "50.123",
  "70.5",
  ...READ_MODEL_VALUES.todayTasks.map((t) => t.id),
  ...FAN_OUT_VALUES.todayTasks.map((t) => t.id),
  ...FAN_OUT_VALUES.atRiskTopics.map((t) => t.id),
];

/** The only keys a compare log line may carry. */
export const ALLOWED_LOG_KEYS: ReadonlySet<string> = new Set(["level", "service", "event", "tile", "field", "class", "reason", "flag"]);
