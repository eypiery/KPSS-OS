// The optional control surface: CONTINUE, STATUS, GRACEFUL STOP. Every button maps to one canonical orchestrator
// CLI run by the bridge's allowlisted control plane; the orchestrator remains the only authority.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ControlAction, ControlResponse, ControlState } from "../../shared/control";
import type { Snapshot } from "../../shared/snapshot";
import { sendControl, type ControlBody } from "../lib/control-client";
import { clock, waveLabel } from "../lib/format";
import { OUTCOME_TR, STATUS_TR, controlFeedbackTr, reasonTr } from "../lib/tr";

export interface ControlFeedback {
  tone: "ok" | "warn" | "error";
  headline: string;
  message: string | null;
  at: number;
}

interface BarProps {
  control: ControlState | null;
  snapshot: Snapshot;
  onFeedback: (f: ControlFeedback) => void;
  onOpenStatus: () => void;
}

export function ControlBar({ control, snapshot, onFeedback, onOpenStatus }: BarProps) {
  const [confirm, setConfirm] = useState<"continue" | "stop" | null>(null);
  const [busy, setBusy] = useState<ControlAction | null>(null);

  if (!control) return null;
  if (control.mode === "off") {
    return (
      <div className="controls">
        <span className="controls__readonly" title="AGENT_OFFICE_CONTROL=off ile başlatıldı">
          SALT OKUNUR
        </span>
      </div>
    );
  }

  const send = async (action: ControlAction, body: ControlBody) => {
    setBusy(action);
    try {
      const r: ControlResponse = await sendControl(action, body);
      const tr = controlFeedbackTr(r);
      onFeedback({ tone: r.accepted ? "ok" : r.code === "ALREADY_RUNNING" || r.code === "STOP_ALREADY_REQUESTED" ? "warn" : "error", headline: tr.headline, message: tr.message, at: Date.now() });
    } catch {
      onFeedback({ tone: "error", headline: "KÖPRÜYE ULAŞILAMADI", message: "İstek yerel köprüye ulaşmadı.", at: Date.now() });
    } finally {
      setBusy(null);
    }
  };

  const a = control.actions;
  const stopping = !!control.inFlight.stop || !!snapshot.supervisor.stopRequested;
  const starting = !!control.inFlight.continue;
  const reading = !!control.inFlight.status;
  const demo = control.mode === "demo";

  return (
    <div className="controls" aria-label="Autopilot kontrolleri">
      {!control.available ? (
        <span className="controls__readonly" title={control.reason ?? undefined}>
          KONTROL KULLANILAMIYOR
        </span>
      ) : null}
      <button
        type="button"
        className="ctl ctl--continue"
        disabled={!a.continue.enabled || busy !== null || starting}
        title={a.continue.enabled ? `Çalıştırır: ${control.commands.continue}${demo ? " (demo: hiçbir şey çalıştırılmaz)" : ""}` : (reasonTr(a.continue.code, a.continue.reason) ?? undefined)}
        onClick={() => setConfirm("continue")}
      >
        <span className="ctl__glyph" aria-hidden="true">
          ▶
        </span>
        {starting ? "BAŞLIYOR…" : "DEVAM ET"}
      </button>
      <button
        type="button"
        className="ctl ctl--status"
        disabled={!a.status.enabled || busy !== null || reading}
        title={a.status.enabled ? `Çalıştırır: ${control.commands.status} (salt okunur)` : (reasonTr(a.status.code, a.status.reason) ?? undefined)}
        onClick={() => {
          onOpenStatus();
          void send("status", {});
        }}
      >
        {reading ? "OKUNUYOR…" : "DURUM"}
      </button>
      <button
        type="button"
        className={`ctl ctl--stop${stopping ? " is-stopping" : ""}`}
        disabled={!a.stop.enabled || busy !== null || stopping}
        title={a.stop.enabled ? `Çalıştırır: ${control.commands.stop}` : (reasonTr(a.stop.code, a.stop.reason) ?? undefined)}
        onClick={() => setConfirm("stop")}
      >
        <span className="ctl__glyph" aria-hidden="true">
          ■
        </span>
        {stopping ? "GÜVENLİ DURDURULUYOR…" : "DUR (GÜVENLİ)"}
      </button>

      {confirm === "continue" ? (
        <ContinueModal
          snapshot={snapshot}
          control={control}
          onCancel={() => setConfirm(null)}
          onConfirm={(ack) => {
            setConfirm(null);
            void send("continue", ack ? { confirm: true, acknowledgeBlocker: true } : { confirm: true });
          }}
        />
      ) : null}
      {confirm === "stop" ? (
        <StopModal
          snapshot={snapshot}
          control={control}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            void send("stop", { confirm: true });
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------------------- modals ---- */

function Modal({ title, tone, children, actions, onCancel }: { title: string; tone: "go" | "stop" | "info"; children: ReactNode; actions: ReactNode; onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    // Cancel is the default focus: a confirmation must never be one Enter away from running
    ref.current?.querySelector<HTMLButtonElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Tab" && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>("button, input, [href], [tabindex]:not([tabindex='-1'])")].filter((el) => !el.hasAttribute("disabled"));
        if (!f.length) return;
        const first = f[0]!;
        const last = f.at(-1)!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onCancel]);
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div ref={ref} className={`modal modal--${tone}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="modal-title" className="modal__title">
          {title}
        </h2>
        <div className="modal__body">{children}</div>
        <div className="modal__actions">{actions}</div>
      </div>
    </div>
  );
}

function Current({ snapshot: s }: { snapshot: Snapshot }) {
  const last = s.session.completedSlices.at(-1) ?? null;
  return (
    <dl className="modal__facts">
      <div>
        <dt>Wave</dt>
        <dd className="mono">{waveLabel(s.work.wave)}</dd>
      </div>
      <div>
        <dt>Son slice</dt>
        <dd className="mono">{last ?? "—"}</dd>
      </div>
      <div>
        <dt>Oturum</dt>
        <dd>{STATUS_TR[s.supervisor.status]}</dd>
      </div>
      <div className="modal__facts-wide">
        <dt>Sıradaki adım</dt>
        <dd>{s.nextAction?.text ?? s.nextExpectedAction ?? "—"}</dd>
      </div>
    </dl>
  );
}

export function ContinueModal({ snapshot, control, onCancel, onConfirm }: { snapshot: Snapshot; control: ControlState; onCancel: () => void; onConfirm: (ack: boolean) => void }) {
  const needsAck = control.actions.continue.code === "BLOCKER_NOT_ACKNOWLEDGED";
  const [ack, setAck] = useState(false);
  const demo = control.mode === "demo";
  return (
    <Modal
      title="Otonom geliştirme başlatılsın mı?"
      tone="go"
      onCancel={onCancel}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={onCancel}>
            Vazgeç
          </button>
          <button type="button" className="btn btn--go" disabled={needsAck && !ack} onClick={() => onConfirm(needsAck)}>
            Başlat
          </button>
        </>
      }
    >
      <p className="modal__lead">Şu an:</p>
      <Current snapshot={snapshot} />
      {needsAck && snapshot.blocker ? (
        <div className="modal__warn">
          <strong>Son oturum BLOCKED.</strong> {snapshot.blocker.reason}
          <label className="modal__check">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> Bu engelin gerektirdiği insan kararını verdim
          </label>
        </div>
      ) : null}
      <p className="modal__cmd">
        Çalıştırır: <code>{control.commands.continue}</code>
        {demo ? <strong className="modal__demo"> DEMO — hiçbir şey çalıştırılmaz</strong> : null}
      </p>
      <p className="muted small">Buradan sonra her şeye supervisor karar verir; kendi yetki korumaları geçerli kalır. DUR (GÜVENLİ) ya da “dur” onu durdurur.</p>
    </Modal>
  );
}

export function StopModal({ snapshot, control, onCancel, onConfirm }: { snapshot: Snapshot; control: ControlState; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Modal
      title="Güvenli durdurma istensin mi?"
      tone="stop"
      onCancel={onCancel}
      actions={
        <>
          <button type="button" className="btn" data-autofocus onClick={onCancel}>
            Vazgeç
          </button>
          <button type="button" className="btn btn--stop" onClick={onConfirm}>
            Güvenle durdur
          </button>
        </>
      }
    >
      <p className="modal__lead">Mevcut görevin güvenli bir noktaya ulaşmasına izin verilir.</p>
      <Current snapshot={snapshot} />
      <p className="modal__cmd">
        Çalıştırır: <code>{control.commands.stop}</code>
        {control.mode === "demo" ? <strong className="modal__demo"> DEMO — hiçbir şey çalıştırılmaz</strong> : null}
      </p>
      <p className="muted small">Yeni iş alınmaz; uçuştaki iş biter ya da orkestratör onu kuyruğa geri koyar. Hiçbir süreç öldürülmez. CLI güvenli nokta için en çok 15 dakika bekler.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------------------------- status sheet ---- */

export function StatusSheet({ control, onClose }: { control: ControlState | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const last = control?.last.status ?? null;
  const running = !!control?.inFlight.status;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer drawer--status" role="dialog" aria-modal="true" aria-labelledby="status-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer__head">
          <h2 id="status-title">DURUM</h2>
          <button ref={closeRef} type="button" className="drawer__close" onClick={onClose}>
            Kapat
          </button>
        </header>
        <p className="muted small">
          <code>{control?.commands.status ?? "npm run agents:status"}</code> çıktısı — salt okunur{last?.demo ? "; DEMO: hiçbir şey çalıştırılmadı" : ""}. CLI çıktısı orkestratörün kendi dilindedir (İngilizce).
        </p>
        {running ? <p className="status__running">Çalışıyor…</p> : null}
        {last ? (
          <>
            <p className="small mono muted">
              {clock(last.startedAt)} → {clock(last.finishedAt)} · çıkış {last.exitCode ?? "—"} · {last.outcome ? OUTCOME_TR[last.outcome] : "—"}
            </p>
            <pre className="status__out">{last.output || "(çıktı yok)"}</pre>
          </>
        ) : !running ? (
          <p className="muted">Henüz durum okunmadı.</p>
        ) : null}
      </aside>
    </div>
  );
}
