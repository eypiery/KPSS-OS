import { describe, expect, it } from "vitest";
import { OfficeEventSchema, parseEvents, type OfficeEvent } from "../shared/events";
import { applyEvent } from "../shared/reducer";
import { deriveOffice, HANDOFF_FLIGHT_MS } from "../shared/office";
import { SnapshotSchema, emptySnapshot, type Snapshot } from "../shared/snapshot";
import { EventStore } from "../server/event-store";

const T0 = Date.parse("2026-10-05T19:42:01.000Z");
let n = 0;
const ev = (p: Partial<OfficeEvent> & Pick<OfficeEvent, "event">, at = T0): OfficeEvent => ({ id: `t-${n++}`, timestamp: new Date(at).toISOString(), ...p });

function base(): Snapshot {
  const s = emptySnapshot("demo", "test", new Date(T0));
  s.source.state = "ONLINE";
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.metrics = { retries: 0, escalations: 0, commits: 0 };
  return s;
}
const fold = (events: OfficeEvent[], s = base()) => events.reduce(applyEvent, s);

describe("event schema", () => {
  it("accepts a full canonical event and partial ones", () => {
    const full = { id: "e1", timestamp: "2026-10-05T19:42:01Z", event: "ESCALATION", provider: "claude", role: "LEAD", wave: 4, slice: "W4-I", task: "W4-I-T01", attempt: 3, maxAttempts: 3, status: "x", message: "takeover", worktree: "slot-1", commit: "abc1234", fromProvider: "gemini", toProvider: "claude", metadata: { a: 1 } };
    expect(OfficeEventSchema.safeParse(full).success).toBe(true);
    expect(OfficeEventSchema.safeParse({ id: "e2", timestamp: "2026-10-05T19:42:01+03:00", event: "TASK_DONE" }).success).toBe(true);
  });

  it("rejects malformed events fail-safe with diagnostics", () => {
    const r = parseEvents([
      { id: "ok", timestamp: "2026-10-05T19:42:01Z", event: "TASK_DONE" },
      { id: "bad-type", timestamp: "2026-10-05T19:42:01Z", event: "MADE_UP" },
      { id: "bad-time", timestamp: "yesterday", event: "TASK_DONE" },
      { id: "bad-commit", timestamp: "2026-10-05T19:42:01Z", event: "COMMIT_CREATED", commit: "; rm -rf /" },
      null,
      "string",
    ]);
    expect(r.events.map((e) => e.id)).toEqual(["ok"]);
    expect(r.rejected.map((x) => x.index)).toEqual([1, 2, 3, 4, 5]);
    expect(r.rejected[0]!.reason).toMatch(/event/);
  });
});

describe("event store", () => {
  it("orders by timestamp, then id", () => {
    const st = new EventStore(10);
    st.add([ev({ event: "TASK_DONE" }, T0 + 2000), ev({ event: "TASK_STARTED" }, T0), ev({ event: "RETRY" }, T0 + 1000)]);
    expect(st.all().map((e) => e.event)).toEqual(["TASK_STARTED", "RETRY", "TASK_DONE"]);
  });

  it("prevents duplicate events by id", () => {
    const st = new EventStore(10);
    const e = ev({ event: "TASK_DONE" });
    expect(st.add([e, e]).duplicates).toBe(1);
    expect(st.add([e]).added).toEqual([]);
    expect(st.size).toBe(1);
  });

  it("keeps memory bounded to the newest N events", () => {
    const st = new EventStore(50);
    for (let i = 0; i < 400; i++) st.add([ev({ event: "PROVIDER_CALL", provider: "gemini" }, T0 + i)]);
    expect(st.size).toBe(50);
    expect(Date.parse(st.all()[0]!.timestamp)).toBe(T0 + 350);
    // evicted ids may come back without being treated as duplicates forever (the id set is bounded too)
    expect((st as unknown as { ids: Set<string> }).ids.size).toBe(50);
  });

  it("returns events after a cursor and everything for an unknown cursor", () => {
    const st = new EventStore(10);
    const a = ev({ event: "TASK_STARTED" }, T0);
    const b = ev({ event: "TASK_DONE" }, T0 + 1);
    st.add([a, b]);
    expect(st.since(a.id).map((e) => e.id)).toEqual([b.id]);
    expect(st.since("nope")).toHaveLength(2);
  });
});

