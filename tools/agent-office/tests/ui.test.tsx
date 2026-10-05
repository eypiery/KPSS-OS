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
    for (const p of ["CLAUDE", "GEMINI", "CODEX"]) expect(html).toContain(p);
    for (const k of ["Ready", "Running", "Done", "Blocked", "Retries", "Escalations", "Commits", "Latest commit", "Integration HEAD", "Next expected"]) expect(html).toContain(k);
    for (const f of ["ALL", "ERRORS", "GIT", "SUPERVISOR"]) expect(html).toContain(`>${f}<`);
    expect(html).toContain("<canvas");
  });

  it("never shows the demo badge for a local source, and says SOURCE OFFLINE when it is", () => {
    const s = emptySnapshot("local", "control/.agent-orchestration");
    s.source.diagnostics = ["KPSS_ORCHESTRATION_ROOT does not exist"];
    const html = renderToStaticMarkup(<Office snapshot={s} events={[]} connection="open" initialNow={Date.now()} />);
    expect(html).not.toContain("DEMO DATA");
    expect(html).toContain("SOURCE OFFLINE");
    expect(html).toContain("N/A");
  });

  it("drawer shows N/A usage and 'Handoff unavailable' without a real handoff", () => {
    const s = emptySnapshot("local", "x");
    const html = renderToStaticMarkup(<AgentDrawer provider="codex" snapshot={s} events={[]} now={Date.now()} onClose={() => {}} />);
    expect(html).toContain("Handoff unavailable");
    expect(html).toContain("Tokens N/A");
    expect(html).not.toMatch(/prompt/i);
  });

  it("drawer shows a structured handoff when the source provides one", () => {
    const { snapshot, events } = demoState(38);
    const html = renderToStaticMarkup(<AgentDrawer provider="claude" snapshot={snapshot} events={events} now={Date.now()} onClose={() => {}} />);
    expect(html).toContain("DEMO-T01");
    expect(html).toContain("Changed files");
    expect(html).not.toContain("Handoff unavailable");
  });
});
