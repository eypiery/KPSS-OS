// Contract test against the REAL orchestrator: the records below are written by the orchestrator's own exported
// writer functions (continuous.mjs, tasks.mjs, router.mjs, store.mjs) into a throw-away AO_RUNTIME_DIR, and the
// local adapter must read them exactly as docs/SOURCE_MAP.md says. If the orchestrator changes a record shape, this
// test fails instead of the office silently showing less. Only two records are written here by hand, because their
// writers are not exported: runner.json (runner.mjs › heartbeat) and provider-health.json (dispatch.mjs › markOutage);
// both copy those writers' literal shapes. The office's own code never imports these modules (see local.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LocalAdapter } from "../server/adapters/local";
import type { OfficeEvent } from "../shared/events";
import { SnapshotSchema, type Snapshot } from "../shared/snapshot";
import { fingerprint } from "./fixtures/make-root";

const ORCH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".agent-orchestration");
const present = fs.existsSync(path.join(ORCH, "scripts", "lib", "continuous.mjs"));

/* eslint-disable @typescript-eslint/no-explicit-any -- the orchestrator is untyped .mjs */
type Lib = Record<string, any>;
const POLICY = { enabled: true, grantedBy: "project-owner", maxSlicesPerSession: 2, maxTasksPerSlice: 4, allowWaveTransition: false };
const TASK = { wave: 4, slice: "W4-H", description: "contract fixture", allowedFiles: ["src/x.ts"], acceptanceCriteria: ["it works"] };
const SHA = "c0ffee1".padEnd(40, "0");

