// V2 regression tests: LIVE vs HISTORY, role → office location, routing through doorways, handoff packets, the
// office mood, blocked visuals, the timeline filters and the demo storyline.
import { describe, expect, it } from "vitest";
import type { OfficeEvent, ProviderId } from "../shared/events";
import { applyEvent } from "../shared/reducer";
import { AREA_BY_STATION, HANDOFF_FLIGHT_MS, deriveOffice, idleSpot, moodOf, type Station } from "../shared/office";
import { SnapshotSchema, emptySnapshot, type Snapshot } from "../shared/snapshot";
import { STOP_GRACE_MS, classifyEvent, scopeContext, splitByScope, type ScopeContext } from "../shared/scope";
import { DOORS, ROOMS, SHARED_SPOTS, roomOf, routeBetween, seatOf, targetFor } from "../src/pixel/scene";
import { CATEGORY_FILTERS, FILTERS, buildTimeline, filterTimeline } from "../src/lib/timeline";
import { DEMO_SCRIPT, DemoAdapter } from "../server/adapters/demo";
import type { ControlAuditEvent } from "../shared/control";
import { StreamClient, type EventSourceLike } from "../src/lib/stream-client";

const T0 = Date.parse("2026-10-05T19:42:01.000Z");
let n = 0;
const ev = (p: Partial<OfficeEvent> & Pick<OfficeEvent, "event">, at = T0): OfficeEvent => ({ id: `v2-${n++}`, timestamp: new Date(at).toISOString(), ...p });

function base(): Snapshot {
  const s = emptySnapshot("demo", "test", new Date(T0));
  s.source.state = "ONLINE";
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.metrics = { retries: 0, escalations: 0, commits: 0 };
  return s;
}
const fold = (events: OfficeEvent[], s = base()) => events.reduce(applyEvent, s);
const office = (events: OfficeEvent[], now = T0 + 500, opts = {}) => deriveOffice(fold(events), events, now, opts);

/* --------------------------------------------------------------------------------- LIVE vs HISTORY ---- */

describe("LIVE vs HISTORY", () => {
  const running: ScopeContext = { sessionId: "cs-B", startedAt: T0, stoppedAt: null, running: true };

  it("everything is HISTORY when there is no current session", () => {
    const none: ScopeContext = { sessionId: null, startedAt: null, stoppedAt: null, running: false };
    expect(classifyEvent(ev({ event: "TASK_STARTED" }, T0 + 10), none)).toEqual({ scope: "history", dryRun: false });
  });

  it("the session id is the canonical boundary when the record carries one", () => {
    expect(classifyEvent(ev({ event: "SLICE_PROPOSED", metadata: { sessionId: "cs-B" } }, T0 - 99_000), running).scope).toBe("live");
    expect(classifyEvent(ev({ event: "SLICE_PROPOSED", metadata: { sessionId: "cs-A" } }, T0 + 5_000), running).scope).toBe("history");
    expect(classifyEvent(ev({ event: "SLICE_PROPOSED", metadata: { sessionId: null } }, T0 + 5_000), running).scope).toBe("history");
  });

  it("falls back to the session's time window for records without a session id", () => {
    expect(classifyEvent(ev({ event: "TASK_STARTED" }, T0 - 1), running).scope).toBe("history");
    expect(classifyEvent(ev({ event: "TASK_STARTED" }, T0 + 60_000), running).scope).toBe("live");
    const stopped: ScopeContext = { sessionId: "cs-B", startedAt: T0, stoppedAt: T0 + 60_000, running: false };
    expect(classifyEvent(ev({ event: "TASK_FAILED" }, T0 + 60_000 + STOP_GRACE_MS), stopped).scope).toBe("live");
    expect(classifyEvent(ev({ event: "PROVIDER_CALL" }, T0 + 60_000 + STOP_GRACE_MS + 1), stopped).scope).toBe("history");
  });

  it("a dry-run record is HISTORY with a DRY RUN mark, even inside the session window", () => {
    expect(classifyEvent(ev({ event: "LEAD_BLOCKED", metadata: { sessionId: "cs-B", dryRun: true } }, T0 + 5), running)).toEqual({ scope: "history", dryRun: true });
  });

  it("scopeContext reads the boundary from the snapshot and splitByScope partitions", () => {
    const s = base();
    s.session.id = "cs-B";
    s.session.startedAt = new Date(T0).toISOString();
    s.supervisor.status = "RUNNING";
    const ctx = scopeContext(s);
    expect(ctx).toEqual({ sessionId: "cs-B", startedAt: T0, stoppedAt: null, running: true });
    const { live, history } = splitByScope([ev({ event: "TASK_STARTED" }, T0 - 5), ev({ event: "TASK_STARTED" }, T0 + 5)], ctx);
    expect([live.length, history.length]).toEqual([1, 1]);
  });
});

