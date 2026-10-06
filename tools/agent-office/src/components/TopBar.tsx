import type { ReactNode } from "react";
import type { Snapshot } from "../../shared/snapshot";
import type { ConnectionState } from "../lib/stream-client";
import { duration, hms, shortTask, waveLabel } from "../lib/format";
import { STATUS_TR } from "../lib/tr";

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
          GEÇMİŞ GÖRÜNÜMÜ
        </span>
      ) : (
        <span className={`livepill${live ? " is-live" : ""}`} title={live ? "Yerel köprüden canlı akış" : "Akış yok"}>
          <span className="livepill__dot" aria-hidden="true" />
          {live ? "CANLI" : connection === "connecting" ? "BAĞLANIYOR" : "YENİDEN BAĞLANIYOR"}
        </span>
      )}

      <dl className="topbar__facts">
        <div className={`fact fact--status tone-${statusTone(s.supervisor.status)}`}>
          <dt>Durum</dt>
          <dd>
            <span className="dot" aria-hidden="true" />
            {STATUS_TR[s.supervisor.status]}
            {s.supervisor.phase && s.supervisor.phase !== s.supervisor.status ? <small> · {s.supervisor.phase}</small> : null}
          </dd>
        </div>
        <div className="fact fact--session">
          <dt>Oturum</dt>
          <dd className="mono" title={s.session.id ?? "oturum yok"}>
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
          <dt>Görev</dt>
          <dd className="mono" title={s.work.task ?? undefined}>
            {shortTask(s.work.task, s.work.slice)}
          </dd>
        </div>
        <div className="fact">
          <dt>Süre</dt>
          <dd className="mono" title={uptime == null ? undefined : duration(uptime)}>
            {uptime == null ? "N/A" : hms(uptime)}
          </dd>
        </div>
      </dl>

      <div className="topbar__right">
      {onView ? (
        <div className="viewswitch" role="radiogroup" aria-label="Görünüm">
          <span className="viewswitch__label" aria-hidden="true">
            Görünüm
          </span>
          {(["LIVE", "HISTORY"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} className={`viewswitch__opt${view === v ? " is-on" : ""}`} onClick={() => onView(v)}>
              {v === "LIVE" ? "CANLI" : "GEÇMİŞ"}
            </button>
          ))}
        </div>
      ) : null}

      {controls}

      <div className="topbar__source">
        {s.source.mode === "demo" ? (
          <span className="badge badge--demo" title="Senaryolu demo — gerçek bir orkestratör değil">
            DEMO DATA
          </span>
        ) : (
          <span className={`badge badge--${sourceTone}`} title={s.source.diagnostics.join("\n") || "Yerel orkestratör okunuyor"}>
            {s.source.state === "OFFLINE" ? "KAYNAK ÇEVRİMDIŞI" : `LOCAL · ${s.source.state === "ONLINE" ? "ÇEVRİMİÇİ" : "KISMİ"}`}
          </span>
        )}
        <span className={`conn conn--${connection}`} title="Yerel köprü bağlantısı">
          {connection === "open" ? "bağlı" : connection === "connecting" ? "bağlanıyor…" : "yeniden bağlanıyor…"}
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
