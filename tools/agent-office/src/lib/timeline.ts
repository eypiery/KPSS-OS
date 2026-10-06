// The event timeline: canonical orchestrator events (LIVE or HISTORY, see shared/scope.ts) side by side with the
// dashboard's own CONTROL audit entries, which are kept in their own category and never mixed into the
// orchestrator's stream. Pure functions; the component only renders.
import { ERROR_EVENTS, GIT_EVENTS, type OfficeEvent } from "../../shared/events";
import type { ControlAuditEvent } from "../../shared/control";
import { classifyEvent, type ScopeContext } from "../../shared/scope";

export const SCOPE_FILTERS = ["ALL", "LIVE", "HISTORY"] as const;
export type ScopeFilter = (typeof SCOPE_FILTERS)[number];
export const CATEGORY_FILTERS = ["CLAUDE", "GEMINI", "CODEX", "ERRORS", "GIT", "CONTROL", "SUPERVISOR"] as const;
export type CategoryFilter = (typeof CATEGORY_FILTERS)[number];
/** The filter row as the spec lists it: ALL LIVE HISTORY CLAUDE GEMINI CODEX ERRORS GIT CONTROL SUPERVISOR. */
export const FILTERS = [...SCOPE_FILTERS, ...CATEGORY_FILTERS] as const;
/** What the filter row shows (Turkish; provider and git names stay as they are). */
export const FILTER_TR: Record<(typeof FILTERS)[number], string> = {
  ALL: "TÜMÜ",
  LIVE: "CANLI",
  HISTORY: "GEÇMİŞ",
  CLAUDE: "CLAUDE",
  GEMINI: "GEMINI",
  CODEX: "CODEX",
  ERRORS: "HATALAR",
  GIT: "GIT",
  CONTROL: "KONTROL",
  SUPERVISOR: "SUPERVISOR",
};

export type TimelineItem =
  | { kind: "event"; id: string; timestamp: string; t: number; event: OfficeEvent; scope: "live" | "history"; dryRun: boolean }
  | { kind: "control"; id: string; timestamp: string; t: number; control: ControlAuditEvent; scope: "control"; dryRun: false };

export const MAX_ROWS = 300;

export function buildTimeline(events: readonly OfficeEvent[], audit: readonly ControlAuditEvent[], ctx: ScopeContext): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const e of events) {
    const c = classifyEvent(e, ctx);
    items.push({ kind: "event", id: e.id, timestamp: e.timestamp, t: Date.parse(e.timestamp), event: e, scope: c.scope, dryRun: c.dryRun });
  }
  for (const a of audit) items.push({ kind: "control", id: a.id, timestamp: a.timestamp, t: Date.parse(a.timestamp), control: a, scope: "control", dryRun: false });
  return items.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function inScope(item: TimelineItem, scope: ScopeFilter): boolean {
  if (scope === "ALL") return true;
  if (scope === "LIVE") return item.scope === "live" || item.scope === "control";
  return item.scope === "history";
}

export function inCategory(item: TimelineItem, cat: CategoryFilter | null): boolean {
  if (!cat) return true;
  if (item.kind === "control") return cat === "CONTROL" || (cat === "ERRORS" && /_(REJECTED|FAILED)$/.test(item.control.event));
  const e = item.event;
  switch (cat) {
    case "CLAUDE":
    case "GEMINI":
    case "CODEX": {
      const p = cat.toLowerCase();
      return e.provider === p || e.fromProvider === p || e.toProvider === p;
    }
    case "ERRORS":
      return ERROR_EVENTS.has(e.event);
    case "GIT":
      return GIT_EVENTS.has(e.event);
    case "CONTROL":
      return false;
    case "SUPERVISOR":
      return e.provider === "supervisor" || e.event.startsWith("SUPERVISOR_") || e.event.startsWith("RUNNER_");
  }
}

/** Search by task id, slice id or commit prefix (case-insensitive). */
export function matchesQuery(item: TimelineItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (item.kind === "control") return item.control.action.includes(q) || (item.control.code ?? "").toLowerCase().includes(q);
  const e = item.event;
  return (e.task ?? "").toLowerCase().includes(q) || (e.slice ?? "").toLowerCase().includes(q) || (!!e.commit && e.commit.toLowerCase().startsWith(q));
}

export function filterTimeline(items: readonly TimelineItem[], f: { scope: ScopeFilter; category: CategoryFilter | null; query: string; order: "newest" | "oldest"; limit?: number }): TimelineItem[] {
  const limit = f.limit ?? MAX_ROWS;
  const hits = items.filter((i) => inScope(i, f.scope) && inCategory(i, f.category) && matchesQuery(i, f.query));
  const bounded = hits.slice(-limit);
  return f.order === "newest" ? bounded.reverse() : bounded;
}