describe.skipIf(!present)("contract with the real orchestrator writers", () => {
  let tmp = "";
  let root = "";
  let prevRuntime: string | undefined;
  let L: { paths: Lib; store: Lib; tasks: Lib; cont: Lib; router: Lib };
  let adapter: LocalAdapter;
  let lease: any;
  const seen: OfficeEvent[] = [];

  const refresh = async (): Promise<Snapshot> => {
    const before = fingerprint(root);
    const { snapshot, events } = await adapter.refresh();
    expect(fingerprint(root)).toEqual(before); // reading never writes
    expect(SnapshotSchema.safeParse(snapshot).success).toBe(true);
    seen.push(...events);
    return snapshot;
  };
  const kinds = () => seen.map((e) => e.event);
  const runnerJson = (active: { id: string; step: string; slot: number }[]) =>
    // runner.mjs › heartbeat writes exactly these keys
    L.store.writeJsonAtomic(path.join(L.paths.dirs.state, "runner.json"), {
      pid: process.pid,
      owner: `runner-contract-${process.pid}`,
      startedAt: L.store.nowIso(),
      heartbeatAt: L.store.nowIso(),
      stopping: false,
      activeWave: 4,
      base: SHA,
      active: active.map((a) => ({ ...a, since: L.store.nowIso() })),
      summary: L.tasks.summarize(),
    });

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ao-contract-"));
    root = path.join(tmp, ".agent-orchestration");
    for (const f of ["config/orchestration.json", "scripts/ao.mjs"]) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.copyFileSync(path.join(ORCH, f), path.join(root, f));
    }
    prevRuntime = process.env.AO_RUNTIME_DIR;
    process.env.AO_RUNTIME_DIR = root; // paths.mjs reads it at import time
    const imp = (m: string) => import(pathToFileURL(path.join(ORCH, "scripts", "lib", m)).href) as Promise<Lib>;
    const [paths, store, tasks, cont, router] = await Promise.all(["paths.mjs", "store.mjs", "tasks.mjs", "continuous.mjs", "router.mjs"].map(imp));
    L = { paths: paths!, store: store!, tasks: tasks!, cont: cont!, router: router! };
    // safety: every runtime directory the writers use must be inside the throw-away root
    for (const k of ["state", "queue", "reports", "logs", "locks"]) expect(path.resolve(L.paths.dirs[k]).startsWith(root + path.sep)).toBe(true);
    adapter = new LocalAdapter({ root, git: async () => null });
  });

  afterAll(() => {
    if (prevRuntime === undefined) delete process.env.AO_RUNTIME_DIR;
    else process.env.AO_RUNTIME_DIR = prevRuntime;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("the owner's grant reads as STARTING until the supervisor's first heartbeat", async () => {
    L.cont.grantSession({ auth: { continuous: POLICY } }, { grantText: "devam et", env: {} });
    const s = await refresh();
    expect(s.supervisor).toMatchObject({ status: "STARTING", phase: "IDLE", stopRequested: false });
    expect(s.source.state).toBe("ONLINE");
    expect(s.session.id).toMatch(/^cs-\d{14}-[0-9a-f]{6}$/);
    expect(kinds()).toContain("SUPERVISOR_STARTED");
  });

  it("a live supervisor lease and a running task map to RUNNING, the task, its step and the implementer", async () => {
    lease = new L.store.LeaseLock(L.cont.supervisorLockFile(), `supervisor-contract-${process.pid}`);
    expect(lease.acquire(5 * 60_000, { pid: process.pid })).toBe(true);
    L.cont.updateSession({ lastHeartbeat: L.store.nowIso(), phase: "RUNNING_QUEUE", activeSlice: "W4-H", currentWave: 4 });
    const t = L.tasks.addTask({ ...TASK, id: "W4-H-T01", title: "Contract task" });
    L.tasks.transition(t, "ready");
    t.attemptCount = 1;
    L.tasks.transition(t, "running", { startedAt: L.store.nowIso(), attemptCount: 1 }, "attempt 1/3");
    L.router.beginExecution(t, 1, "gemini", "MEDIUM");
    runnerJson([{ id: "W4-H-T01", step: "implement", slot: 1 }]);
    // dispatch.mjs › runRole logs exactly this payload
    L.tasks.logEvent("provider.call", { provider: "gemini", role: "implementer", ok: true, errorKind: null, ms: 1200, patchMode: true, task: "W4-H-T01" });

    const s = await refresh();
    expect(s.supervisor).toMatchObject({ status: "RUNNING", alive: true, phase: "RUNNING_QUEUE" });
    expect(s.work).toMatchObject({ wave: 4, slice: "W4-H", task: "W4-H-T01", taskTitle: "Contract task", step: "implement", attempt: 1, maxAttempts: 3 });
    expect(s.providers.gemini).toMatchObject({ health: "WORKING", role: "IMPLEMENTER", activity: "IMPLEMENTING", task: "W4-H-T01", worktree: "slot-1", callsThisSession: 1 });
    expect(s.providers.claude).toMatchObject({ role: null, activity: "IDLE" });
    expect(s.queue).toMatchObject({ running: 1, total: 1 });
    expect(s.nextExpectedAction).toBe("W4-H-T01: implement → scope");
    expect(kinds()).toEqual(expect.arrayContaining(["TASK_QUEUED", "TASK_STARTED", "PROVIDER_CALL", "IMPLEMENTATION_STARTED"]));
  });

  it("gates, review and the orchestrator's commit show up as pipeline events and a commit", async () => {
    const t = L.tasks.loadTask("W4-H-T01");
    L.tasks.transition(t, "testing", {}, "gates");
    runnerJson([{ id: "W4-H-T01", step: "gates:task", slot: 1 }]);
    await refresh();
    L.tasks.transition(t, "review", {}, "reviewer + spec guardian");
    runnerJson([{ id: "W4-H-T01", step: "review", slot: 1 }]);
    await refresh();
    L.tasks.transition(t, "done", { commitHash: SHA, completedAt: L.store.nowIso(), blocker: null, lastFeedback: null }, `committed ${SHA.slice(0, 7)}`);
    L.router.endExecution(t, 1, "done");
    L.tasks.logEvent("task.done", { id: t.id, commit: SHA, provider: "gemini" });
    runnerJson([]);

    const s = await refresh();
    expect(s.queue).toMatchObject({ done: 1, running: 0 });
    expect(s.metrics).toMatchObject({ commits: 1, retries: 0, escalations: 0 });
    expect(s.work.task).toBeNull();
    expect(kinds()).toEqual(expect.arrayContaining(["TEST_STARTED", "REVIEW_STARTED", "TASK_DONE", "COMMIT_CREATED"]));
    expect(seen.find((e) => e.event === "COMMIT_CREATED")).toMatchObject({ task: "W4-H-T01", commit: SHA, provider: "gemini" });
  });

  it("a provider outage, a requeue and the supervisor's back-off are what the office shows", async () => {
    const until = new Date(Date.now() + 5 * 60_000).toISOString();
    // dispatch.mjs › markOutage writes exactly these keys
    L.store.writeJsonAtomic(path.join(L.paths.dirs.state, "provider-health.json"), { claude: { kind: "rate_limit", detail: "usage limit reached", strikes: 1, until, at: L.store.nowIso() } });
    L.tasks.logEvent("provider.outage", { provider: "claude", kind: "rate_limit", waitMinutes: 5 });
    const t = L.tasks.addTask({ ...TASK, id: "W4-H-T02", title: "Second task" });
    L.tasks.transition(t, "ready");
    L.tasks.transition(t, "running", { attemptCount: 1 }, "attempt 1/3");
    L.tasks.transition(t, "ready", {}, "provider outage — retry later");
    L.cont.recordHistory({ type: "backoff", why: "claude rate_limit", waitMs: 60_000, streak: 1 });
    L.cont.updateSession({ phase: "COOLDOWN", cooldownUntil: until, cooldownReason: "claude rate_limit" });

    const s = await refresh();
    expect(s.providers.claude).toMatchObject({ health: "COOLDOWN", activity: "COOLDOWN", cooldownUntil: until, cooldownReason: "rate_limit" });
    expect(s.nextExpectedAction).toBe(`Back-off until ${until} (claude rate_limit)`);
    expect(seen.filter((e) => e.event === "TASK_QUEUED" && e.task === "W4-H-T02").map((e) => e.message)).toContain("requeued: provider outage — retry later");
    expect(kinds()).toEqual(expect.arrayContaining(["PROVIDER_COOLDOWN", "SUPERVISOR_BACKOFF"]));
  });

  it("a hard blocker stops the supervisor and is shown with the human decision", async () => {
    L.cont.blockSession({ kind: "blocked", category: "queue-stuck", reason: "runner exited leaving 1 open task", humanDecision: "inspect the queue" });
    lease.release();

    const s = await refresh();
    expect(s.supervisor.status).toBe("BLOCKED");
    expect(s.blocker).toMatchObject({ category: "queue-stuck", reason: "runner exited leaving 1 open task", humanDecision: "inspect the queue" });
    expect(s.nextExpectedAction).toBe("Human decision: inspect the queue");
    expect(kinds()).toContain("QUEUE_STUCK");
  });

  it("every record the orchestrator wrote was readable: no malformed lines, no rejected events", async () => {
    const s = await refresh();
    expect(adapter.malformed).toEqual({ events: 0, history: 0 });
    expect(s.source.diagnostics).toEqual([]);
    expect(new Set(seen.map((e) => e.id)).size).toBe(seen.length);
  });
});
