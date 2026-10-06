import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalAdapter } from "../server/adapters/local";
import { mapHistoryEvent, mapOrchestratorEvent } from "../server/adapters/local-normalize";
import { SnapshotSchema } from "../shared/snapshot";
import type { GitRunner } from "../server/git";
import { NOW, defaultFixture, fingerprint, iso, makeRoot, task } from "./fixtures/make-root";

const HEAD = "b".repeat(40);
const fakeGit: GitRunner = async (args) => {
  if (args[0] === "rev-parse") return HEAD;
  if (args[0] === "log") return `2026-10-05T22:49:00+03:00\x1fW4-H-T01: add thing`;
  return null;
};
const adapterFor = (root: string, now = NOW) => new LocalAdapter({ root, now: () => now, git: fakeGit, maxEvents: 1000 });

describe("local adapter — snapshot normalization", () => {
  it("maps a running supervisor, its work and the queue from the real files", async () => {
    const a = adapterFor(makeRoot());
    const { snapshot: s } = await a.refresh();
    expect(SnapshotSchema.safeParse(s).success).toBe(true);
    expect(s.source).toMatchObject({ mode: "local", state: "ONLINE" });
    expect(s.supervisor).toMatchObject({ status: "RUNNING", phase: "RUNNING_QUEUE", alive: true });
    expect(s.session).toMatchObject({ id: "cs-20261005194000-abc123", uptimeMs: 600_000, iterations: 7, completedSlices: ["W4-G"] });
    expect(s.work).toMatchObject({ wave: 4, slice: "W4-H", task: "W4-H-T02", step: "implement", attempt: 2, maxAttempts: 3 });
    expect(s.queue).toEqual({ ready: 1, running: 1, done: 1, blocked: 0, pending: 1, failed: 0, total: 4 });
    expect(s.metrics).toEqual({ retries: 1, escalations: 0, commits: 1 });
    expect(s.git).toMatchObject({ integrationBranch: "agents/integration", integrationHead: HEAD, latestCommitSubject: "W4-H-T01: add thing" });
    expect(s.nextExpectedAction).toBe("W4-H-T02: implement → scope");
  });

  it("maps the provider holding the active role (live role log) and keeps the others honest", async () => {
    const { snapshot: s } = await adapterFor(makeRoot()).refresh();
    // gemini is implementing attempt 2 → shown as RETRYING (a retry of a non-takeover implementer)
    expect(s.providers.gemini).toMatchObject({ role: "IMPLEMENTER", activity: "RETRYING", health: "WORKING", task: "W4-H-T02", attempt: 2, maxAttempts: 3, worktree: "slot-1" });
    // claude is in a real cooldown from state/provider-health.json
    expect(s.providers.claude).toMatchObject({ health: "COOLDOWN", activity: "COOLDOWN", cooldownUntil: iso(300_000), cooldownReason: "rate_limit", role: null });
    // codex has no work and no recorded call: idle, health unknown (never guessed "READY")
    expect(s.providers.codex).toMatchObject({ activity: "IDLE", health: "UNKNOWN", role: null, callsThisSession: null });
    expect(s.providers.gemini.callsThisSession).toBe(1);
  });

  it("maps a tester step to the tester's provider", async () => {
    const fx = defaultFixture();
    fx.runner!.active = [{ id: "W4-H-T02", step: "tester", slot: 1, since: iso(-10_000) }];
    fx.roleLogs = [
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "implementer-gemini-agy.log", mtime: NOW - 60_000 },
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "tester-codex-container.log", mtime: NOW - 2_000 },
    ];
    fx.health = {};
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.providers.codex).toMatchObject({ role: "TESTER", activity: "TESTING" });
    expect(s.providers.gemini).toMatchObject({ role: null, activity: "IDLE" });
  });

  it("gives the role to the Lead while its triage log is the newest live log of the attempt", async () => {
    const fx = defaultFixture();
    fx.runner!.active = [{ id: "W4-H-T02", step: "tester", slot: 1, since: iso(-30_000) }];
    fx.roleLogs = [
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "tester-codex-container.log", mtime: NOW - 20_000 },
      { dir: ["reports", "W4-H-T02", "attempt-2"], name: "lead-claude-container.log", mtime: NOW - 2_000 },
    ];
    fx.health = {};
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.providers.claude).toMatchObject({ role: "LEAD", health: "WORKING", task: "W4-H-T02" });
    expect(s.providers.codex).toMatchObject({ role: null, activity: "IDLE" });
  });

  it("reads a freshly granted session without a supervisor lease as STARTING, not STOPPED", async () => {
    const fx = defaultFixture();
    fx.session = { ...fx.session!, startedAt: iso(-5_000), lastHeartbeat: null, phase: "IDLE" };
    fx.supervisorLeaseExpires = null;
    fx.runner = null;
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.supervisor.status).toBe("STARTING");
    expect(s.source.state).toBe("ONLINE");
    fx.session = { ...fx.session!, startedAt: iso(-120_000) };
    const late = await adapterFor(makeRoot(fx)).refresh();
    expect(late.snapshot.supervisor.status).toBe("STOPPED");
  });

  it("uses the task file when runner.json (rewritten only every 15 s) has not caught up yet", async () => {
    const fx = defaultFixture();
    // claimed a moment ago: runner.json still lists nothing, but the task file is already running with its execution
    fx.runner!.active = [];
    fx.roleLogs = [];
    fx.health = {};
    const fresh = await adapterFor(makeRoot(fx)).refresh();
    expect(fresh.snapshot.work).toMatchObject({ task: "W4-H-T02", step: "running", attempt: 2 });
    expect(fresh.snapshot.providers.gemini).toMatchObject({ role: "IMPLEMENTER", task: "W4-H-T02", worktree: null });
    // listed at "implement", but the task file has moved on to review: the status wins, the implementer is released
    fx.runner!.active = [{ id: "W4-H-T02", step: "implement", slot: 1, since: iso(-60_000) }];
    fx.tasks = fx.tasks!.map((t) => (t.id === "W4-H-T02" ? { ...t, status: "review" } : t));
    const moved = await adapterFor(makeRoot(fx)).refresh();
    expect(moved.snapshot.work).toMatchObject({ task: "W4-H-T02", step: "review" });
    expect(moved.snapshot.providers.gemini).toMatchObject({ role: null, activity: "IDLE" });
    // a dead runner's leftovers are not work in flight
    fx.runner!.heartbeatAt = iso(-120_000);
    const dead = await adapterFor(makeRoot(fx)).refresh();
    expect(dead.snapshot.work.task).toBeNull();
  });

  it("marks a Lead takeover only from the task's real takeover record", async () => {
    const fx = defaultFixture();
    fx.tasks = [task("W4-H-T02", { status: "running", attemptCount: 3, takeover: { to: "claude", reason: "Lead triage", at: iso(-5_000) }, executions: [{ attempt: 3, provider: "claude", outcome: "running" }] })];
    fx.roleLogs = [{ dir: ["reports", "W4-H-T02", "attempt-3"], name: "implementer-claude-container.log", mtime: NOW - 1_000 }];
    fx.health = {};
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.providers.claude).toMatchObject({ role: "IMPLEMENTER", activity: "IMPLEMENTING", takeover: true, attempt: 3 });
    expect(s.metrics.escalations).toBe(1);
  });

  it("reports the session's hard blocker", async () => {
    const fx = defaultFixture();
    fx.session = { ...fx.session!, status: "BLOCKED", enabled: false, phase: "IDLE", stoppedAt: iso(-1_000), blocker: { category: "queue-stuck", reason: "runner exited leaving 1 open task", humanDecision: "inspect the queue", at: iso(-1_000) } };
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.supervisor.status).toBe("BLOCKED");
    expect(s.blocker).toMatchObject({ category: "queue-stuck", reason: "runner exited leaving 1 open task", humanDecision: "inspect the queue" });
    expect(s.nextExpectedAction).toBe("Human decision: inspect the queue");
  });

  it("falls back to a BLOCKED task when the session itself is not blocked", async () => {
    const fx = defaultFixture();
    fx.tasks = [task("W4-H-T05", { status: "blocked", attemptCount: 3, blocker: { reason: "Failed 3 attempts", category: "attempts-exhausted", recommendedHumanDecision: "read BLOCKER.md", at: iso(-1) } })];
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.blocker).toMatchObject({ reason: "Failed 3 attempts", tasks: ["W4-H-T05"], humanDecision: "read BLOCKER.md" });
  });

  it("says STOPPED (not RUNNING) when session.json says RUNNING but the supervisor lease is stale", async () => {
    const fx = defaultFixture();
    fx.supervisorLeaseExpires = NOW - 1;
    const { snapshot: s } = await adapterFor(makeRoot(fx)).refresh();
    expect(s.supervisor).toMatchObject({ status: "STOPPED", alive: false });
    expect(s.source.state).toBe("DEGRADED");
  });

  it("has no structured handoff source, so it never invents one", async () => {
    const { snapshot: s } = await adapterFor(makeRoot()).refresh();
    expect(s.handoffs).toEqual([]);
  });
});

