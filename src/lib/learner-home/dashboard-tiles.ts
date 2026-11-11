/**
 * @fileoverview W4-P / W4-Q — the dashboard's nine tiles in the BFF's own (fan-out) shapes, and the ONE adapter that turns a
 * LearnerHome read-model tile into that shape (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-P", "W4-Q").
 *
 * The dashboard types are declared here (and re-exported unchanged by `src/app/(app)/dashboard-data.ts`) so the routing and
 * comparison modules can name them without importing the request-bound data module. The at-risk label is rendered by the
 * BFF from the read model's `topicId` with the SAME catalog rule the fan-out applies to Progress's due items (documented
 * difference 2 of the W4-O equivalence proof): one implementation, used by both paths.
 *
 * W4-R: a ready tile one of whose sources does not yet cover the session's causal highwater (`causalCoverage`) is a gap
 * (`behind`), so the caller serves that tile from its selective authoritative fallback instead of hiding the session's own
 * write.
 */

import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import {
  isLearnerHomeTileBehind,
  type LearnerHomeCausalResponse,
  type LearnerHomeTileName,
  type LearnerHomeTileValues,
} from "@kpss/contracts";

export type DashboardTask = {
  id: string;
  title: string;
  type: string;
  status: string;
};

export type AtRiskTopic = { id: string; label: string };

export type WeekSummary = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  reviewsDone: number;
  reviewsDue: number;
};

export type ActiveInsight = {
  id: string;
  title: string;
  body: string;
  severity: "bilgi" | "uyari" | "kritik";
};

export type ExamTrend = { latestNet: number; previousNet: number | null };

export type ProgramStartInfo = { startsInDays: number; startDate: string } | null;

/** Every tile of the dashboard in the shape the dashboard's consumers render (the fan-out's shapes). */
export type DashboardTileValues = {
  todayTasks: DashboardTask[];
  programStart: ProgramStartInfo;
  weekSummary: WeekSummary | null;
  atRiskTopics: AtRiskTopic[];
  reviewQueueCount: number;
  examTrend: ExamTrend | null;
  activeInsight: ActiveInsight | null;
  disciplineScore: number | null;
  /** `null` only on the fan-out's error path (documented difference 4); the read model always carries a number. */
  streak: number | null;
};

/** The dashboard's core bundle (`getDashboardCore`): the five tiles fed by one fan-out query package. */
export type DashboardCore = Pick<DashboardTileValues, "todayTasks" | "atRiskTopics" | "weekSummary" | "disciplineScore" | "streak">;

/** The fallback label of a due review item whose topic is not in the canonical catalog. */
export const AT_RISK_FALLBACK_LABEL = "Tekrar maddesi";

type CatalogEntry = { topicName: string; subjectName: string };
let catalog: Map<string, CatalogEntry> | null = null;

/** The canonical catalog keyed by topic key and by topic name (a later entry wins, exactly the fan-out's map). */
function topicCatalog(): Map<string, CatalogEntry> {
  if (catalog) return catalog;
  const map = new Map<string, CatalogEntry>();
  for (const t of CANONICAL_TOPICS) {
    const subjectName = getSubjectByKey(t.subjectKey)?.name ?? "Ders";
    map.set(t.key, { topicName: t.name, subjectName });
    map.set(t.name, { topicName: t.name, subjectName });
  }
  catalog = map;
  return map;
}

/** The dashboard label of an at-risk review item: `<subject> · <topic>` from the canonical catalog, else the fallback. */
export function renderAtRiskLabel(topicId: string | null | undefined): string {
  const entry = topicCatalog().get(topicId ?? "");
  return entry ? `${entry.subjectName} · ${entry.topicName}` : AT_RISK_FALLBACK_LABEL;
}

type ReadModelAdapters = {
  readonly [K in LearnerHomeTileName]: (value: LearnerHomeTileValues[K]) => DashboardTileValues[K];
};

/** Read-model value -> dashboard shape, per tile (extra tolerant-reader fields are dropped). */
const READ_MODEL_ADAPTERS: ReadModelAdapters = {
  todayTasks: (tasks) => tasks.map((t) => ({ id: t.id, title: t.title, type: t.type, status: t.status })),
  programStart: (p) => (p === null ? null : { startsInDays: p.startsInDays, startDate: p.startDate }),
  weekSummary: (w) =>
    w === null
      ? null
      : {
          tasksCompleted: w.tasksCompleted,
          tasksTotal: w.tasksTotal,
          tasksCarried: w.tasksCarried,
          questionsActual: w.questionsActual,
          questionsTarget: w.questionsTarget,
          reviewsDone: w.reviewsDone,
          reviewsDue: w.reviewsDue,
        },
  atRiskTopics: (items) => items.map((item) => ({ id: item.id, label: renderAtRiskLabel(item.topicId) })),
  reviewQueueCount: (n) => n,
  examTrend: (e) => (e === null ? null : { latestNet: e.latestNet, previousNet: e.previousNet }),
  activeInsight: (i) => (i === null ? null : { id: i.id, title: i.title, body: i.body, severity: i.severity }),
  disciplineScore: (n) => n,
  streak: (n) => n,
};

/** Why a tile could not be taken from the read model (`behind`: W4-R, a source has not applied the session's own write). */
export type ReadModelTileGap = "unavailable" | "warming" | "behind";

export type ReadModelTileResult<K extends LearnerHomeTileName> =
  | { readonly kind: "ready"; readonly value: DashboardTileValues[K] }
  | { readonly kind: "gap"; readonly reason: ReadModelTileGap };

/**
 * The read model's value of `name` in the dashboard's shape, or the gap that forces the fan-out fallback: `unavailable` when
 * there is no read model (the edge client returned `null`), `warming` when the tile is warming (§R5.1), `behind` when one
 * of its sources does not cover the session's causal highwater (§R6).
 */
export function readModelTile<K extends LearnerHomeTileName>(home: LearnerHomeCausalResponse | null, name: K): ReadModelTileResult<K> {
  if (home === null) return { kind: "gap", reason: "unavailable" };
  const tile = home.tiles[name];
  if (tile.status !== "ready") return { kind: "gap", reason: "warming" };
  if (isLearnerHomeTileBehind(name, home.causalCoverage)) return { kind: "gap", reason: "behind" };
  const adapt: (value: LearnerHomeTileValues[K]) => DashboardTileValues[K] = READ_MODEL_ADAPTERS[name];
  return { kind: "ready", value: adapt(tile.value) };
}
