import type { OfficeEvent, ProviderId } from "../../shared/events";
import type { ProviderState, Snapshot } from "../../shared/snapshot";
import { deriveTeam } from "../../shared/team";
import { NA, num, shortSha } from "../lib/format";
import { NEXT_KIND_TR } from "../lib/tr";
import { GovernorPanel } from "./GovernorPanel";
import { ManagerCard, WorkerPools } from "./TeamPanel";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  now: number;
  /** An actor id: "manager", a worker instance (gemini#2) or a provider. */
  onSelect: (id: string) => void;
}

export function OpsPanel({ snapshot: s, events, now, onSelect }: Props) {
  const handoff = s.handoffs.at(-1) ?? null;
  const next = s.nextAction ?? (s.nextExpectedAction ? { kind: "PIPELINE" as const, text: s.nextExpectedAction } : null);
  const team = deriveTeam(s, events, now);
  return (
    <section className="ops" aria-label="Komuta paneli">
      <div className={`next next--${(next?.kind ?? "IDLE").toLowerCase()}`}>
        <span className="label">Sıradaki adım</span>
        {next ? <span className="next__kind">{NEXT_KIND_TR[next.kind]}</span> : null}
        <span className="next__text">{next?.text ?? "Sıradaki adıma dair kanıt yok"}</span>
      </div>

      <ManagerCard m={team.manager} onSelect={onSelect} now={now} />
      <WorkerPools team={team} onSelect={onSelect} now={now} />
      <GovernorPanel gov={s.governor} now={now} />

      <div className="ops__grid">
        <div className="gauge-block">
          <h3 className="label">Kuyruk</h3>
          {s.queue ? (
            <dl className="queue">
              <Count k="Hazır" v={s.queue.ready} />
              <Count k="Çalışan" v={s.queue.running} tone="work" />
              <Count k="Biten" v={s.queue.done} tone="ok" />
              <Count k="Blocked" v={s.queue.blocked} tone={s.queue.blocked ? "error" : undefined} />
            </dl>
          ) : (
            <p className="muted">{NA}</p>
          )}
          {s.queue && (s.queue.pending || s.queue.failed) ? (
            <p className="muted small">
              bekleyen {s.queue.pending} · başarısız {s.queue.failed} · toplam {s.queue.total}
            </p>
          ) : null}
        </div>
        <div className="gauge-block">
          <h3 className="label">Metrikler</h3>
          <dl className="queue">
            <Count k="Retry" v={s.metrics.retries} tone={s.metrics.retries ? "warn" : undefined} />
            <Count k="Escalation" v={s.metrics.escalations} tone={s.metrics.escalations ? "warn" : undefined} />
            <Count k="Commit" v={s.metrics.commits} tone="ok" />
          </dl>
        </div>
        <div className="gauge-block gauge-block--wide">
          <h3 className="label">Git</h3>
          <dl className="kv">
            <dt>Son commit</dt>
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
          <h3 className="label">Son handoff</h3>
          {handoff ? (
            <button type="button" className="handoff-row" onClick={() => onSelect(handoff.provider)}>
              <span className="mono">{handoff.taskId}</span>
              <span className={`who--${handoff.provider}`}>{handoff.provider.toUpperCase()}</span>
              <span>{handoff.status}</span>
              <span className="muted">
                {handoff.changedFiles.length} dosya · {handoff.tests.filter((t) => t.status === "pass").length}/{handoff.tests.length} kontrol geçti
                {handoff.commit ? ` · ${handoff.commit.slice(0, 7)}` : ""}
              </span>
            </button>
          ) : (
            <p className="muted small">Handoff yok — henüz deneme kaydı yok.</p>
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
