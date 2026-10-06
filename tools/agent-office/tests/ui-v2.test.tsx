// UI V2 (static render): LIVE/HISTORY presentation, control surface, confirmation modals, blocker banner,
// safe-stop banners, provider cards V2 and the agent detail drawer.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Office } from "../src/App";
import { AgentDrawer, RECENT, relevantEvents } from "../src/components/AgentDrawer";
import { BlockerBanner, HistoryBanner, StopBanner } from "../src/components/Banners";
import { ContinueModal, ControlBar, StopModal } from "../src/components/Controls";
import { OpsPanel } from "../src/components/OpsPanel";
import { TopBar } from "../src/components/TopBar";
import { DemoAdapter } from "../server/adapters/demo";
import { demoControlPlane } from "../server/control/factory";
import { emptySnapshot, type Snapshot } from "../shared/snapshot";
import type { ControlState } from "../shared/control";
import type { OfficeEvent } from "../shared/events";

const NOW = Date.parse("2026-10-05T19:50:00.000Z");
const iso = (o: number) => new Date(NOW + o).toISOString();
const noop = () => {};

function demo(ticks: number) {
  const a = new DemoAdapter({ now: () => NOW, schedule: () => setTimeout(() => {}, 1e9) });
  for (let i = 0; i < ticks; i++) a.tick();
  const control = demoControlPlane(a).state();
  return { snapshot: a.getSnapshot(), events: a.getEventsSince(null).events, control };
}

function control(patch: Partial<ControlState> = {}): ControlState {
  const ok = { enabled: true, code: null, reason: null };
  return {
    mode: "local",
    available: true,
    reason: null,
    commands: { continue: "npm run agents:continue", stop: "npm run agents:stop", status: "npm run agents:status" },
    actions: { continue: ok, stop: ok, status: ok },
    inFlight: { continue: null, stop: null, status: null },
    last: { continue: null, stop: null, status: null },
    audit: [],
    ...patch,
  };
}

function blockedSnapshot(): Snapshot {
  const s = emptySnapshot("local", "control/.agent-orchestration");
  s.source.state = "ONLINE";
  s.supervisor.status = "BLOCKED";
  s.session.id = "cs-1";
  s.work.wave = 4;
  s.blocker = { category: "other", reason: "Lead Engineer BLOCK: resolver / HTTP transaction contradiction", humanDecision: "decide which source is authoritative", tasks: [], at: iso(-120_000), wave: 4, slice: "W4-I", provider: "claude" };
  return s;
}

describe("top bar: status, session, LIVE / HISTORY", () => {
  it("shows STATUS, SESSION, WAVE / SLICE, TASK, UPTIME and a LIVE indicator", () => {
    const { snapshot } = demo(20);
    const html = renderToStaticMarkup(<TopBar snapshot={snapshot} connection="open" now={NOW} view="LIVE" onView={noop} />);
    for (const k of ["Status", "Session", "Wave / Slice", "Task", "Uptime", "LIVE", "HISTORY", "demo-session-0", "W9 / DEMO-S1", "DEMO DATA"]) expect(html).toContain(k);
    expect(html).toMatch(/livepill is-live/);
  });

  it("makes HISTORY VIEW unmistakable", () => {
    const { snapshot, events, control: c } = demo(20);
    const html = renderToStaticMarkup(<Office snapshot={snapshot} events={events} control={c} connection="open" initialNow={NOW} initialView="HISTORY" />);
    expect(html).toContain("HISTORY VIEW");
    expect(html).toContain("view-history");
    expect(html).toContain("The office, crew and top bar still show the current state");
  });

  it("history banner names the last dry run when the source has one", () => {
    const s = blockedSnapshot();
    s.history = { lastDryRun: { at: iso(-5000), wave: 4, outcome: "WOULD_BLOCK", proposedSlice: "W4-I", haltCategory: "other", haltReason: "x" } };
    const html = renderToStaticMarkup(<HistoryBanner snapshot={s} view="HISTORY" historyCount={7} />);
    expect(html).toContain("Last dry run");
    expect(html).toContain("W4-I");
    expect(renderToStaticMarkup(<HistoryBanner snapshot={s} view="LIVE" historyCount={7} />)).toBe("");
  });

  it("timeline offers ALL LIVE HISTORY CLAUDE GEMINI CODEX ERRORS GIT CONTROL SUPERVISOR, a search and an order toggle", () => {
    const { snapshot, events, control: c } = demo(20);
    const html = renderToStaticMarkup(<Office snapshot={snapshot} events={events} control={c} connection="open" initialNow={NOW} initialView="LIVE" />);
    for (const f of ["ALL", "LIVE", "HISTORY", "CLAUDE", "GEMINI", "CODEX", "ERRORS", "GIT", "CONTROL", "SUPERVISOR"]) expect(html).toContain(`>${f}<`);
    expect(html).toContain('type="search"');
    expect(html).toContain("NEWEST ↓");
  });
});

