import { useMemo, useState } from "react";
import { ERROR_EVENTS, GIT_EVENTS, type OfficeEvent } from "../../shared/events";
import { clock, eventDetail } from "../lib/format";

export const FILTERS = ["ALL", "CLAUDE", "GEMINI", "CODEX", "ERRORS", "GIT", "SUPERVISOR"] as const;
export type Filter = (typeof FILTERS)[number];

export function matchesFilter(e: OfficeEvent, f: Filter): boolean {
  switch (f) {
    case "ALL":
      return true;
    case "CLAUDE":
    case "GEMINI":
    case "CODEX": {
      const p = f.toLowerCase();
      return e.provider === p || e.fromProvider === p || e.toProvider === p;
    }
    case "ERRORS":
      return ERROR_EVENTS.has(e.event);
    case "GIT":
      return GIT_EVENTS.has(e.event);
    case "SUPERVISOR":
      return e.provider === "supervisor" || e.event.startsWith("SUPERVISOR_") || e.event.startsWith("RUNNER_");
  }
}

function toneOf(e: OfficeEvent): string {
  if (["BLOCKED", "LEAD_BLOCKED", "QUEUE_STUCK", "TEST_FAILED", "TASK_FAILED", "REVIEW_BLOCKED", "SPEC_REJECTED", "PROVIDER_UNAVAILABLE"].includes(e.event)) return "error";
  if (["RETRY", "ESCALATION", "PROVIDER_COOLDOWN", "SUPERVISOR_BACKOFF", "WARNING", "PLAN_REJECTED", "LEAD_REVISED"].includes(e.event)) return "warn";
  if (["COMMIT_CREATED", "TASK_DONE", "TEST_PASSED", "REVIEW_ACCEPTED", "SPEC_ACCEPTED", "LEAD_ACCEPTED", "PLAN_APPROVED", "SLICE_DONE", "WAVE_DONE"].includes(e.event)) return "ok";
  if (e.event === "PROVIDER_CALL") return "dim";
  return "neutral";
}

export function EventStream({ events }: { events: OfficeEvent[] }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const rows = useMemo(() => events.filter((e) => matchesFilter(e, filter)).slice(-300).reverse(), [events, filter]);
  return (
    <section className="stream" aria-label="Live events">
      <div className="stream__bar">
        <h2 className="stream__title">Live events</h2>
        <div className="filters" role="radiogroup" aria-label="Filter events">
          {FILTERS.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={filter === f} className={`filter${filter === f ? " is-on" : ""}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        <span className="stream__count muted">{events.length} kept · newest first</span>
      </div>
      <ol className="stream__list" aria-live="polite" aria-relevant="additions">
        {rows.length ? (
          rows.map((e) => (
            <li key={e.id} className={`ev tone-${toneOf(e)}`}>
              <time className="ev__time" dateTime={e.timestamp}>
                {clock(e.timestamp)}
              </time>
              <span className={`ev__who who--${e.provider ?? "system"}`}>{(e.provider ?? "system").toUpperCase()}</span>
              <span className="ev__type">{e.event}</span>
              <span className="ev__detail">{eventDetail(e)}</span>
            </li>
          ))
        ) : (
          <li className="ev ev--empty muted">No events match this filter yet.</li>
        )}
      </ol>
    </section>
  );
}
