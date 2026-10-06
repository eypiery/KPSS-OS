import { useState } from "react";
import type { ControlState } from "../../shared/control";
import type { Snapshot } from "../../shared/snapshot";
import { managerProviderOf } from "../../shared/team";
import { clock, humanize, since, waveLabel } from "../lib/format";
import type { View } from "./TopBar";

/** Source problems first: nothing below is live when the source is offline. */
export function SourceBanner({ snapshot: s }: { snapshot: Snapshot }) {
  if (s.source.state === "OFFLINE") {
    return (
      <div className="banner banner--offline" role="status">
        <strong>KAYNAK ÇEVRİMDIŞI</strong> — {s.source.diagnostics.join(" · ") || "orkestrasyon kökü okunamadı"}. Aşağıdakilerin hiçbiri canlı değil.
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
export function BlockerBanner({ snapshot: s, now, onSelectProvider }: { snapshot: Snapshot; now: number; onSelectProvider?: (id: string) => void }) {
  const b = s.blocker;
  if (!b) return null;
  // a slice-level BLOCK by the Manager's provider is the Claude Manager's own verdict
  const byManager = !!b.provider && b.provider === managerProviderOf(s) && !b.tasks.length;
  const who = byManager ? "CLAUDE MANAGER" : (b.provider ?? "").toUpperCase();
  const where = [b.wave != null ? waveLabel(b.wave) : null, b.slice ?? null].filter(Boolean).join(" / ");
  const sessionBlocked = s.supervisor.status === "BLOCKED";
  return (
    <section className="banner banner--blocked" role="alert" aria-label="Engel">
      <div className="blocked__mark">
        <span className="blocked__word">BLOCKED</span>
        {where ? <span className="blocked__where mono">{where}</span> : null}
      </div>
      <div className="blocked__body">
        <p className="blocked__reason">{b.reason}</p>
        <dl className="blocked__facts">
          {b.category ? (
            <div>
              <dt>Kategori</dt>
              <dd className="mono">{b.category}</dd>
            </div>
          ) : null}
          {b.tasks.length ? (
            <div>
              <dt>Görev</dt>
              <dd className="mono">{b.tasks.join(", ")}</dd>
            </div>
          ) : null}
          {b.provider ? (
            <div>
              <dt>Kimde</dt>
              <dd>
                {onSelectProvider ? (
                  <button type="button" className="linklike" onClick={() => onSelectProvider(byManager ? "manager" : b.provider!)}>
                    {who}
                  </button>
                ) : (
                  who
                )}
              </dd>
            </div>
          ) : null}
          {b.at ? (
            <div>
              <dt>Başlangıç</dt>
              <dd className="mono">
                {clock(b.at)} <span className="muted">({since(b.at, now)})</span>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Kapsam</dt>
            <dd>{sessionBlocked ? "oturum durdu" : "kuyrukta görev BLOCKED"}</dd>
          </div>
        </dl>
        <p className="blocked__next">
          <span className="label">Önerilen sonraki adım</span> {b.humanDecision ?? (sessionBlocked ? "Engele karar verin, sonra sürdürün (\"devam et\")." : "Karar verin, sonra görevi CLI'dan açın (agents:unblock).")}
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
        <strong>GÜVENLİ DURDURULUYOR…</strong> Mevcut adım güvenli bir noktaya ulaşıyor; yeni iş alınmıyor.
        {inFlight ? <span className="muted"> · {control?.commands.stop} {clock(inFlight)}'den beri çalışıyor</span> : null}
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
      <strong>{safe ? "SAFE FOR HUMAN TAKEOVER" : last.outcome === "NOT_YET_SAFE" ? "HENÜZ GÜVENLİ DEĞİL" : last.outcome === "STILL_WINDING_DOWN" ? "HÂLÂ KAPANIYOR" : "DURDURMA BİTTİ"}</strong>
      {safe ? " — insan devralabilir: runner yok, supervisor yok, uçuşta görev yok, canlı lease yok." : " — hâlâ neyin aktif olduğunu DURUM'da görün."}
      <span className="muted">
        {" "}
        · {clock(last.finishedAt)}
        {last.demo ? " · DEMO" : ""}
      </span>
      <button type="button" className="banner__dismiss" onClick={() => setDismissed(last.finishedAt)} aria-label="Kapat">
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
      <strong>GEÇMİŞ GÖRÜNÜMÜ</strong> — önceki oturumlardan, dry run'lardan ve oturum dışı işlerden {historyCount} kayıt. Ofis, ekip ve üst bar hâlâ güncel durumu gösterir.
      {d ? (
        <span className="history__dry">
          {" "}
          Son dry run <span className="mono">{clock(d.at)}</span>: {waveLabel(d.wave)}
          {d.proposedSlice ? <span className="mono"> · {d.proposedSlice}</span> : null} · {d.outcome ? humanize(d.outcome) : "—"}
          {d.haltCategory ? <span className="mono"> · {d.haltCategory}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
