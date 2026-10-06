import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Office } from "../src/App";
import { AgentDrawer } from "../src/components/AgentDrawer";
import { DemoAdapter } from "../server/adapters/demo";
import { emptySnapshot } from "../shared/snapshot";

function demoState(ticks: number) {
  const a = new DemoAdapter({ schedule: () => setTimeout(() => {}, 1e9) });
  for (let i = 0; i < ticks; i++) a.tick();
  return { snapshot: a.getSnapshot(), events: a.getEventsSince(null).events };
}

describe("UI basic render", () => {
  it("renders the office, the three employees, the dashboard and the event stream", () => {
    const { snapshot, events } = demoState(20);
    const html = renderToStaticMarkup(<Office snapshot={snapshot} events={events} connection="open" initialNow={Date.now()} />);
    expect(html).toContain("KPSS-OS");
    expect(html).toContain("AUTOPILOT");
    expect(html).toContain("DEMO DATA");
    for (const p of ["CLAUDE", "GEMINI", "CODEX", "CLAUDE MANAGER"]) expect(html).toContain(p);
    for (const k of ["Hazır", "Çalışan", "Biten", "Blocked", "Retry", "Escalation", "Commit", "Son commit", "Integration HEAD", "Sıradaki adım", "Ekip yazışması"]) expect(html).toContain(k);
    for (const f of ["TÜMÜ", "HATALAR", "GIT", "SUPERVISOR"]) expect(html).toContain(`>${f}<`);
    expect(html).toContain("<canvas");
  });

  it("never shows the demo badge for a local source, and says SOURCE OFFLINE when it is", () => {
    const s = emptySnapshot("local", "control/.agent-orchestration");
    s.source.diagnostics = ["KPSS_ORCHESTRATION_ROOT does not exist"];
    const html = renderToStaticMarkup(<Office snapshot={s} events={[]} connection="open" initialNow={Date.now()} />);
    expect(html).not.toContain("DEMO DATA");
    expect(html).toContain("KAYNAK ÇEVRİMDIŞI");
    expect(html).toContain("N/A");
  });

  it("drawer shows N/A usage and 'Handoff yok' without a real handoff", () => {
    const s = emptySnapshot("local", "x");
    const html = renderToStaticMarkup(<AgentDrawer actor="codex" snapshot={s} events={[]} now={Date.now()} onClose={() => {}} />);
    expect(html).toContain("Handoff yok");
    expect(html).toContain("Token N/A");
    expect(html).not.toMatch(/prompt/i);
  });

  it("drawer shows a structured handoff when the source provides one", () => {
    const { snapshot, events } = demoState(38);
    const html = renderToStaticMarkup(<AgentDrawer actor="claude#1" snapshot={snapshot} events={events} now={Date.now()} onClose={() => {}} />);
    expect(html).toContain("DEMO-T01");
    expect(html).toContain("Değişen dosyalar");
    expect(html).not.toContain("Handoff yok");
  });
});
