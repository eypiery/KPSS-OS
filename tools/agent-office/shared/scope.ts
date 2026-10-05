// LIVE vs HISTORY. An event is LIVE only when it belongs to the CURRENT continuous session; everything else
// (earlier sessions, dry runs, records written while no session ran) is HISTORY. Evidence, strongest first:
//   1. metadata.dryRun === true  (the adapter marked a discovery record written outside every running session)
//   2. metadata.sessionId        (history.jsonl records carry the session id the orchestrator stamped on them)
//   3. timestamp inside the current session's window [startedAt, stoppedAt or now]
// With no current session there is nothing live. Nothing is guessed: an event without evidence for (2) or (3)
// is HISTORY.
import type { OfficeEvent } from "./events";
import type { Snapshot } from "./snapshot";

export type Scope = "live" | "history";

export interface ScopeContext {
  sessionId: string | null;
  startedAt: number | null;
  /** null while the session runs (or when the source does not know). */
  stoppedAt: number | null;
  running: boolean;
}

/** Records the orchestrator writes right after a session stops (pause/block bookkeeping) still belong to it. */
export const STOP_GRACE_MS = 5_000;

export function scopeContext(s: Snapshot): ScopeContext {
  const started = s.session.startedAt ? Date.parse(s.session.startedAt) : null;
  const stopped = s.session.stoppedAt ? Date.parse(s.session.stoppedAt) : null;
  const running = s.supervisor.status === "RUNNING" || s.supervisor.status === "STARTING";
  return { sessionId: s.session.id, startedAt: Number.isFinite(started) ? started : null, stoppedAt: Number.isFinite(stopped) ? stopped : null, running };
}

export interface Classified {
  scope: Scope;
  dryRun: boolean;
}

export function isDryRun(e: OfficeEvent): boolean {
  return e.metadata?.dryRun === true;
}

export function classifyEvent(e: OfficeEvent, ctx: ScopeContext): Classified {
  const dryRun = isDryRun(e);
  if (dryRun || !ctx.sessionId) return { scope: "history", dryRun };
  const meta = e.metadata ?? {};
  if ("sessionId" in meta && (typeof meta.sessionId === "string" || meta.sessionId === null)) {
    return { scope: meta.sessionId === ctx.sessionId ? "live" : "history", dryRun };
  }
  if (ctx.startedAt === null) return { scope: "history", dryRun };
  const t = Date.parse(e.timestamp);
  if (t < ctx.startedAt) return { scope: "history", dryRun };
  if (ctx.running || ctx.stoppedAt === null) return { scope: "live", dryRun };
  return { scope: t <= ctx.stoppedAt + STOP_GRACE_MS ? "live" : "history", dryRun };
}

export function splitByScope(events: readonly OfficeEvent[], ctx: ScopeContext): { live: OfficeEvent[]; history: OfficeEvent[] } {
  const live: OfficeEvent[] = [];
  const history: OfficeEvent[] = [];
  for (const e of events) (classifyEvent(e, ctx).scope === "live" ? live : history).push(e);
  return { live, history };
}
