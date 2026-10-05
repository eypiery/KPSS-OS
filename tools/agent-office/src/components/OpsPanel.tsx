import { PROVIDERS, type OfficeEvent, type ProviderId } from "../../shared/events";
import { PROVIDER_TITLES, type ProviderState, type Snapshot } from "../../shared/snapshot";
import { NA, clock, duration, eventDetail, humanize, num, shortSha } from "../lib/format";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  onSelect: (p: ProviderId) => void;
}

export function OpsPanel({ snapshot: s, events, now, onSelect }: Props) {
  const handoff = s.handoffs.at(-1) ?? null;
  const next = s.nextAction ?? (s.nextExpectedAction ? { kind: "PIPELINE" as const, text: s.nextExpectedAction } : null);
  return (
    <section className="ops" aria-label="Operations">
      <div className={`next next--${(next?.kind ?? "IDLE").toLowerCase()}`}>
        <span className="label">Next expected</span>
        {next ? <span className="next__kind">{humanize(next.kind)}</span> : null}
        <span className="next__text">{next?.text ?? "No evidence of a next step yet"}</span>
      </div>

      <h2 className="ops__heading">Crew</h2>
      <ol className="strips">
        {PROVIDERS.map((p) => (
          <li key={p}>
            <ProviderStrip id={p} state={s.providers[p]} blocked={s.blocker?.provider === p} last={lastEventFor(events, p)} now={now} onSelect={onSelect} />
          </li>
        ))}
      </ol>


      <div className="ops__grid">
        <div className="gauge-block">
          <h3 className="label">Queue</h3>
          {s.queue ? (
            <dl className="queue">
              <Count k="Ready" v={s.queue.ready} />
              <Count k="Running" v={s.queue.running} tone="work" />
              <Count k="Done" v={s.queue.done} tone="ok" />
              <Count k="Blocked" v={s.queue.blocked} tone={s.queue.blocked ? "error" : undefined} />
            </dl>
          ) : (
            <p className="muted">{NA}</p>
          )}
          {s.queue && (s.queue.pending || s.queue.failed) ? (
            <p className="muted small">
              pending {s.queue.pending} · failed {s.queue.failed} · total {s.queue.total}
            </p>
          ) : null}
        </div>
        <div className="gauge-block">
          <h3 className="label">Metrics</h3>
          <dl className="queue">
            <Count k="Retries" v={s.metrics.retries} tone={s.metrics.retries ? "warn" : undefined} />
            <Count k="Escalations" v={s.metrics.escalations} tone={s.metrics.escalations ? "warn" : undefined} />
            <Count k="Commits" v={s.metrics.commits} tone="ok" />
          </dl>
        </div>
        <div className="gauge-block gauge-block--wide">
          <h3 className="label">Git</h3>
          <dl className="kv">
            <dt>Latest commit</dt>
            <dd className="mono">
              {shortSha(s.git.latestCommit)}
              {s.git.latestCommitSubject ? <span className="muted"> {s.git.latestCommitSubject}</span> : null}
            </dd>
            <dt>Integration HEAD</dt>
            <dd className="mono">
              {shortSha(s.git.integrationHead)}
              {s.git.integrationBranch ? <span className="muted"> {s.git.integrationBranch}</span> : null}
            </dd>
          </dl>
        </div>
        <div className="gauge-block gauge-block--wide">
          <h3 className="label">Latest handoff</h3>
          {handoff ? (
            <button type="button" className="handoff-row" onClick={() => onSelect(handoff.provider)}>
              <span className="mono">{handoff.taskId}</span>
              <span className={`who--${handoff.provider}`}>{handoff.provider.toUpperCase()}</span>
              <span>{handoff.status}</span>
              <span className="muted">
                {handoff.changedFiles.length} file(s) · {handoff.tests.filter((t) => t.status === "pass").length}/{handoff.tests.length} checks pass
                {handoff.commit ? ` · ${handoff.commit.slice(0, 7)}` : ""}
              </span>
            </button>
          ) : (
            <p className="muted small">Handoff unavailable — no attempt record yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Count({ k, v, tone }: { k: string; v: number | null; tone?: "ok" | "warn" | "error" | "work" }) {
  return (
    <div className={`count${tone ? ` tone-${tone}` : ""}`}>
      <dt>{k}</dt>
      <dd>{num(v)}</dd>
    </div>
  );
}

export function lastEventFor(events: readonly OfficeEvent[], p: ProviderId): OfficeEvent | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.provider === p || e.fromProvider === p || e.toProvider === p) return e;
  }
  return null;
}

export function activityTone(activity: ProviderState["activity"]): "error" | "warn" | "ok" | "neutral" | "work" {
  if (activity === "BLOCKED") return "error";
  if (activity === "RETRYING" || activity === "COOLDOWN") return "warn";
  if (activity === "DONE") return "ok";
  if (activity === "IDLE" || activity === "WAITING") return "neutral";
  return "work";
}

function ProviderStrip({ id, state: st, blocked, last, now, onSelect }: { id: ProviderId; state: ProviderState; blocked: boolean; last: OfficeEvent | null; now: number; onSelect: (p: ProviderId) => void }) {
  const cooldownLeft = st.cooldownUntil ? Date.parse(st.cooldownUntil) - now : null;
  const activity = blocked ? "BLOCKED" : st.activity;
  const roleSince = st.roleStartedAt ?? (st.role ? st.startedAt : null);
  return (
    <button type="button" className={`strip strip--${id}${blocked ? " strip--blocked" : ""}`} onClick={() => onSelect(id)} aria-label={`${id} details`}>
      <span className="strip__tab" aria-hidden="true" />
      <span className="strip__who">
        <span className="strip__name">{id.toUpperCase()}</span>
        <span className="strip__title">{PROVIDER_TITLES[id]}</span>
      </span>
      <span className={`strip__activity tone-${activityTone(activity)}`}>
        {humanize(activity)}
        {st.takeover ? <em className="takeover">TAKEOVER</em> : null}
      </span>
      <span className="strip__cells">
        <Cell k="Role" v={st.role ? humanize(st.role) : "—"} />
        <Cell k="Task" v={st.task ?? "—"} mono />
        <Cell k="Slice" v={st.slice ?? "—"} mono />
        <Cell k="Attempt" v={st.attempt != null ? `${st.attempt}${st.maxAttempts ? `/${st.maxAttempts}` : ""}` : "—"} mono />
        <Cell k="Health" v={st.health} />
        <Cell k="Cooldown" v={cooldownLeft != null && cooldownLeft > 0 ? duration(cooldownLeft) : "—"} mono tone={cooldownLeft && cooldownLeft > 0 ? "warn" : undefined} />
        <Cell k="Calls" v={num(st.callsThisSession)} mono />
        <Cell k="In role" v={roleSince ? duration(now - Date.parse(roleSince)) : "—"} mono />
      </span>
      <span className="strip__last">
        {last ? (
          <>
            <span className="mono muted">{clock(last.timestamp)}</span> {last.event}
            {eventDetail(last) ? <span className="muted"> · {eventDetail(last)}</span> : null}
          </>
        ) : (
          <span className="muted">No events yet</span>
        )}
      </span>
    </button>
  );
}

function Cell({ k, v, mono, tone }: { k: string; v: string; mono?: boolean; tone?: "warn" }) {
  return (
    <span className={`cell${tone ? ` tone-${tone}` : ""}`}>
      <span className="cell__k">{k}</span>
      <span className={`cell__v${mono ? " mono" : ""}`} title={v}>
        {v}
      </span>
    </span>
  );
}