describe("blocker UX", () => {
  it("renders BLOCKED as a banner with where, what, since and the recommended next action", () => {
    const html = renderToStaticMarkup(<BlockerBanner snapshot={blockedSnapshot()} now={NOW} />);
    for (const k of ["BLOCKED", "W4 / W4-I", "resolver / HTTP transaction contradiction", "Category", "other", "Provider", "CLAUDE", "Since", "2m 00s", "Recommended next action", "decide which source is authoritative", "session halted"]) expect(html).toContain(k);
    expect(html).toContain('role="alert"');
  });

  it("does not invent fields the source does not have", () => {
    const s = blockedSnapshot();
    s.blocker = { category: null, reason: "something", humanDecision: null, tasks: [], at: null };
    const html = renderToStaticMarkup(<BlockerBanner snapshot={s} now={NOW} />);
    for (const missing of ["Category", "Provider", "Since", ">Task<"]) expect(html).not.toContain(missing);
    expect(renderToStaticMarkup(<BlockerBanner snapshot={emptySnapshot("local", "x")} now={NOW} />)).toBe("");
  });

  it("marks the attributed provider's card as blocked", () => {
    const html = renderToStaticMarkup(<OpsPanel snapshot={blockedSnapshot()} events={[]} now={NOW} onSelect={noop} />);
    expect(html).toContain("strip--claude strip--blocked");
  });
});

