import { useCallback, useEffect, useMemo, useState } from "react";
import type { OfficeEvent } from "../shared/events";
import type { ControlState } from "../shared/control";
import type { Snapshot } from "../shared/snapshot";
import { scopeContext, splitByScope } from "../shared/scope";
import { StreamClient, type ConnectionState, type StreamState } from "./lib/stream-client";
import { TopBar, type View } from "./components/TopBar";
import { PixelOffice } from "./components/PixelOffice";
import { OpsPanel } from "./components/OpsPanel";
import { EventStream } from "./components/EventStream";
import { MessageFeed } from "./components/MessageFeed";
import { AgentDrawer } from "./components/AgentDrawer";
import { BlockerBanner, HistoryBanner, SourceBanner, StopBanner } from "./components/Banners";
import { ControlBar, StatusSheet, type ControlFeedback } from "./components/Controls";
import type { ScopeFilter } from "./lib/timeline";

function useOfficeStream(): StreamState {
  const [state, setState] = useState<StreamState>({ snapshot: null, events: [], control: null, connection: "connecting", malformed: 0, reconnects: 0 });
  useEffect(() => {
    const client = new StreamClient({ url: "/api/stream", create: (u) => new EventSource(u), onChange: setState });
    client.connect();
    return () => client.close();
  }, []);
  return state;
}

function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const VIEW_KEY = "agent-office:view";
const LOWER_KEY = "agent-office:lower";
type Lower = "messages" | "events";
function readLower(): Lower {
  try {
    return window.localStorage.getItem(LOWER_KEY) === "events" ? "events" : "messages";
  } catch {
    return "messages";
  }
}
function readView(): View {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === "HISTORY" || v === "ALL" ? v : "LIVE";
  } catch {
    return "LIVE";
  }
}

export function App() {
  const { snapshot, events, control, connection } = useOfficeStream();
  if (!snapshot) {
    return (
      <main className="boot">
        <p className="boot__title">KPSS-OS AUTOPILOT</p>
        <p className="muted">{connection === "reconnecting" ? "Yerel köprü yanıt vermiyor — yeniden deneniyor." : "Yerel köprüye bağlanılıyor…"}</p>
      </main>
    );
  }
  return <Office snapshot={snapshot} events={events} control={control} connection={connection} />;
}

interface OfficeProps {
  snapshot: Snapshot;
  events: OfficeEvent[];
  connection: ConnectionState;
  control?: ControlState | null;
  initialNow?: number;
  initialView?: View;
}

export function Office({ snapshot, events, connection, control = null, initialNow, initialView }: OfficeProps) {
  /** The selected actor: "manager", a worker instance (gemini#2) or a provider. */
  const [selected, setSelected] = useState<string | null>(null);
  const [lower, setLowerState] = useState<Lower>(() => (typeof window === "undefined" ? "messages" : readLower()));
  const setLower = useCallback((l: Lower) => {
    setLowerState(l);
    try {
      window.localStorage.setItem(LOWER_KEY, l);
    } catch {
      /* a per-viewer convenience only */
    }
  }, []);
  const [view, setViewState] = useState<View>(() => initialView ?? (typeof window === "undefined" ? "LIVE" : readView()));
  const [statusOpen, setStatusOpen] = useState(false);
  const [feedback, setFeedback] = useState<ControlFeedback | null>(null);
  const ticking = useNow();
  const now = initialNow ?? ticking;
  const close = useCallback(() => setSelected(null), []);
  const closeStatus = useCallback(() => setStatusOpen(false), []);
  const setView = useCallback((v: View) => {
    setViewState(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* a per-viewer convenience only */
    }
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(null), 7000);
    return () => clearTimeout(id);
  }, [feedback]);

  // the scope boundary only changes with the session, not with every snapshot
  const sc = scopeContext(snapshot);
  const scopeCtx = useMemo(() => sc, [sc.sessionId, sc.startedAt, sc.stoppedAt, sc.running]); // eslint-disable-line react-hooks/exhaustive-deps
  const split = useMemo(() => splitByScope(events, scopeCtx), [events, scopeCtx]);
  const historyCount = split.history.length;
  // the team conversation follows the view: LIVE shows the current session's messages only
  const liveEvents = split.live;
  const audit = control?.audit ?? [];

  return (
    <div className={`app mode-${snapshot.source.mode} view-${view.toLowerCase()}`}>
      <TopBar
        snapshot={snapshot}
        connection={connection}
        now={now}
        view={view}
        onView={setView}
        controls={<ControlBar control={control} snapshot={snapshot} onFeedback={setFeedback} onOpenStatus={() => setStatusOpen(true)} />}
      />
      <div className="banners">
        <SourceBanner snapshot={snapshot} />
        <BlockerBanner snapshot={snapshot} now={now} onSelectProvider={setSelected} />
        <StopBanner snapshot={snapshot} control={control} />
        <HistoryBanner snapshot={snapshot} view={view} historyCount={historyCount} />
        {feedback ? (
          <div className={`banner banner--feedback tone-${feedback.tone}`} role="status" aria-live="polite">
            <strong>{feedback.headline}</strong>
            {feedback.message ? ` — ${feedback.message}` : ""}
            <button type="button" className="banner__dismiss" onClick={() => setFeedback(null)} aria-label="Kapat">
              ×
            </button>
          </div>
        ) : null}
      </div>
      <main className="stage">
        <PixelOffice snapshot={snapshot} events={events} selected={selected} onSelect={setSelected} stopInFlight={!!control?.inFlight.stop} />
        <OpsPanel snapshot={snapshot} events={events} now={now} onSelect={setSelected} />
      </main>
      <div className={`lower lower--${lower}`}>
        <div className="lower__tabs" role="tablist" aria-label="Alt panel">
          <button type="button" role="tab" aria-selected={lower === "messages"} className={`filter${lower === "messages" ? " is-on" : ""}`} onClick={() => setLower("messages")}>
            EKİP YAZIŞMASI
          </button>
          <button type="button" role="tab" aria-selected={lower === "events"} className={`filter${lower === "events" ? " is-on" : ""}`} onClick={() => setLower("events")}>
            OLAY AKIŞI
          </button>
        </div>
        <MessageFeed className="lower__msgs" snapshot={snapshot} events={view === "HISTORY" ? events : liveEvents} onSelect={setSelected} />
        <EventStream className="lower__events" events={events} audit={audit} scopeCtx={scopeCtx} scope={view as ScopeFilter} onScope={(s) => setView(s)} />
      </div>
      {selected ? <AgentDrawer actor={selected} snapshot={snapshot} events={events} now={now} onClose={close} scopeCtx={scopeCtx} /> : null}
      {statusOpen ? <StatusSheet control={control} onClose={closeStatus} /> : null}
    </div>
  );
}
