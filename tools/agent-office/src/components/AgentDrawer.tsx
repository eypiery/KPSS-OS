import { useEffect, useMemo, useRef } from "react";
import type { OfficeEvent, ProviderId } from "../../shared/events";
import { PROVIDER_TITLES, type Handoff, type Snapshot } from "../../shared/snapshot";
import { classifyEvent, type ScopeContext } from "../../shared/scope";
import { NA, clock, duration, eventDetail, humanize, since, waveLabel } from "../lib/format";

interface Props {
  provider: ProviderId;
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  onClose: () => void;
  scopeCtx?: ScopeContext;
}

export const RECENT = 20;

/** Events that concern a provider: its own, hand-overs from/to it, and the task it holds right now. */
export function relevantEvents(events: readonly OfficeEvent[], provider: ProviderId, task: string | null, n = RECENT): OfficeEvent[] {
  const out: OfficeEvent[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < n; i--) {
    const e = events[i]!;
    if (e.provider === provider || e.fromProvider === provider || e.toProvider === provider || (task && e.task === task && (e.provider === "system" || e.provider === "supervisor"))) out.push(e);
  }
  return out;
}

export function AgentDrawer({ provider, snapshot, events, now, onClose, scopeCtx }: Props) {
  const st = snapshot.providers[provider];
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  const recent = useMemo(() => relevantEvents(events, provider, st.task), [events, provider, st.task]);
  const latest = recent[0] ?? null;
  const handoff: Handoff | null = snapshot.handoffs.filter((h) => h.provider === provider || (st.task !== null && h.taskId === st.task)).at(-1) ?? null;
  const commit = handoff?.commit ?? recent.find((e) => e.event === "COMMIT_CREATED" && e.commit)?.commit ?? null;
  const cooldownLeft = st.cooldownUntil ? Date.parse(st.cooldownUntil) - now : null;
  const blocked = snapshot.blocker?.provider === provider;

  const rows: [string, string][] = [
    ["Provider", `${provider.toUpperCase()} · ${PROVIDER_TITLES[provider]}`],
    ["Role", st.role ? humanize(st.role) : "—"],
    ["State", `${blocked ? "BLOCKED" : humanize(st.activity)}${st.takeover ? " · TAKEOVER" : ""}`],
    ["Wave", st.task || st.role ? waveLabel(snapshot.work.wave) : "—"],
    ["Slice", st.slice ?? "—"],
    ["Task", st.task ?? "—"],
    ["Attempt", st.attempt != null ? `${st.attempt}${st.maxAttempts ? ` / ${st.maxAttempts}` : ""}` : "—"],
    ["Worktree", st.worktree ?? "—"],
    ["Started", st.startedAt ? clock(st.startedAt) : "—"],
    ["Elapsed", st.startedAt ? since(st.startedAt, now) : "—"],
    ["In current role", st.roleStartedAt ? `since ${clock(st.roleStartedAt)} (${duration(now - Date.parse(st.roleStartedAt))})` : "—"],
    ["Health", st.health],
    ["Cooldown", cooldownLeft != null && cooldownLeft > 0 ? `${duration(cooldownLeft)} left · until ${clock(st.cooldownUntil)}${st.cooldownReason ? ` (${st.cooldownReason})` : ""}` : "—"],
    ["Calls this session", st.callsThisSession != null ? String(st.callsThisSession) : NA],
    ["Commit", commit ? commit.slice(0, 10) : "—"],
    ["Latest event", latest ? `${clock(latest.timestamp)} ${latest.event}` : "—"],
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className={`drawer drawer--${provider}`} role="dialog" aria-modal="true" aria-labelledby="drawer-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer__head">
          <h2 id="drawer-title">{provider.toUpperCase()}</h2>
          <span className="drawer__sub">{PROVIDER_TITLES[provider]}</span>
          <button ref={closeRef} type="button" className="drawer__close" onClick={onClose} aria-label="Close details">
            Close
          </button>
        </header>
        <dl className="kv kv--drawer">
          {rows.map(([k, v]) => (
            <div key={k} className="kv__row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>

        <h3 className="label">Usage</h3>
        <p className="muted small">Tokens {NA} · Cost {NA} · Remaining quota {NA} — the orchestrator records no machine-readable usage, so none is shown.</p>

        <h3 className="label">Handoff</h3>
        {handoff ? <HandoffView h={handoff} /> : <p className="muted">Handoff unavailable</p>}

        <h3 className="label">Last {RECENT} events</h3>
        <ol className="drawer__events">
          {recent.length ? (
            recent.map((e) => {
              const c = scopeCtx ? classifyEvent(e, scopeCtx) : null;
              return (
                <li key={e.id}>
                  <span className="mono muted">{clock(e.timestamp)}</span> <span className="ev__type">{e.event}</span>
                  {c?.scope === "history" ? <span className="tag tag--history">HISTORY</span> : null}
                  {c?.dryRun ? <span className="tag tag--dry">DRY RUN</span> : null}
                  {eventDetail(e) ? <span className="muted"> · {eventDetail(e)}</span> : null}
                </li>
              );
            })
          ) : (
            <li className="muted">No events for this provider yet.</li>
          )}
        </ol>
      </aside>
    </div>
  );
}

function HandoffView({ h }: { h: Handoff }) {
  return (
    <div className="handoff">
      <p>
        <strong className="mono">{h.taskId}</strong> · {h.status}
        {h.attempt != null ? <span className="muted"> · attempt {h.attempt}</span> : null}
        {h.commit ? <span className="mono"> · {h.commit.slice(0, 10)}</span> : null}
      </p>
      {h.failure ? <p className="handoff__failure small">Last failure: {h.failure}</p> : null}
      <HandoffList title="Changed files" items={h.changedFiles} mono />
      <HandoffList title="Tests" items={h.tests.map((t) => `${t.name}: ${t.status}`)} />
      <HandoffList title="Decisions" items={h.decisions} />
      <HandoffList title="Risks" items={h.risks} />
      <HandoffList title="Reviewer needs" items={h.reviewerNeeds} />
      {h.nextDependency ? <p className="small">Next dependency: {h.nextDependency}</p> : null}
      {h.derivedFrom ? <p className="muted small">Source: {h.derivedFrom}</p> : null}
    </div>
  );
}

function HandoffList({ title, items, mono }: { title: string; items: string[]; mono?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="handoff__list">
      <span className="cell__k">{title}</span>
      <ul>
        {items.map((i) => (
          <li key={i} className={mono ? "mono" : undefined}>
            {i}
          </li>
        ))}
      </ul>
    </div>
  );
}