describe("control surface", () => {
  it("shows CONTINUE, STATUS and GRACEFUL STOP, disabled with the reason when not allowed", () => {
    const c = control({ actions: { continue: { enabled: false, code: "ALREADY_RUNNING", reason: "The supervisor is already running." }, stop: { enabled: true, code: null, reason: null }, status: { enabled: true, code: null, reason: null } } });
    const html = renderToStaticMarkup(<ControlBar control={c} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />);
    expect(html).toContain("CONTINUE");
    expect(html).toContain("STATUS");
    expect(html).toContain("GRACEFUL STOP");
    expect(html).toMatch(/disabled="" title="The supervisor is already running\."/);
  });

  it("STOPPING SAFELY while a stop runs; read-only and unavailable states are explicit", () => {
    expect(renderToStaticMarkup(<ControlBar control={control({ inFlight: { continue: null, stop: iso(0), status: null } })} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("STOPPING SAFELY…");
    expect(renderToStaticMarkup(<ControlBar control={{ ...control(), mode: "off" }} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("READ-ONLY");
    expect(renderToStaticMarkup(<ControlBar control={{ ...control(), available: false, reason: "scripts not canonical" }} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toContain("CONTROL UNAVAILABLE");
    expect(renderToStaticMarkup(<ControlBar control={null} snapshot={blockedSnapshot()} onFeedback={noop} onOpenStatus={noop} />)).toBe("");
  });

  it("CONTINUE asks first: current wave, last slice, next expected; a BLOCKED session needs the acknowledgement", () => {
    const s = blockedSnapshot();
    s.session.completedSlices = ["W4-H"];
    const c = control({ actions: { continue: { enabled: true, code: "BLOCKER_NOT_ACKNOWLEDGED", reason: "x" }, stop: { enabled: false, code: "NOTHING_TO_STOP", reason: "x" }, status: { enabled: true, code: null, reason: null } } });
    const html = renderToStaticMarkup(<ContinueModal snapshot={s} control={c} onCancel={noop} onConfirm={noop} />);
    for (const k of ["Start autonomous development?", "Current:", "Wave", "W4", "Last slice", "W4-H", "Next expected", "Cancel", "Start", "npm run agents:continue", "The last session is BLOCKED", "I have taken the human decision"]) expect(html).toContain(k);
    expect(html).toMatch(/btn--go" disabled=""/);
    expect(html.indexOf("data-autofocus")).toBeLessThan(html.indexOf("btn--go"));
  });

  it("GRACEFUL STOP asks first and says the current task reaches a safe point", () => {
    const html = renderToStaticMarkup(<StopModal snapshot={blockedSnapshot()} control={control()} onCancel={noop} onConfirm={noop} />);
    for (const k of ["Request safe stop?", "Current task will be allowed to reach a safe point.", "Cancel", "Stop Safely", "npm run agents:stop", "No process is killed"]) expect(html).toContain(k);
  });

  it("shows SAFE FOR HUMAN TAKEOVER once the canonical stop reports it", () => {
    const s = blockedSnapshot();
    s.supervisor.status = "PAUSED";
    const finished = new Date().toISOString();
    const c = control({ last: { continue: null, status: null, stop: { action: "stop", startedAt: finished, finishedAt: finished, exitCode: 0, outcome: "SAFE_FOR_HUMAN_TAKEOVER", output: "SAFE FOR HUMAN TAKEOVER", demo: false } } });
    expect(renderToStaticMarkup(<StopBanner snapshot={s} control={c} />)).toContain("SAFE FOR HUMAN TAKEOVER");
    expect(renderToStaticMarkup(<StopBanner snapshot={s} control={control({ inFlight: { continue: null, stop: finished, status: null } })} />)).toContain("STOPPING SAFELY…");
  });
});

describe("provider cards V2", () => {
  it("show provider, role, state, task, slice, attempt, health, cooldown, calls, time in role and the latest event", () => {
    const { snapshot, events } = demo(17);
    const html = renderToStaticMarkup(<OpsPanel snapshot={snapshot} events={events} now={NOW + 5000} onSelect={noop} />);
    for (const k of ["GEMINI", "Planner / Engineer", "Role", "IMPLEMENTER", "Task", "DEMO-T01", "Slice", "DEMO-S1", "Attempt", "1/3", "Health", "WORKING", "Cooldown", "Calls", "In role", "0m 05s", "IMPLEMENTATION_STARTED"]) expect(html).toContain(k);
    expect(html).toContain("Waiting for Gemini: implementing DEMO-T01 (attempt 1/3)");
    expect(html).toContain("WAITING FOR PROVIDER");
  });

  it("never invents metrics: unknown calls are N/A, a missing handoff says so", () => {
    const s = emptySnapshot("local", "x");
    const html = renderToStaticMarkup(<OpsPanel snapshot={s} events={[]} now={NOW} onSelect={noop} />);
    expect(html).toContain("N/A");
    expect(html).toContain("Handoff unavailable");
    expect(html).not.toMatch(/token|cost|quota/i);
  });
});

describe("agent detail drawer", () => {
  it("shows the full field set and at most the last 20 relevant events, newest first, with scope badges", () => {
    const { snapshot, events } = demo(40);
    const html = renderToStaticMarkup(<AgentDrawer provider="claude" snapshot={snapshot} events={events} now={NOW} onClose={noop} scopeCtx={{ sessionId: "other", startedAt: NOW + 1000, stoppedAt: null, running: true }} />);
    for (const k of ["Provider", "Role", "State", "Wave", "Slice", "Task", "Attempt", "Worktree", "Started", "Elapsed", "In current role", "Health", "Cooldown", "Calls this session", "Commit", "Latest event", "Last 20 events", "Handoff", "Changed files"]) expect(html).toContain(k);
    expect(html).toContain("HISTORY"); // events of another session carry the badge
    expect(html).not.toMatch(/prompt/i);
    const rel = relevantEvents(events, "claude", null);
    expect(rel.length).toBeLessThanOrEqual(RECENT);
    expect(rel.every((e, i, a) => i === 0 || Date.parse(a[i - 1]!.timestamp) >= Date.parse(e.timestamp))).toBe(true);
  });

  it("relevant events include hand-overs and the provider's current task, nothing else", () => {
    const e = (p: Partial<OfficeEvent> & Pick<OfficeEvent, "event">, i: number): OfficeEvent => ({ id: `e${i}`, timestamp: iso(i), ...p });
    const evs = [e({ event: "TASK_STARTED", provider: "system", task: "T1" }, 1), e({ event: "TASK_STARTED", provider: "system", task: "T9" }, 2), e({ event: "ESCALATION", provider: "claude", fromProvider: "gemini", toProvider: "claude" }, 3), e({ event: "TEST_STARTED", provider: "codex" }, 4)];
    expect(relevantEvents(evs, "gemini", "T1").map((x) => x.id)).toEqual(["e3", "e1"]);
  });

  it("says Handoff unavailable instead of inventing one", () => {
    const html = renderToStaticMarkup(<AgentDrawer provider="codex" snapshot={emptySnapshot("local", "x")} events={[]} now={NOW} onClose={noop} />);
    expect(html).toContain("Handoff unavailable");
    expect(html).toContain("Tokens N/A");
  });
});
