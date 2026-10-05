import { useState } from "react";
import type { ControlState } from "../../shared/control";
import type { Snapshot } from "../../shared/snapshot";
import { clock, humanize, since, waveLabel } from "../lib/format";
import type { View } from "./TopBar";

/** Source problems first: nothing below is live when the source is offline. */
export function SourceBanner({ snapshot: s }: { snapshot: Snapshot }) {
  if (s.source.state === "OFFLINE") {
    return (
      <div className="banner banner--offline" role="status">
        <strong>SOURCE OFFLINE</strong> — {s.source.diagnostics.join(" · ") || "the orchestration root could not be read"}. Nothing below is live.
      </div>
    );
  }
  if (s.source.mode === "local" && s.source.diagnostics.length) {
    return (
      <div className="banner banner--degraded" role="status">
        {s.source.diagnostics.join(" · ")}
      </div>
    );
  }
  return null;
}

/** BLOCKED as an incident, not a footnote: what, where, since when, and the human decision it needs. */
export function BlockerBanner({ snapshot: s, now, onSelectProvider }: { snapshot: Snapshot; now: number; onSelectProvider?: (p: NonNullable<NonNullable<Snapshot["blocker"]>["provider"]>) => void }) {
  const b = s.blocker;
  if (!b) return null;
  const where = [b.wave != null ? waveLabel(b.wave) : null, b.slice ?? null].filter(Boolean).join(" / ");
  const sessionBlocked = s.supervisor.status === "BLOCKED";
  return (
    <section className="banner banner--blocked" role="alert" aria-label="Blocker">
      <div className="blocked__mark">
        <span className="blocked__word">BLOCKED</span>
        {where ? <span className="blocked__where mono">{where}</span> : null}
      </div>
      <div className="blocked__body">
        <p className="blocked__reason">{b.reason}</p>
        <dl className="blocked__facts">
          {b.category ? (
            <div>
              <dt>Category</dt>
              <dd className="mono">{b.category}</dd>
            </div>
          ) : null}
          {b.tasks.length ? (
            <div>
              <dt>Task</dt>
              <dd className="mono">{b.tasks.join(", ")}</dd>
            </div>
          ) : null}
          {b.provider ? (
            <div>
              <dt>Provider</dt>
              <dd>
                {onSelectProvider ? (
                  <button type="button" className="linklike" onClick={() => onSelectProvider(b.provider!)}>
                    {b.provider.toUpperCase()}
                  </button>
                ) : (
                  b.provider.toUpperCase()
                )}
              </dd>
            </div>
          ) : null}
          {b.at ? (
            <div>
              <dt>Since</dt>
              <dd className="mono">
                {clock(b.at)} <span className="muted">({since(b.at, now)})</span>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Scope</dt>
            <dd>{sessionBlocked ? "session halted" : "task blocked in the queue"}</dd>
          </div>
        </dl>
        <p className="blocked__next">
          <span className="label">Recommended next action</span> {b.humanDecision ?? (sessionBlocked ? "Decide the blocker, then continue (\"devam et\")." : "Decide, then unblock the task from the CLI (agents:unblock).")}
        </p>
      </div>
    </section>
  );
}

/** Graceful stop progress, then the CLI's own verdict. */
export function StopBanner({ snapshot: s, control }: { snapshot: Snapshot; control: ControlState | null }) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  const inFlight = control?.inFlight.stop ?? null;
  if (inFlight || (s.supervisor.stopRequested && (s.supervisor.status === "RUNNING" || s.supervisor.status === "STARTING" || s.supervisor.runnerAlive))) {
    return (
      <div className="banner banner--stopping" role="status">
        <strong>STOPPING SAFELY…</strong> The current step reaches a safe point; nothing new is claimed.
        {inFlight ? <span className="muted"> · {control?.commands.stop} running since {clock(inFlight)}</span> : null}
      </div>
    );
  }
  const last = control?.last.stop;
  if (!last?.finishedAt || dismissed === last.finishedAt) return null;
  const continuedSince = control?.last.continue?.startedAt && control.last.continue.startedAt > last.finishedAt;
  if (continuedSince || Date.now() - Date.parse(last.finishedAt) > 30 * 60_000) return null;
  const safe = last.outcome === "SAFE_FOR_HUMAN_TAKEOVER";
  return (
    <div className={`banner ${safe ? "banner--safe" : "banner--stopping"}`} role="status">
      <strong>{safe ? "SAFE FOR HUMAN TAKEOVER" : last.outcome === "NOT_YET_SAFE" ? "NOT YET SAFE" : last.outcome === "STILL_WINDING_DOWN" ? "STILL WINDING DOWN" : "STOP FINISHED"}</strong>
      {safe ? " — no runner, no supervisor, no task in flight, no live lease." : " — see STATUS for what is still active."}
      <span className="muted">
        {" "}
        · {clock(last.finishedAt)}
        {last.demo ? " · DEMO" : ""}
      </span>
      <button type="button" className="banner__dismiss" onClick={() => setDismissed(last.finishedAt)} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}

/** HISTORY VIEW must be unmistakable: past records, while everything else shows the present. */
export function HistoryBanner({ snapshot: s, view, historyCount }: { snapshot: Snapshot; view: View; historyCount: number }) {
  if (view !== "HISTORY") return null;
  const d = s.history?.lastDryRun ?? null;
  return (
    <div className="banner banner--history" role="status">
      <strong>HISTORY VIEW</strong> — {historyCount} record(s) from earlier sessions, dry runs and out-of-session work. The office, crew and top bar still show the current state.
      {d ? (
        <span className="history__dry">
          {" "}
          Last dry run <span className="mono">{clock(d.at)}</span>: {waveLabel(d.wave)}
          {d.proposedSlice ? <span className="mono"> · {d.proposedSlice}</span> : null} · {d.outcome ? humanize(d.outcome) : "—"}
          {d.haltCategory ? <span className="mono"> · {d.haltCategory}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