describe("provider / role state mapping (reducer)", () => {
  it("a provider takes the role it actually performs — never a fake tester/reviewer agent", () => {
    const s = fold([
      ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini", task: "W4-I-T01", attempt: 1, maxAttempts: 3 }),
      ev({ event: "TEST_STARTED", provider: "claude", task: "W4-I-T01" }),
      ev({ event: "REVIEW_STARTED", provider: "codex", task: "W4-I-T01" }),
    ]);
    expect(s.providers.gemini).toMatchObject({ role: "IMPLEMENTER", activity: "IMPLEMENTING", health: "WORKING", attempt: 1, maxAttempts: 3 });
    expect(s.providers.claude).toMatchObject({ role: "TESTER", activity: "TESTING" });
    expect(s.providers.codex).toMatchObject({ role: "REVIEWER", activity: "REVIEWING" });
    expect(Object.keys(s.providers)).toEqual(["claude", "gemini", "codex"]);
  });

  it("retry mapping", () => {
    const s = fold([ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini", task: "T" }), ev({ event: "RETRY", provider: "gemini", task: "T", attempt: 2, maxAttempts: 3 })]);
    expect(s.providers.gemini).toMatchObject({ activity: "RETRYING", attempt: 2 });
    expect(s.metrics.retries).toBe(1);
  });

  it("escalation mapping: Gemini → Claude takeover", () => {
    const s = fold([
      ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini", task: "T", attempt: 2 }),
      ev({ event: "ESCALATION", provider: "claude", task: "T", fromProvider: "gemini", toProvider: "claude", attempt: 3 }),
      ev({ event: "IMPLEMENTATION_STARTED", provider: "claude", task: "T", attempt: 3, metadata: { takeover: true } }),
    ]);
    expect(s.metrics.escalations).toBe(1);
    expect(s.providers.gemini).toMatchObject({ activity: "IDLE", role: null, task: null });
    expect(s.providers.claude).toMatchObject({ activity: "IMPLEMENTING", role: "IMPLEMENTER", takeover: true, attempt: 3 });
  });

  it("cooldown mapping", () => {
    const s = fold([ev({ event: "PROVIDER_COOLDOWN", provider: "claude", message: "rate_limit", metadata: { until: "2026-10-05T20:00:00.000Z" } })]);
    expect(s.providers.claude).toMatchObject({ health: "COOLDOWN", activity: "COOLDOWN", cooldownUntil: "2026-10-05T20:00:00.000Z", cooldownReason: "rate_limit" });
  });

  it("blocker mapping", () => {
    const s = fold([ev({ event: "BLOCKED", provider: "supervisor", message: "needs a human", metadata: { category: "needs-human", humanDecision: "decide X" } })]);
    expect(s.supervisor.status).toBe("BLOCKED");
    expect(s.blocker).toMatchObject({ category: "needs-human", reason: "needs a human", humanDecision: "decide X" });
  });

  it("handoff mapping: a valid structured handoff is kept, an invalid one ignored", () => {
    const handoff = { taskId: "T", provider: "claude", role: "IMPLEMENTER", status: "done", changedFiles: ["a.ts"], tests: [{ name: "unit", status: "pass" }], commit: "abc1234", decisions: [], risks: [], reviewerNeeds: [], nextDependency: null };
    const s = fold([ev({ event: "HANDOFF_CREATED", provider: "claude", metadata: { handoff } }), ev({ event: "HANDOFF_CREATED", provider: "claude", metadata: { handoff: { taskId: 1 } } })]);
    expect(s.handoffs).toEqual([handoff]);
  });

  it("queue counts and commits", () => {
    const s = fold([
      ev({ event: "TASK_QUEUED", task: "A" }),
      ev({ event: "TASK_QUEUED", task: "B" }),
      ev({ event: "TASK_STARTED", task: "A" }),
      ev({ event: "COMMIT_CREATED", provider: "system", task: "A", commit: "abcdef1" }),
      ev({ event: "TASK_DONE", task: "A" }),
    ]);
    expect(s.queue).toMatchObject({ ready: 1, running: 0, done: 1, total: 2 });
    expect(s.metrics.commits).toBe(1);
    expect(s.git.latestCommit).toBe("abcdef1");
    expect(SnapshotSchema.safeParse(s).success).toBe(true);
  });
});

describe("pixel office state mapping", () => {
  const office = (events: OfficeEvent[], now = T0 + 500) => deriveOffice(fold(events), events, now);

  it("Gemini IMPLEMENTATION_STARTED → Gemini CODING at its desk", () => {
    const m = office([ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini", task: "W4-I-T01" })]);
    expect(m.characters.gemini).toMatchObject({ visual: "CODING", station: "desk", label: "IMPLEMENTING" });
  });

  it("Claude TEST_STARTED → Claude TESTING at the QA bench", () => {
    const m = office([ev({ event: "TEST_STARTED", provider: "claude" })]);
    expect(m.characters.claude).toMatchObject({ visual: "TESTING", station: "qa" });
  });

  it("Gemini REVIEW_STARTED → Gemini REVIEWING at the review desk", () => {
    const m = office([ev({ event: "REVIEW_STARTED", provider: "gemini" })]);
    expect(m.characters.gemini).toMatchObject({ visual: "REVIEWING", station: "review" });
  });

  it("Codex with no work → Codex IDLE", () => {
    const m = office([ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini" })]);
    expect(m.characters.codex).toMatchObject({ visual: "IDLE", station: "floor", bubble: null });
  });

  it("ESCALATION Gemini → Claude generates a handoff packet and a takeover moment", () => {
    const e = ev({ event: "ESCALATION", provider: "claude", task: "T", fromProvider: "gemini", toProvider: "claude" });
    const m = office([e], T0 + HANDOFF_FLIGHT_MS / 2);
    expect(m.packets).toHaveLength(1);
    expect(m.packets[0]).toMatchObject({ from: "gemini", to: "claude", task: "T" });
    expect(m.packets[0]!.progress).toBeCloseTo(0.5);
    expect(m.characters.claude.visual).toBe("ESCALATION");
    expect(m.characters.claude.label).toContain("TAKEOVER");
    // the packet is gone after its flight
    expect(office([e], T0 + HANDOFF_FLIGHT_MS + 50).packets).toHaveLength(0);
  });

  it("no packet without a real escalation/handoff event", () => {
    const m = office([ev({ event: "IMPLEMENTATION_STARTED", provider: "claude", metadata: { takeover: true } })]);
    expect(m.packets).toEqual([]);
  });

  it("PROVIDER_COOLDOWN Claude → Claude COOLDOWN in the break room with a countdown", () => {
    const m = office([ev({ event: "PROVIDER_COOLDOWN", provider: "claude", metadata: { until: new Date(T0 + 65_000).toISOString() } })], T0);
    expect(m.characters.claude).toMatchObject({ visual: "COOLDOWN", station: "lounge", tone: "warn", bubble: "1:05" });
  });

  it("BLOCKED → visual blocked state and an office alert", () => {
    const m = office([ev({ event: "IMPLEMENTATION_STARTED", provider: "gemini" }), ev({ event: "BLOCKED", provider: "gemini", message: "attempts exhausted" })]);
    expect(m.characters.gemini).toMatchObject({ visual: "BLOCKED", tone: "error", bubble: "blocked" });
    expect(m.alert).toEqual({ tone: "error", text: "Blocked: attempts exhausted" });
  });

  it("RETRY → yellow retry bubble with the attempt", () => {
    const m = office([ev({ event: "RETRY", provider: "gemini", attempt: 2, maxAttempts: 3 })]);
    expect(m.characters.gemini).toMatchObject({ visual: "RETRYING", tone: "warn", bubble: "try 2/3" });
  });

  it("COMMIT_CREATED → a brief commit indicator", () => {
    const e = ev({ event: "COMMIT_CREATED", provider: "system", commit: "abc1234def" });
    expect(office([e]).commitFlash).toMatchObject({ commit: "abc1234" });
    expect(office([e], T0 + 10_000).commitFlash).toBeNull();
  });
});

describe("pixel office floor plan", () => {
  it("keeps idle characters in separate lanes so their name tags never stack", async () => {
    const { MIN_LANE_GAP, PROVIDER_ORDER, targetFor } = await import("../src/pixel/scene");
    for (let t = 0; t < 120_000; t += 500) {
      const xs = PROVIDER_ORDER.map((p) => targetFor(p, "floor", t).x);
      for (let a = 0; a < xs.length; a++) for (let b = a + 1; b < xs.length; b++) expect(Math.abs(xs[a]! - xs[b]!)).toBeGreaterThanOrEqual(MIN_LANE_GAP);
    }
  });
});
