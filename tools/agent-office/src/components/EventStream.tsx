import { useMemo, useState } from "react";
import type { OfficeEvent } from "../../shared/events";
import type { ControlAuditEvent } from "../../shared/control";
import type { ScopeContext } from "../../shared/scope";
import { clock, eventDetail, humanize } from "../lib/format";
import { FILTER_TR } from "../lib/timeline";
import { CATEGORY_FILTERS, SCOPE_FILTERS, buildTimeline, filterTimeline, type CategoryFilter, type ScopeFilter, type TimelineItem } from "../lib/timeline";

export { FILTERS } from "../lib/timeline";

function toneOf(e: OfficeEvent): string {
  if (["BLOCKED", "LEAD_BLOCKED", "QUEUE_STUCK", "TEST_FAILED", "TASK_FAILED", "REVIEW_BLOCKED", "SPEC_REJECTED", "PROVIDER_UNAVAILABLE"].includes(e.event)) return "error";
  if (["RETRY", "ESCALATION", "PROVIDER_COOLDOWN", "SUPERVISOR_BACKOFF", "WARNING", "PLAN_REJECTED", "LEAD_REVISED", "GRACEFUL_STOP_STARTED"].includes(e.event)) return "warn";
  if (["COMMIT_CREATED", "TASK_DONE", "TEST_PASSED", "REVIEW_ACCEPTED", "SPEC_ACCEPTED", "LEAD_ACCEPTED", "PLAN_APPROVED", "SLICE_DONE", "WAVE_DONE"].includes(e.event)) return "ok";
  if (e.event === "PROVIDER_CALL") return "dim";
  return "neutral";
}

function controlTone(c: ControlAuditEvent): string {
  if (/_(REJECTED|FAILED)$/.test(c.event)) return "warn";
  if (/_(ACCEPTED|COMPLETED)$/.test(c.event)) return "ok";
  return "neutral";
}

interface Props {
  events: OfficeEvent[];
  audit?: ControlAuditEvent[];
  scopeCtx?: ScopeContext;
  scope?: ScopeFilter;
  onScope?: (s: ScopeFilter) => void;
  className?: string;
}

const NO_SESSION: ScopeContext = { sessionId: null, startedAt: null, stoppedAt: null, running: false };

export function EventStream({ events, audit = [], scopeCtx = NO_SESSION, scope: scopeProp, onScope, className = "" }: Props) {
  const [ownScope, setOwnScope] = useState<ScopeFilter>("ALL");
  const scope = scopeProp ?? ownScope;
  const setScope = onScope ?? setOwnScope;
  const [category, setCategory] = useState<CategoryFilter | null>(null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"newest" | "oldest">("newest");

  const all = useMemo(() => buildTimeline(events, audit, scopeCtx), [events, audit, scopeCtx]);
  const rows = useMemo(() => filterTimeline(all, { scope, category, query, order }), [all, scope, category, query, order]);
  const counts = useMemo(() => ({ live: all.filter((i) => i.scope === "live").length, history: all.filter((i) => i.scope === "history").length }), [all]);

  return (
    <section className={`stream stream--${scope.toLowerCase()}${className ? ` ${className}` : ""}`} aria-label="Olay akışı">
      <div className="stream__bar">
        <h2 className="stream__title">{scope === "HISTORY" ? "Geçmiş olaylar" : scope === "LIVE" ? "Canlı olaylar" : "Tüm olaylar"}</h2>
        <div className="filters" role="radiogroup" aria-label="Kapsam">
          {SCOPE_FILTERS.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={scope === f} className={`filter filter--scope${scope === f ? " is-on" : ""}`} onClick={() => setScope(f)}>
              {FILTER_TR[f]}
            </button>
          ))}
        </div>
        <div className="filters" role="group" aria-label="Kategori">
          {CATEGORY_FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={category === f} className={`filter${category === f ? " is-on" : ""}`} onClick={() => setCategory(category === f ? null : f)}>
              {FILTER_TR[f]}
            </button>
          ))}
        </div>
        <input className="stream__search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="görev / slice / sha" aria-label="Görev, slice ya da commit önekiyle ara" spellCheck={false} />
        <button type="button" className="filter" onClick={() => setOrder(order === "newest" ? "oldest" : "newest")} aria-label={`Sıra: önce ${order === "newest" ? "en yeni" : "en eski"}. Değiştir`}>
          {order === "newest" ? "EN YENİ ↓" : "EN ESKİ ↓"}
        </button>
        <span className="stream__count muted">
          {counts.live} canlı · {counts.history} geçmiş · {rows.length} gösteriliyor
        </span>
      </div>
      <ol className="stream__list" aria-live={scope === "HISTORY" ? "off" : "polite"} aria-relevant="additions">
        {rows.length ? (
          rows.map((i) => <Row key={i.id} item={i} />)
        ) : (
          <li className="ev ev--empty muted">
            {scope === "LIVE" && !scopeCtx.sessionId ? (
              <>
                Canlı oturum yok — akış yalnız güncel oturumu gösterir.{" "}
                {counts.history ? (
                  <button type="button" className="linklike" onClick={() => setScope("HISTORY")}>
                    {counts.history} geçmiş kaydı göster
                  </button>
                ) : null}
              </>
            ) : (
              "Bu filtrelere uyan olay yok."
            )}
          </li>
        )}
      </ol>
    </section>
  );
}

function Row({ item }: { item: TimelineItem }) {
  if (item.kind === "control") {
    const c = item.control;
    return (
      <li className={`ev ev--control tone-${controlTone(c)}`}>
        <time className="ev__time" dateTime={c.timestamp}>
          {clock(c.timestamp)}
        </time>
        <span className="ev__who who--control">KONTROL</span>
        <span className="ev__type">{c.event}</span>
        <span className="ev__detail">
          {c.demo ? <span className="tag tag--demo">DEMO</span> : null}
          {c.code ? `${humanize(c.code)} · ` : ""}
          {c.message ?? ""}
        </span>
      </li>
    );
  }
  const e = item.event;
  return (
    <li className={`ev tone-${toneOf(e)}${item.scope === "history" ? " ev--history" : ""}`}>
      <time className="ev__time" dateTime={e.timestamp}>
        {clock(e.timestamp)}
      </time>
      <span className={`ev__who who--${e.provider ?? "system"}`}>{(e.provider ?? "system").toUpperCase()}</span>
      <span className="ev__type">{e.event}</span>
      <span className="ev__detail">
        {item.scope === "history" ? <span className="tag tag--history">GEÇMİŞ</span> : null}
        {item.dryRun ? <span className="tag tag--dry">DRY RUN</span> : null}
        {eventDetail(e)}
      </span>
    </li>
  );
}