describe("local adapter — events", () => {
  it("normalizes events.jsonl and history.jsonl into ordered canonical events", async () => {
    const a = adapterFor(makeRoot());
    await a.refresh();
    const { events } = a.getEventsSince(null);
    const types = events.map((e) => e.event);
    expect(types).toEqual(expect.arrayContaining(["SUPERVISOR_STARTED", "SLICE_PROPOSED", "LEAD_ACCEPTED", "TASK_QUEUED", "TASK_STARTED", "RETRY", "PROVIDER_CALL", "TASK_FAILED", "PROVIDER_COOLDOWN", "COMMIT_CREATED", "IMPLEMENTATION_STARTED"]));
    const ts = events.map((e) => Date.parse(e.timestamp));
    expect([...ts].sort((x, y) => x - y)).toEqual(ts);
    const retry = events.find((e) => e.event === "RETRY")!;
    expect(retry).toMatchObject({ task: "W4-H-T02", attempt: 2, maxAttempts: 3 });
    const commit = events.find((e) => e.event === "COMMIT_CREATED")!;
    expect(commit).toMatchObject({ provider: "gemini", commit: "a".repeat(40) });
  });

  it("reads appended lines incrementally and never duplicates an event", async () => {
    const root = makeRoot();
    const a = adapterFor(root);
    const first = await a.refresh();
    const n = a.getEventsSince(null).events.length;
    const again = await a.refresh();
    expect(again.events).toEqual([]);
    expect(a.getEventsSince(null).events.length).toBe(n);
    fs.appendFileSync(path.join(root, "state", "events.jsonl"), JSON.stringify({ at: iso(1_000), type: "lead.triage", id: "W4-H-T02", decision: "TAKEOVER", failedProvider: "gemini" }) + "\n");
    const third = await a.refresh();
    expect(third.events.map((e) => e.event)).toEqual(["ESCALATION"]);
    expect(third.events[0]).toMatchObject({ fromProvider: "gemini", toProvider: "claude", task: "W4-H-T02" });
    expect(first.events.length).toBeGreaterThan(0);
  });

  it("re-reads a log that was replaced by a longer one instead of cutting its lines in half", async () => {
    const root = makeRoot();
    const a = adapterFor(root);
    await a.refresh();
    const file = path.join(root, "state", "events.jsonl");
    const fresh = Array.from({ length: 40 }, (_, i) => JSON.stringify({ at: iso(2_000 + i), type: "task.created", id: `W5-A-T${String(i).padStart(2, "0")}`, wave: 5 })).join("\n") + "\n";
    expect(fresh.length).toBeGreaterThan(fs.statSync(file).size);
    fs.writeFileSync(file, fresh);
    const { snapshot, events } = await a.refresh();
    expect(a.malformed.events).toBe(0);
    expect(events.filter((e) => e.event === "TASK_QUEUED")).toHaveLength(40);
    expect(snapshot.source.diagnostics.join(" ")).toMatch(/events\.jsonl was replaced/);
  });

  it("maps a requeue (running → ready) and keeps silent transitions silent", () => {
    const requeue = mapOrchestratorEvent({ at: iso(0), type: "task.transition", id: "T", from: "running", to: "ready", note: "stop requested — requeued" }, "r", 3);
    expect(requeue).toMatchObject([{ event: "TASK_QUEUED", task: "T", message: "requeued: stop requested — requeued" }]);
    expect(mapOrchestratorEvent({ at: iso(0), type: "task.transition", id: "T", from: "failed", to: "ready", note: "retry with feedback" }, "f", 3)).toEqual([]);
    expect(mapOrchestratorEvent({ at: iso(0), type: "task.transition", id: "T", from: "pending", to: "ready" }, "p", 3)).toEqual([]);
  });

  it("skips malformed lines with a diagnostic instead of failing", async () => {
    const root = makeRoot();
    fs.appendFileSync(path.join(root, "state", "events.jsonl"), "{not json\n" + JSON.stringify({ type: "task.created", id: "X" }) + "\n");
    const a = adapterFor(root);
    const { snapshot } = await a.refresh();
    expect(a.malformed.events).toBe(1);
    expect(snapshot.source.diagnostics.join(" ")).toMatch(/malformed/);
  });

  it("maps every escalation-relevant raw record", () => {
    expect(mapOrchestratorEvent({ at: iso(0), type: "lead.triage", id: "T", decision: "TAKEOVER", failedProvider: "claude" }, "x", 3)[0]!.event).toBe("LEAD_REVISED");
    expect(mapHistoryEvent({ at: iso(0), type: "session.blocked", blocker: { category: "queue-stuck", reason: "r" } }, "y")[0]!.event).toBe("QUEUE_STUCK");
    expect(mapHistoryEvent({ at: iso(0), type: "session.granted", previousSessionId: "cs-old" }, "z")[0]!.event).toBe("SUPERVISOR_RESUMED");
    expect(mapOrchestratorEvent({ type: "task.created", id: "T" }, "w", 3)).toEqual([]); // no timestamp → dropped
  });
});

