import type { ReactNode } from "react";
import type { Snapshot } from "../../shared/snapshot";
import type { ConnectionState } from "../lib/stream-client";
import { duration, hms, shortTask, waveLabel } from "../lib/format";

export type View = "LIVE" | "HISTORY" | "ALL";

interface Props {
  snapshot: Snapshot;
  connection: ConnectionState;
  now: number;
  view?: View;
  onView?: (v: View) => void;
  /** Control buttons (rendered by the caller so the bar stays presentational). */
  controls?: ReactNode;
}

export function TopBar({ snapshot: s, connection, now, view = "LIVE", onView, controls }: Props) {
  const running = s.supervisor.status === "RUNNING" || s.supervisor.status === "STARTING";
  const uptime = s.session.startedAt && running ? now - Date.parse(s.session.startedAt) : s.session.uptimeMs;
  const sourceTone = s.source.state === "ONLINE" ? "ok" : s.source.state === "DEGRADED" ? "warn" : "error";
  const live = connection === "open" && s.source.state !== "OFFLINE";
  return (
    <header className={`topbar${view === "HISTORY" ? " topbar--history" : ""}`}>
      <div className="wordmark">
        <span className="wordmark__kpss">KPSS-OS</span>
        <span className="wordmark__auto">AUTOPILOT</span>
      </div>

      {view === "HISTORY" ? (
        <span className="livepill livepill--history" role="status">
          HISTORY VIEW
        </span>
      ) : (
        <span className={`livepill${live ? " is-live" : ""}`} title={live ? "Streaming from the local bridge" : "Not streaming"}>
          <span className="livepill__dot" aria-hidden="true" />
          {live ? "LIVE" : connection === "connecting" ? "CONNECTING" : "RECONNECTING"}
        </span>
      )}

      <dl className="topbar__facts">
        <div className={`fact fact--status tone-${statusTone(s.supervisor.status)}`}>
          <dt>Status</dt>
          <dd>
            <span className="dot" aria-hidden="true" />
            {s.supervisor.status}
            {s.supervisor.phase && s.supervisor.phase !== s.supervisor.status ? <small> · {s.supervisor.phase}</small> : null}
          </dd>
        </div>
        <div className="fact fact--session">
          <dt>Session</dt>
          <dd className="mono" title={s.session.id ?? "no session"}>
            {s.session.id ?? "—"}
          </dd>
        </div>
        <div className="fact">
          <dt>Wave / Slice</dt>
          <dd className="mono">
            {waveLabel(s.work.wave)} / {s.work.slice ?? "—"}
          </dd>
        </div>
        <div className="fact">
          <dt>Task</dt>
          <dd className="mono" title={s.work.task ?? undefined}>
            {shortTask(s.work.task, s.work.slice)}
          </dd>
        </div>
        <div className="fact">
          <dt>Uptime</dt>
          <dd className="mono" title={uptime == null ? undefined : duration(uptime)}>
            {uptime == null ? "N/A" : hms(uptime)}
          </dd>
        </div>
      </dl>

      <div className="topbar__right">
      {onView ? (
        <div className="viewswitch" role="radiogroup" aria-label="View">
          <span className="viewswitch__label" aria-hidden="true">
            View
          </span>
          {(["LIVE", "HISTORY"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} className={`viewswitch__opt${view === v ? " is-on" : ""}`} onClick={() => onView(v)}>
              {v}
            </button>
          ))}
        </div>
      ) : null}

      {controls}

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
