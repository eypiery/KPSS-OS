import { PROVIDERS, type OfficeEvent, type ProviderId } from "../../shared/events";
import { PROVIDER_TITLES, type ProviderState, type Snapshot } from "../../shared/snapshot";
import { NA, clock, duration, eventDetail, num, shortSha } from "../lib/format";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  onSelect: (p: ProviderId) => void;
}

export function OpsPanel({ snapshot: s, events, now, onSelect }: Props) {
  return (
    <section className="ops" aria-label="Operations">
      <h2 className="ops__heading">Crew</h2>
      <ol className="strips">
        {PROVIDERS.map((p) => (
          <li key={p}>
            <ProviderStrip id={p} state={s.providers[p]} last={lastEventFor(events, p)} now={now} onSelect={onSelect} />
          </li>
        ))}
      </ol>

      {s.blocker ? (
        <div className="blocker" role="alert">
          <div className="blocker__head">
            <span className="blocker__sign" aria-hidden="true">!</span>
            Blocked{s.blocker.category ? <small> · {s.blocker.category}</small> : null}
          </div>
          <p className="blocker__reason">{s.blocker.reason}</p>
          {s.blocker.humanDecision ? <p className="blocker__decision">{s.blocker.humanDecision}</p> : null}
          {s.blocker.tasks.length ? <p className="blocker__tasks">{s.blocker.tasks.join(", ")}</p> : null}
        </div>
      ) : null}

      <div className="next">
        <span className="label">Next expected</span>
        <span className="next__text">{s.nextExpectedAction ?? "Nothing scheduled"}</span>
      </div>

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

function ProviderStrip({ id, state: st, last, now, onSelect }: { id: ProviderId; state: ProviderState; last: OfficeEvent | null; now: number; onSelect: (p: ProviderId) => void }) {
  const cooldownLeft = st.cooldownUntil ? Date.parse(st.cooldownUntil) - now : null;
  const activityTone =
    st.activity === "BLOCKED" ? "error" : st.activity === "RETRYING" || st.activity === "COOLDOWN" ? "warn" : st.activity === "DONE" ? "ok" : st.activity === "IDLE" ? "neutral" : "work";
  return (
    <button type="button" className={`strip strip--${id}`} onClick={() => onSelect(id)} aria-label={`${id} details`}>
      <span className="strip__tab" aria-hidden="true" />
      <span className="strip__who">
        <span className="strip__name">{id.toUpperCase()}</span>
        <span className="strip__title">{PROVIDER_TITLES[id]}</span>
      </span>
      <span className={`strip__activity tone-${activityTone}`}>
        {st.activity === "IMPLEMENTING" ? "IMPLEMENTING" : st.activity}
        {st.takeover ? <em className="takeover">TAKEOVER</em> : null}
      </span>
      <span className="strip__cells">
        <Cell k="Role" v={st.role ? st.role.replace("_", " ") : "—"} />
        <Cell k="Task" v={st.task ?? "—"} mono />
        <Cell k="Attempt" v={st.attempt != null ? `${st.attempt}${st.maxAttempts ? `/${st.maxAttempts}` : ""}` : "—"} mono />
        <Cell k="Health" v={st.health} />
        <Cell k="Cooldown" v={cooldownLeft != null && cooldownLeft > 0 ? duration(cooldownLeft) : "—"} mono tone={cooldownLeft && cooldownLeft > 0 ? "warn" : undefined} />
        <Cell k="Calls" v={num(st.callsThisSession)} mono />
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
      <span className={`cell__v${mono ? " mono" : ""}`}>{v}</span>
    </span>
  );
}