/* --------------------------------------------------------------------------- role → office location ---- */

describe("provider movement mappings (role → office area)", () => {
  const cases: [OfficeEvent["event"], string, Station, string][] = [
    ["PLAN_STARTED", "PLANNING", "board", "PLAN"],
    ["SLICE_DISCOVERY_STARTED", "PLANNING", "board", "PLAN"],
    ["IMPLEMENTATION_STARTED", "CODING", "desk", "DEV FLOOR"],
    ["TEST_STARTED", "TESTING", "qa", "QA BENCH"],
    ["REVIEW_STARTED", "REVIEWING", "review", "REVIEW"],
    ["SPEC_REVIEW_STARTED", "SPEC_GUARDIAN", "spec", "SPEC"],
    ["LEAD_REVIEW_STARTED", "LEAD_REVIEW", "lead", "REVIEW"],
  ];
  it.each(cases)("%s → %s at %s (%s)", (event, visual, station, area) => {
    const m = office([ev({ event, provider: "gemini" })]);
    expect(m.characters.gemini).toMatchObject({ visual, station });
    expect(AREA_BY_STATION[station as Exclude<Station, "here" | "floor">]).toBe(area);
  });

  it("cooldown → BREAK area", () => {
    const m = office([ev({ event: "PROVIDER_COOLDOWN", provider: "claude", metadata: { until: new Date(T0 + 60_000).toISOString() } })]);
    expect(m.characters.claude.station).toBe("lounge");
    expect(AREA_BY_STATION.lounge).toBe("BREAK");
    expect(m.characters.claude.icon).toBe("coffee");
  });

  it("the provider is the identity, the role is dynamic: Claude implementing (takeover), Gemini reviewing", () => {
    const m = office([ev({ event: "IMPLEMENTATION_STARTED", provider: "claude", metadata: { takeover: true } }), ev({ event: "REVIEW_STARTED", provider: "gemini" })]);
    expect(m.characters.claude).toMatchObject({ visual: "CODING", label: "IMPLEMENTING · TAKEOVER", title: "Kıdemli mühendis · HIGH/CRITICAL" });
    expect(m.characters.gemini).toMatchObject({ visual: "REVIEWING", label: "REVIEWING", title: "Mühendis · plan, LOW/MEDIUM" });
    expect(Object.keys(m.characters)).toEqual(["claude", "gemini", "codex"]);
  });

  it("every station spot lies inside its own room, and each desk seat on the dev floor", () => {
    const roomFor: Record<keyof typeof SHARED_SPOTS, keyof typeof ROOMS> = { board: "plan", qa: "qa", review: "review", spec: "spec", lead: "lead", lounge: "lounge" };
    for (const [station, room] of Object.entries(roomFor)) for (const pt of SHARED_SPOTS[station as keyof typeof SHARED_SPOTS]) expect(roomOf(pt)).toBe(room);
    for (const p of ["claude", "gemini", "codex"] as ProviderId[]) expect(roomOf(seatOf(p))).toBe("dev");
  });

  it("idle follows a deterministic desk → stroll → break schedule (never a working pose)", () => {
    const spots = new Set<string>();
    for (let t = 0; t < 200_000; t += 1000) spots.add(idleSpot("codex", t));
    expect([...spots].sort()).toEqual(["desk", "lounge", "stroll"]);
    const m = office([ev({ event: "PROVIDER_READY", provider: "codex" })]);
    expect(m.characters.codex).toMatchObject({ visual: "IDLE", station: "floor", bubble: null });
    expect(["desk", "stroll", "lounge"]).toContain(m.characters.codex.idleSpot);
  });

  it("waiting shows a clock bubble at the desk", () => {
    const m = office([ev({ event: "ESCALATION", provider: "claude", fromProvider: "gemini", toProvider: "claude" })], T0 + 60_000);
    expect(m.characters.claude).toMatchObject({ visual: "WAITING", station: "desk", icon: "clock" });
  });

  it("workers walk through doorways, never through a partition", () => {
    const board = SHARED_SPOTS.board[0]!;
    const qa = SHARED_SPOTS.qa[0]!;
    const lead = SHARED_SPOTS.lead[0]!;
    expect(routeBetween(board, qa)).toEqual([...DOORS.plan, ...[...DOORS.qa].reverse(), qa]);
    // review and lead share the corridor through QA: the route never detours back to the dev floor
    const r = routeBetween(SHARED_SPOTS.review[0]!, lead);
    expect(r.at(-1)).toEqual(lead);
    expect(r.some((p) => roomOf(p) === "dev")).toBe(false);
    // inside one room: straight there
    expect(routeBetween(SHARED_SPOTS.spec[0]!, SHARED_SPOTS.spec[2]!)).toEqual([SHARED_SPOTS.spec[2]!]);
    // consecutive waypoints only change rooms at a doorway pair (both points listed in DOORS)
    const doorPts = new Set(Object.values(DOORS).flat().map((p) => `${p.x},${p.y}`));
    const route = [board, ...routeBetween(board, targetFor("codex", "spec", 0))];
    for (let i = 1; i < route.length; i++) {
      if (roomOf(route[i - 1]!) !== roomOf(route[i]!)) expect(doorPts.has(`${route[i - 1]!.x},${route[i - 1]!.y}`) || doorPts.has(`${route[i]!.x},${route[i]!.y}`)).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------- handoff, blocked, mood ---- */

describe("handoff packets, blocked visuals and the office mood", () => {
  it.each(["ESCALATION", "AGENT_ASSIGNED", "HANDOFF_CREATED"] as const)("a real %s Gemini → Claude moves a task packet between their desks", (event) => {
    const e = ev({ event, provider: "claude", task: "W4-I-T02", fromProvider: "gemini", toProvider: "claude" });
    const m = office([e], T0 + HANDOFF_FLIGHT_MS / 2);
    expect(m.packets).toEqual([expect.objectContaining({ kind: event, from: "gemini", to: "claude", task: "W4-I-T02" })]);
    expect(office([e], T0 + HANDOFF_FLIGHT_MS + 1).packets).toEqual([]);
  });

  it("no packet without real from/to providers, and none to oneself", () => {
    expect(office([ev({ event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER" })]).packets).toEqual([]);
    expect(office([ev({ event: "AGENT_ASSIGNED", provider: "claude", fromProvider: "claude", toProvider: "claude" })]).packets).toEqual([]);
    expect(office([ev({ event: "TASK_DONE", provider: "claude", fromProvider: "gemini", toProvider: "claude" })]).packets).toEqual([]);
  });

  it("the provider a blocker is attributed to shows BLOCKED where it stands, with a red alert", () => {
    const m = office([ev({ event: "LEAD_REVIEW_STARTED", provider: "claude" }), ev({ event: "LEAD_BLOCKED", provider: "claude", message: "needs a credential" }), ev({ event: "BLOCKED", provider: "supervisor", message: "needs a credential" })]);
    expect(m.mood).toBe("BLOCKED");
    expect(m.characters.claude).toMatchObject({ visual: "BLOCKED", station: "here", tone: "error", icon: "alert" });
    expect(m.characters.gemini.visual).toBe("IDLE");
    expect(m.alert?.tone).toBe("error");
  });

  it("mood follows the supervisor: running, safe stop (finishing), paused, stopped, offline", () => {
    const run = [ev({ event: "SUPERVISOR_STARTED", provider: "supervisor" }), ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini" })];
    expect(office(run).mood).toBe("RUNNING");
    const stopping = office([...run, ev({ event: "GRACEFUL_STOP_STARTED", provider: "supervisor" })]);
    expect(stopping.mood).toBe("STOPPING");
    expect(stopping.characters.gemini).toMatchObject({ finishing: true, label: "IMPLEMENTING · FINISHING" });
    expect(office(run, T0 + 500, { stopInFlight: true }).mood).toBe("STOPPING");
    expect(office([...run, ev({ event: "SUPERVISOR_PAUSED", provider: "supervisor" })]).mood).toBe("PAUSED");
    expect(office([...run, ev({ event: "SUPERVISOR_STOPPED", provider: "supervisor" })]).mood).toBe("STOPPED");
    const off = base();
    off.source.state = "OFFLINE";
    expect(moodOf(off)).toBe("OFFLINE");
    expect(office([ev({ event: "SUPERVISOR_STARTED", provider: "supervisor", status: "STARTING" })]).mood).toBe("STARTING");
  });

  it("DONE shows a brief success sparkle only right after the finishing event", () => {
    const e = [ev({ event: "TEST_STARTED", provider: "codex" }), ev({ event: "TEST_PASSED", provider: "codex" })];
    expect(office(e, T0 + 500).characters.codex).toMatchObject({ visual: "DONE", doneFresh: true, icon: "spark" });
    expect(office(e, T0 + 10_000).characters.codex.doneFresh).toBe(false);
  });
});

/* -------------------------------------------------------------------------------- timeline ---- */

describe("event timeline V2", () => {
  const ctx: ScopeContext = { sessionId: "cs-B", startedAt: T0, stoppedAt: null, running: true };
  const events = [
    ev({ event: "SLICE_PROPOSED", provider: "gemini", slice: "W4-I", metadata: { sessionId: null, dryRun: true } }, T0 - 50_000),
    ev({ event: "TASK_STARTED", provider: "system", task: "W4-I-T02" }, T0 + 1000),
    ev({ event: "TEST_FAILED", provider: "claude", task: "W4-I-T02" }, T0 + 2000),
    ev({ event: "COMMIT_CREATED", provider: "system", task: "W4-I-T02", commit: "abc1234def" }, T0 + 3000),
  ];
  const audit: ControlAuditEvent[] = [
    { id: "ctl-1", timestamp: new Date(T0 + 4000).toISOString(), event: "CONTROL_CONTINUE_REJECTED", action: "continue", code: "ALREADY_RUNNING", message: "x", demo: false },
  ];
  const all = buildTimeline(events, audit, ctx);

  it("offers exactly the specified filters", () => {
    expect([...FILTERS]).toEqual(["ALL", "LIVE", "HISTORY", "CLAUDE", "GEMINI", "CODEX", "ERRORS", "GIT", "CONTROL", "SUPERVISOR"]);
    expect(CATEGORY_FILTERS).toContain("CONTROL");
  });

  it("LIVE shows the current session (and the dashboard's control entries), HISTORY the rest with its dry-run mark", () => {
    const live = filterTimeline(all, { scope: "LIVE", category: null, query: "", order: "oldest" });
    expect(live.map((i) => (i.kind === "event" ? i.event.event : i.control.event))).toEqual(["TASK_STARTED", "TEST_FAILED", "COMMIT_CREATED", "CONTROL_CONTINUE_REJECTED"]);
    const history = filterTimeline(all, { scope: "HISTORY", category: null, query: "", order: "oldest" });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ scope: "history", dryRun: true });
  });

  it("CONTROL is its own category and never part of the orchestrator's stream", () => {
    const c = filterTimeline(all, { scope: "ALL", category: "CONTROL", query: "", order: "newest" });
    expect(c.map((i) => i.kind)).toEqual(["control"]);
    expect(filterTimeline(all, { scope: "ALL", category: "ERRORS", query: "", order: "oldest" }).map((i) => i.id)).toEqual([events[2]!.id, "ctl-1"]);
  });

  it("searches task id, slice id and commit prefix; toggles order; stays bounded", () => {
    expect(filterTimeline(all, { scope: "ALL", category: null, query: "w4-i-t02", order: "oldest" })).toHaveLength(3);
    expect(filterTimeline(all, { scope: "ALL", category: null, query: "W4-I", order: "oldest" })).toHaveLength(4);
    expect(filterTimeline(all, { scope: "ALL", category: null, query: "abc12", order: "oldest" }).map((i) => i.id)).toEqual([events[3]!.id]);
    expect(filterTimeline(all, { scope: "ALL", category: null, query: "", order: "newest" })[0]!.id).toBe("ctl-1");
    const many = buildTimeline(Array.from({ length: 900 }, (_, i) => ev({ event: "PROVIDER_CALL", provider: "gemini" }, T0 + i)), [], ctx);
    expect(filterTimeline(many, { scope: "ALL", category: null, query: "", order: "newest" })).toHaveLength(300);
  });
});

/* -------------------------------------------------------------------------------- demo ---- */

describe("demo storyline V2", () => {
  const noSchedule = () => setTimeout(() => {}, 1e9);

  it("walks through every visual state the spec asks for, with real handoffs only", () => {
    let now = T0;
    const a = new DemoAdapter({ now: () => now, schedule: noSchedule });
    const seen: Record<ProviderId, Set<string>> = { claude: new Set(), gemini: new Set(), codex: new Set() };
    const moods = new Set<string>();
    let packets = 0;
    const events: OfficeEvent[] = [];
    for (let i = 0; i < DEMO_SCRIPT.length; i++) {
      now += 400;
      events.push(a.tick());
      const s = a.getSnapshot();
      expect(SnapshotSchema.safeParse(s).success).toBe(true);
      const m = deriveOffice(s, events, now + 300);
      for (const p of ["claude", "gemini", "codex"] as ProviderId[]) seen[p].add(m.characters[p].visual);
      moods.add(m.mood);
      packets += m.packets.length;
    }
    for (const v of ["PLANNING", "CODING", "RETRYING", "TESTING", "REVIEWING", "IDLE"]) expect(seen.gemini.has(v)).toBe(true);
    for (const v of ["LEAD_REVIEW", "TESTING", "ESCALATION", "CODING", "COOLDOWN", "REVIEWING", "BLOCKED"]) expect(seen.claude.has(v)).toBe(true);
    for (const v of ["IDLE", "SPEC_GUARDIAN", "TESTING"]) expect(seen.codex.has(v)).toBe(true);
    for (const v of ["STARTING", "RUNNING", "BLOCKED", "PAUSED"]) expect(moods.has(v)).toBe(true);
    expect(packets).toBeGreaterThan(0);
    const kinds = events.map((e) => e.event);
    for (const k of ["SUPERVISOR_STARTED", "SUPERVISOR_ALIVE", "TEST_FAILED", "RETRY", "ESCALATION", "COMMIT_CREATED", "TASK_DONE", "SLICE_DONE", "PROVIDER_COOLDOWN", "BLOCKED", "AGENT_ASSIGNED"]) expect(kinds).toContain(k);
    // Gemini failed twice before the escalation to Claude
    const esc = kinds.indexOf("ESCALATION");
    expect(kinds.slice(0, esc).filter((k) => k === "TEST_FAILED")).toHaveLength(2);
  });

  it("every demo event is labelled demo and each loop is its own session", () => {
    const a = new DemoAdapter({ schedule: noSchedule });
    const first = a.tick();
    expect(first.metadata).toMatchObject({ demo: true, sessionId: "demo-session-0" });
    expect(a.getSnapshot().session.id).toBe("demo-session-0");
    expect(a.getSnapshot().supervisor.status).toBe("STARTING");
    a.tick();
    expect(a.getSnapshot().supervisor.status).toBe("RUNNING");
  });

  it("demo graceful stop: STOPPING, the in-flight task is re-queued, then STOPPED with nobody working; continue restarts", async () => {
    const pending: (() => void)[] = [];
    const a = new DemoAdapter({ schedule: (fn) => (pending.push(fn), setTimeout(() => {}, 0)) });
    for (let i = 0; i < 17; i++) a.tick();
    expect(a.getSnapshot().providers.gemini.activity).toBe("IMPLEMENTING");
    const done = a.demoStop();
    expect(a.getSnapshot().supervisor.stopRequested).toBe(true);
    pending.at(-1)!();
    const r = await done;
    expect(r.output).toContain("SAFE FOR HUMAN TAKEOVER");
    expect(r.output).toContain("NOT executed");
    const s = a.getSnapshot();
    expect(s.supervisor.status).toBe("STOPPED");
    expect(s.queue?.running).toBe(0);
    for (const p of ["claude", "gemini", "codex"] as ProviderId[]) expect(s.providers[p].activity).toBe("IDLE");
    expect(a.isHalted).toBe(true);
    const c = await a.demoContinue();
    expect(c.output).toContain("NOT executed");
    expect(a.isHalted).toBe(false);
  });
});

/* -------------------------------------------------------------------------------- stream ---- */

describe("stream client control messages", () => {
  it("keeps the control-plane state the bridge pushes, separately from events", () => {
    const sources: { l: Map<string, (e: { data: string }) => void> }[] = [];
    const create = (): EventSourceLike => {
      const l = new Map<string, (e: { data: string }) => void>();
      sources.push({ l });
      return { addEventListener: (t, fn) => l.set(t, fn), onerror: null, onopen: null, close() {} };
    };
    let state: ReturnType<StreamClient["current"]["valueOf"]> | null = null;
    const c = new StreamClient({ url: "/api/stream", create, onChange: (s) => (state = s) });
    c.connect();
    const control = { mode: "demo", available: true, reason: null, commands: { continue: "npm run agents:continue", stop: "npm run agents:stop", status: "npm run agents:status" }, actions: { continue: { enabled: false, code: "ALREADY_RUNNING", reason: "x" }, stop: { enabled: true, code: null, reason: null }, status: { enabled: true, code: null, reason: null } }, inFlight: { continue: null, stop: null, status: null }, last: { continue: null, stop: null, status: null }, audit: [] };
    sources[0]!.l.get("control")!({ data: JSON.stringify({ type: "control", control }) });
    expect(c.current.control?.actions.continue.code).toBe("ALREADY_RUNNING");
    expect(c.current.events).toEqual([]);
    expect(state).not.toBeNull();
  });
});
