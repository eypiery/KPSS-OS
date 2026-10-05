import { useEffect, useRef } from "react";
import type { OfficeEvent, ProviderId } from "../../shared/events";
import { PROVIDER_TITLES, type Snapshot } from "../../shared/snapshot";
import { NA, clock, eventDetail, since } from "../lib/format";

interface Props {
  provider: ProviderId;
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  onClose: () => void;
}

const RECENT = 12;

export function AgentDrawer({ provider, snapshot, events, now, onClose }: Props) {
  const st = snapshot.providers[provider];
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const mine = events.filter((e) => e.provider === provider || e.fromProvider === provider || e.toProvider === provider);
  const latest = mine.at(-1) ?? null;
  const handoff = snapshot.handoffs.filter((h) => h.provider === provider || h.taskId === st.task).at(-1) ?? null;

  const rows: [string, string][] = [
    ["Provider", `${provider.toUpperCase()} · ${PROVIDER_TITLES[provider]}`],
    ["Current role", st.role ? st.role.replace("_", " ") : "—"],
    ["State", `${st.activity}${st.takeover ? " · TAKEOVER" : ""} (${st.health})`],
    ["Wave", snapshot.work.wave != null ? String(snapshot.work.wave) : "—"],
    ["Slice", snapshot.work.slice ?? "—"],
    ["Task", st.task ?? "—"],
    ["Attempt", st.attempt != null ? `${st.attempt}${st.maxAttempts ? `/${st.maxAttempts}` : ""}` : "—"],
    ["Worktree", st.worktree ?? "—"],
    ["Started", st.startedAt ? clock(st.startedAt) : "—"],
    ["Elapsed", st.startedAt ? since(st.startedAt, now) : "—"],
    ["Cooldown until", st.cooldownUntil ? `${clock(st.cooldownUntil)}${st.cooldownReason ? ` (${st.cooldownReason})` : ""}` : "—"],
    ["Calls this session", st.callsThisSession != null ? String(st.callsThisSession) : NA],
    ["Latest event", latest ? `${clock(latest.timestamp)} ${latest.event}` : "—"],
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className={`drawer drawer--${provider}`} role="dialog" aria-modal="true" aria-labelledby="drawer-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer__head">
          <h2 id="drawer-title">{provider.toUpperCase()}</h2>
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
        {handoff ? (
          <div className="handoff">
            <p>
              <strong>{handoff.taskId}</strong> · {handoff.status}
              {handoff.commit ? <span className="mono"> · {handoff.commit}</span> : null}
            </p>
            <HandoffList title="Changed files" items={handoff.changedFiles} mono />
            <HandoffList title="Tests" items={handoff.tests.map((t) => `${t.name}: ${t.status}`)} />
            <HandoffList title="Decisions" items={handoff.decisions} />
            <HandoffList title="Risks" items={handoff.risks} />
            <HandoffList title="Reviewer needs" items={handoff.reviewerNeeds} />
            {handoff.nextDependency ? <p className="small">Next dependency: {handoff.nextDependency}</p> : null}
          </div>
        ) : (
          <p className="muted">Handoff unavailable</p>
        )}

        <h3 className="label">Last {RECENT} events</h3>
        <ol className="drawer__events">
          {mine.length ? (
            mine
              .slice(-RECENT)
              .reverse()
              .map((e) => (
                <li key={e.id}>
                  <span className="mono muted">{clock(e.timestamp)}</span> <span className="ev__type">{e.event}</span>
                  {eventDetail(e) ? <span className="muted"> · {eventDetail(e)}</span> : null}
                </li>
              ))
          ) : (
            <li className="muted">No events for this provider yet.</li>
          )}
        </ol>
      </aside>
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
