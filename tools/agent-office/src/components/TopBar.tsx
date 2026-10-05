import type { Snapshot } from "../../shared/snapshot";
import type { ConnectionState } from "../lib/stream-client";
import { duration } from "../lib/format";

interface Props {
  snapshot: Snapshot;
  connection: ConnectionState;
  now: number;
}

export function TopBar({ snapshot: s, connection, now }: Props) {
  const uptime = s.session.startedAt && s.supervisor.status === "RUNNING" ? now - Date.parse(s.session.startedAt) : s.session.uptimeMs;
  const sourceTone = s.source.state === "ONLINE" ? "ok" : s.source.state === "DEGRADED" ? "warn" : "error";
  return (
    <header className="topbar">
      <div className="wordmark">
        <span className="wordmark__kpss">KPSS-OS</span>
        <span className="wordmark__auto">AUTOPILOT</span>
      </div>
      <dl className="topbar__facts">
        <div className={`fact fact--status tone-${statusTone(s.supervisor.status)}`}>
          <dt>Session</dt>
          <dd>
            <span className="dot" aria-hidden="true" />
            {s.supervisor.status}
            {s.supervisor.phase && s.supervisor.phase !== s.supervisor.status ? <small> · {s.supervisor.phase}</small> : null}
          </dd>
        </div>
        <div className="fact">
          <dt>Wave</dt>
          <dd>{s.work.wave ?? "—"}</dd>
        </div>
        <div className="fact">
          <dt>Slice</dt>
          <dd>{s.work.slice ?? "—"}</dd>
        </div>
        <div className="fact">
          <dt>Task</dt>
          <dd>{s.work.task ?? "—"}</dd>
        </div>
        <div className="fact">
          <dt>Uptime</dt>
          <dd>{uptime == null ? "N/A" : duration(uptime)}</dd>
        </div>
      </dl>
      <div className="topbar__source">
        {s.source.mode === "demo" ? (
          <span className="badge badge--demo" title="Scripted demo story — not a real orchestrator">
            DEMO DATA
          </span>
        ) : (
          <span className={`badge badge--${sourceTone}`} title={s.source.diagnostics.join("\n") || "Reading the local orchestrator"}>
            {s.source.state === "OFFLINE" ? "SOURCE OFFLINE" : `LOCAL · ${s.source.state}`}
          </span>
        )}
        <span className={`conn conn--${connection}`} title="Connection to the local bridge">
          {connection === "open" ? "live" : connection === "connecting" ? "connecting…" : "reconnecting…"}
        </span>
      </div>
    </header>
  );
}

export function statusTone(status: Snapshot["supervisor"]["status"]): "ok" | "warn" | "error" | "neutral" {
  if (status === "RUNNING" || status === "STARTING") return "ok";
  if (status === "BLOCKED") return "error";
  if (status === "PAUSED" || status === "STOPPED") return "warn";
  return "neutral";
}
