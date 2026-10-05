import { useCallback, useEffect, useState } from "react";
import type { OfficeEvent, ProviderId } from "../shared/events";
import type { Snapshot } from "../shared/snapshot";
import { StreamClient, type ConnectionState, type StreamState } from "./lib/stream-client";
import { TopBar } from "./components/TopBar";
import { PixelOffice } from "./components/PixelOffice";
import { OpsPanel } from "./components/OpsPanel";
import { EventStream } from "./components/EventStream";
import { AgentDrawer } from "./components/AgentDrawer";

function useOfficeStream(): StreamState {
  const [state, setState] = useState<StreamState>({ snapshot: null, events: [], connection: "connecting", malformed: 0, reconnects: 0 });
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

export function App() {
  const { snapshot, events, connection } = useOfficeStream();
  if (!snapshot) {
    return (
      <main className="boot">
        <p className="boot__title">KPSS-OS AUTOPILOT</p>
        <p className="muted">{connection === "reconnecting" ? "The local bridge is not answering — retrying." : "Connecting to the local bridge…"}</p>
      </main>
    );
  }
  return <Office snapshot={snapshot} events={events} connection={connection} />;
}

export function Office({ snapshot, events, connection, initialNow }: { snapshot: Snapshot; events: OfficeEvent[]; connection: ConnectionState; initialNow?: number }) {
  const [selected, setSelected] = useState<ProviderId | null>(null);
  const ticking = useNow();
  const now = initialNow ?? ticking;
  const close = useCallback(() => setSelected(null), []);
  return (
    <div className={`app mode-${snapshot.source.mode}`}>
      <TopBar snapshot={snapshot} connection={connection} now={now} />
      {snapshot.source.state === "OFFLINE" ? (
        <div className="offline" role="status">
          <strong>SOURCE OFFLINE</strong> — {snapshot.source.diagnostics.join(" · ") || "the orchestration root could not be read"}. Nothing below is live.
        </div>
      ) : snapshot.source.mode === "local" && snapshot.source.diagnostics.length ? (
        <div className="degraded" role="status">
          {snapshot.source.diagnostics.join(" · ")}
        </div>
      ) : null}
      <main className="stage">
        <PixelOffice snapshot={snapshot} events={events} selected={selected} onSelect={setSelected} />
        <OpsPanel snapshot={snapshot} events={events} now={now} onSelect={setSelected} />
      </main>
      <EventStream events={events} />
      {selected ? <AgentDrawer provider={selected} snapshot={snapshot} events={events} now={now} onClose={close} /> : null}
    </div>
  );
}