describe("local adapter — source health and read-only guarantee", () => {
  it("shows SOURCE OFFLINE for a missing root without throwing", async () => {
    const a = new LocalAdapter({ root: "/definitely/not/here/.agent-orchestration", now: () => NOW, git: fakeGit });
    const { snapshot } = await a.refresh();
    expect(snapshot.source.state).toBe("OFFLINE");
    expect(snapshot.supervisor.status).toBe("UNKNOWN");
    expect(snapshot.queue).toBeNull();
    expect(SnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  it("shows SOURCE OFFLINE when required files are missing", async () => {
    const root = makeRoot();
    fs.rmSync(path.join(root, "scripts", "ao.mjs"));
    const { snapshot } = await adapterFor(root).refresh();
    expect(snapshot.source.state).toBe("OFFLINE");
    expect(snapshot.source.diagnostics).toContain("required file missing: scripts/ao.mjs");
  });

  it("degrades (not crashes) on corrupt JSON", async () => {
    const root = makeRoot();
    fs.writeFileSync(path.join(root, "state", "runner.json"), "{ half-written");
    fs.writeFileSync(path.join(root, "queue", "tasks", "W4-H-T09.json"), "[]");
    const { snapshot } = await adapterFor(root).refresh();
    expect(snapshot.source.state).toBe("DEGRADED");
    expect(snapshot.source.diagnostics.join(" ")).toMatch(/runner\.json is unreadable \(corrupt JSON\)/);
    expect(snapshot.source.diagnostics.join(" ")).toMatch(/1 task file/);
    expect(snapshot.work.task).toBeNull();
  });

  it("never writes, creates or touches anything under the root", async () => {
    const root = makeRoot();
    fs.rmSync(path.join(root, "queue", "tasks"), { recursive: true }); // the orchestrator's own reader would re-create this
    const before = fingerprint(path.dirname(root));
    const a = adapterFor(root);
    await a.refresh();
    await a.refresh();
    expect(fingerprint(path.dirname(root))).toEqual(before);
  });

  it("never reads credential files even inside the root", async () => {
    const root = makeRoot();
    const read = fs.readFileSync;
    const touched: string[] = [];
    (fs as { readFileSync: typeof fs.readFileSync }).readFileSync = ((p: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
      touched.push(String(p));
      return (read as (...x: unknown[]) => unknown)(p, ...rest);
    }) as typeof fs.readFileSync;
    try {
      await adapterFor(root).refresh();
    } finally {
      (fs as { readFileSync: typeof fs.readFileSync }).readFileSync = read;
    }
    expect(touched.some((p) => p.endsWith(".env"))).toBe(false);
    expect(touched.length).toBeGreaterThan(0);
  });
});
