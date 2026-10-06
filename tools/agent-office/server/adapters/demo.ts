// DEMO adapter: a scripted, looping story told entirely through canonical events. Everything it produces is
// labelled demo (source.mode = "demo", ids prefixed "demo-", metadata.demo = true), and it is only constructed when
// DATA_SOURCE=demo. Its control hooks (demoContinue / demoStop / demoStatus) only move this script; they never run
// a command — the control plane labels their results DEMO.
import { applyEvent } from "../../shared/reducer";
import { emptySnapshot, type Handoff, type NextAction, type Snapshot } from "../../shared/snapshot";
import type { OfficeEvent, ProviderId } from "../../shared/events";
import { EventStore } from "../event-store";
import { Listeners, type AdapterUpdate, type OrchestratorAdapter, type TaskSummary } from "../adapter";
import type { RunResult } from "../control/runner";

type Step = { after: number; next?: string; nextKind?: NextAction["kind"] } & Omit<OfficeEvent, "id" | "timestamp">;

const W = 9; // a wave number that does not exist in the roadmap, so demo data can never be mistaken for real work
const S = "DEMO-S1";
const T1 = "DEMO-T01";
const T2 = "DEMO-T02";
const T3 = "DEMO-T03";
const BLOCK_REASON = "Lead Engineer BLOCK: the next step needs a production credential";
const BLOCK_DECISION = 'Demo: decide the credential question, then say "devam et"';

const demoHandoff: Handoff = {
  taskId: T1,
  provider: "claude",
  role: "IMPLEMENTER",
  status: "done",
  changedFiles: ["demo/feature.ts", "demo/feature.test.ts"],
  tests: [
    { name: "typecheck", status: "pass" },
    { name: "unit", status: "pass" },
    { name: "independent tester (gemini)", status: "pass" },
  ],
  commit: "d3e40c1",
  decisions: ["Escalated gemini → claude after 2 failure(s)", "Demo: kept the public signature, moved validation into a helper"],
  risks: ["Demo: none flagged"],
  reviewerNeeds: ["Demo: confirm the helper name"],
  nextDependency: T2,
  attempt: 3,
  derivedFrom: "demo script",
};

/** The script. `after` is the pause (ms at speed 1) before the step fires. */
export const DEMO_SCRIPT: Step[] = [
  // NOTE: tests pin two checkpoints — Gemini implements after 17 steps, the structured handoff exists after 38.
  { after: 400, event: "SUPERVISOR_STARTED", provider: "supervisor", status: "STARTING", message: "continuous session granted (demo)", next: "Supervisor starting: waiting for its first heartbeat", nextKind: "STARTING" },
  { after: 1600, event: "SUPERVISOR_ALIVE", provider: "supervisor", message: "supervisor heartbeat (demo)", next: "Discovering the next slice → Lead review", nextKind: "DISCOVERING" },
  { after: 500, event: "PROVIDER_READY", provider: "codex", message: "idle — no work routed" },
  { after: 500, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W, message: "analysing roadmap + commit evidence", next: "Discovering the next slice (Gemini proposing) → Lead review", nextKind: "DISCOVERING" },
  { after: 3200, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: S, message: `proposed ${S}` },
  { after: 500, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", wave: W, slice: S, message: "Lead review of the proposal", next: "Lead review (Claude) of the proposed slice", nextKind: "LEAD_REVIEW" },
  { after: 2800, event: "LEAD_ACCEPTED", provider: "claude", wave: W, slice: S, message: "ACCEPT", next: `Planning ${S} (Gemini) → Lead plan review`, nextKind: "PLANNING" },
  { after: 700, event: "PLAN_STARTED", provider: "gemini", wave: W, slice: S },
  { after: 3000, event: "PLAN_APPROVED", provider: "gemini", wave: W, slice: S, message: "3 tasks queued", next: `3 open task(s) — the runner claims ${T1} next`, nextKind: "PIPELINE" },
  { after: 300, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T1 },
  { after: 120, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T2 },
  { after: 120, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T3 },
  { after: 500, event: "PROVIDER_READY", provider: "claude" },
  { after: 500, event: "TASK_STARTED", provider: "system", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "WORKTREE_CREATED", provider: "system", task: T1, worktree: "slot-1" },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T1, attempt: 1, message: "implementer → gemini" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3, worktree: "slot-1", next: `Waiting for Gemini: implementing ${T1} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3600, event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER", task: T1, attempt: 1, fromProvider: "gemini", toProvider: "claude", message: "tester → claude (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 1, maxAttempts: 3, next: `Waiting for Claude: testing ${T1} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2800, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 1, message: "typecheck" },
  { after: 500, event: "RETRY", provider: "gemini", task: T1, attempt: 2, maxAttempts: 3, message: "attempt 2/3", next: `Retry scheduled: ${T1} attempt 2/3`, nextKind: "RETRY_SCHEDULED" },
  { after: 1800, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T1, attempt: 2, maxAttempts: 3, worktree: "slot-1", next: `Waiting for Gemini: implementing ${T1} (attempt 2/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3200, event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER", task: T1, attempt: 2, fromProvider: "gemini", toProvider: "claude", message: "tester → claude (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 2, maxAttempts: 3, next: `Waiting for Claude: testing ${T1} (attempt 2/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2600, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 2, message: "unit: 2 failing" },
  { after: 500, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", task: T1, attempt: 2, maxAttempts: 3, message: "Lead triage after Gemini's second failure", next: `Lead triage (Claude) of ${T1}`, nextKind: "LEAD_REVIEW" },
  { after: 2800, event: "ESCALATION", provider: "claude", task: T1, attempt: 3, maxAttempts: 3, fromProvider: "gemini", toProvider: "claude", message: "Lead triage: TAKEOVER" },
  { after: 2400, event: "IMPLEMENTATION_STARTED", provider: "claude", role: "IMPLEMENTER", task: T1, attempt: 3, maxAttempts: 3, worktree: "slot-1", metadata: { takeover: true }, next: `Waiting for Claude: implementing ${T1} (attempt 3/3, takeover)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3800, event: "AGENT_ASSIGNED", provider: "gemini", role: "TESTER", task: T1, attempt: 3, fromProvider: "claude", toProvider: "gemini", message: "tester → gemini (after claude)" },
  { after: 300, event: "TEST_STARTED", provider: "gemini", role: "TESTER", task: T1, attempt: 3, maxAttempts: 3, next: `Waiting for Gemini: testing ${T1} (attempt 3/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "TEST_PASSED", provider: "gemini", task: T1, message: "typecheck · unit" },
  { after: 500, event: "REVIEW_STARTED", provider: "gemini", role: "REVIEWER", task: T1, next: `Review + spec guardian on ${T1}`, nextKind: "PIPELINE" },
  { after: 400, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T1 },
  { after: 2800, event: "REVIEW_ACCEPTED", provider: "gemini", task: T1 },
  { after: 500, event: "SPEC_ACCEPTED", provider: "codex", task: T1, next: "Commit to the integration branch", nextKind: "PIPELINE" },
  { after: 700, event: "COMMIT_CREATED", provider: "system", task: T1, commit: "d3e40c1a9b", message: `${T1}: demo change` },
  { after: 300, event: "HANDOFF_CREATED", provider: "claude", task: T1, fromProvider: "claude", toProvider: "gemini", message: `handoff for ${T2}`, metadata: { handoff: demoHandoff } },
  { after: 300, event: "TASK_DONE", provider: "claude", task: T1 },
  { after: 1200, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 500, event: "PROVIDER_COOLDOWN", provider: "claude", message: "rate_limit", metadata: { untilOffsetMs: 12_500 }, next: `Provider cooldown (Claude, rate limit) — ${T2} starts on Gemini`, nextKind: "COOLDOWN" },
  { after: 900, event: "TASK_STARTED", provider: "system", task: T2, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T2, attempt: 1, message: "implementer → gemini" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T2, attempt: 1, maxAttempts: 3, worktree: "slot-1", next: `Waiting for Gemini: implementing ${T2} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3600, event: "AGENT_ASSIGNED", provider: "codex", role: "TESTER", task: T2, attempt: 1, fromProvider: "gemini", toProvider: "codex", message: "tester → codex (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "codex", role: "TESTER", task: T2, attempt: 1, maxAttempts: 3, next: `Waiting for Codex: testing ${T2} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "TEST_PASSED", provider: "codex", task: T2 },
  { after: 400, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T2 },
  { after: 2000, event: "SPEC_ACCEPTED", provider: "codex", task: T2 },
  { after: 700, event: "PROVIDER_READY", provider: "claude", message: "cooldown over" },
  { after: 300, event: "REVIEW_STARTED", provider: "claude", role: "REVIEWER", task: T2, next: `Waiting for Claude: reviewing ${T2}`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "REVIEW_ACCEPTED", provider: "claude", task: T2 },
  { after: 500, event: "COMMIT_CREATED", provider: "system", task: T2, commit: "5b7f2e08c4", message: `${T2}: demo change`, next: `1 open task(s) — the runner claims ${T3} next`, nextKind: "PIPELINE" },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T2 },
  { after: 500, event: "PROVIDER_READY", provider: "codex" },
  { after: 100, event: "PROVIDER_READY", provider: "claude" },
  { after: 500, event: "TASK_STARTED", provider: "system", task: T3, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T3, attempt: 1, maxAttempts: 3, worktree: "slot-1", next: `Waiting for Gemini: implementing ${T3} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3200, event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER", task: T3, attempt: 1, fromProvider: "gemini", toProvider: "claude", message: "tester → claude (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T3, attempt: 1, maxAttempts: 3, next: `Waiting for Claude: testing ${T3} (attempt 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2200, event: "TEST_PASSED", provider: "claude", task: T3 },
  { after: 400, event: "REVIEW_STARTED", provider: "claude", role: "REVIEWER", task: T3, next: `Review + spec guardian on ${T3}`, nextKind: "PIPELINE" },
  { after: 300, event: "SPEC_REVIEW_STARTED", provider: "gemini", role: "SPEC_GUARDIAN", task: T3 },
  { after: 2400, event: "REVIEW_ACCEPTED", provider: "claude", task: T3 },
  { after: 300, event: "SPEC_ACCEPTED", provider: "gemini", task: T3 },
  { after: 500, event: "COMMIT_CREATED", provider: "system", task: T3, commit: "9ac01f6e2d", message: `${T3}: demo change` },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T3 },
  { after: 400, event: "SLICE_DONE", provider: "supervisor", wave: W, slice: S, message: `${S} complete`, next: "Queue empty — the supervisor discovers the next slice", nextKind: "QUEUE_EMPTY" },
  { after: 700, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "claude" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 7000, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W, next: "Discovering the next slice (Gemini proposing) → Lead review", nextKind: "DISCOVERING" },
  { after: 2800, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: "DEMO-S2" },
  { after: 400, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", wave: W, slice: "DEMO-S2", next: "Lead review (Claude) of the proposed slice", nextKind: "LEAD_REVIEW" },
  { after: 300, event: "PROVIDER_READY", provider: "gemini" },
  { after: 2400, event: "LEAD_BLOCKED", provider: "claude", wave: W, slice: "DEMO-S2", message: BLOCK_REASON, metadata: { category: "needs-human", humanDecision: BLOCK_DECISION } },
  { after: 200, event: "BLOCKED", provider: "supervisor", wave: W, slice: "DEMO-S2", message: BLOCK_REASON, metadata: { category: "needs-human", humanDecision: BLOCK_DECISION }, next: `Human decision: ${BLOCK_DECISION}`, nextKind: "BLOCKED" },
  { after: 16_000, event: "SUPERVISOR_PAUSED", provider: "supervisor", message: "demo loop restarts" },
];

function initialDemoSnapshot(): Snapshot {
  const s = emptySnapshot("demo", "DEMO DATA");
  s.source.state = "ONLINE";
  s.source.diagnostics = ["Scripted demo story. Nothing here comes from a real orchestrator."];
  s.supervisor = { status: "IDLE", phase: null, heartbeatAt: null, alive: false, stopRequested: false, runnerAlive: false };
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.metrics = { retries: 0, escalations: 0, commits: 0 };
  s.session.iterations = 0;
  s.policy = { continuousEnabled: true };
  s.nextAction = { kind: "READY_TO_CONTINUE", text: "Demo: the scripted story starts in a moment" };
  s.nextExpectedAction = s.nextAction.text;
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) {
    s.providers[p].health = "READY";
    s.providers[p].callsThisSession = 0;
  }
  s.git.integrationBranch = "demo/integration";
  return s;
}

/** How long a demo graceful stop lets the in-flight step "finish" before everyone is idle (ms at speed 1). */
export const DEMO_STOP_MS = 5000;
/** How long the office stays PAUSED between two loops of the story (ms at speed 1). */
export const DEMO_LOOP_GAP_MS = 5000;

export class DemoAdapter implements OrchestratorAdapter {
  readonly mode = "demo" as const;
  private snapshot = initialDemoSnapshot();
  private readonly store: EventStore;
  private readonly listeners = new Listeners<AdapterUpdate>();
  private timer: NodeJS.Timeout | null = null;
  private stepIndex = 0;
  private loop = 0;
  private seq = 0;
  /** Set by a demo graceful stop: the story waits for a demo CONTINUE. */
  private halted = false;
  private loopGap = false;

  constructor(
    private readonly opts: { speed?: number; maxEvents?: number; now?: () => number; schedule?: (fn: () => void, ms: number) => NodeJS.Timeout } = {},
  ) {
    this.store = new EventStore(opts.maxEvents ?? 1000);
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  private get speed(): number {
    return this.opts.speed ?? 1;
  }

  async start(): Promise<void> {
    this.scheduleNext();
  }

  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private sessionId(): string {
    return `demo-session-${this.loop}`;
  }

  /** Applies one event to the demo state and publishes it. */
  private publish(partial: Omit<OfficeEvent, "id" | "timestamp">, next?: { text: string; kind: NextAction["kind"] }): OfficeEvent {
    const ts = new Date(this.now()).toISOString();
    const metadata = { ...(partial.metadata ?? {}) } as Record<string, unknown>;
    if (typeof metadata.untilOffsetMs === "number") {
      metadata.until = new Date(this.now() + metadata.untilOffsetMs / this.speed).toISOString();
      delete metadata.untilOffsetMs;
    }
    if (partial.event === "SUPERVISOR_STARTED") metadata.sessionId = this.sessionId();
    const ev: OfficeEvent = { ...partial, metadata: { ...metadata, demo: true }, id: `demo-${this.loop}-${String(this.seq++).padStart(4, "0")}`, timestamp: ts };
    const res = this.store.add([ev]);
    this.snapshot = applyEvent(this.snapshot, ev);
    if (next) {
      this.snapshot.nextAction = { kind: next.kind, text: next.text };
      this.snapshot.nextExpectedAction = next.text;
    }
    this.snapshot.session.iterations = (this.snapshot.session.iterations ?? 0) + 1;
    this.listeners.emit({ snapshot: this.getSnapshot(), events: res.added });
    return ev;
  }

  /** Fires the next scripted step immediately (used by tests and by the scheduler). */
  tick(): OfficeEvent {
    const step = DEMO_SCRIPT[this.stepIndex]!;
    const { after: _after, next, nextKind, ...rest } = step;
    const ev = this.publish(rest, next ? { text: next, kind: nextKind ?? "PIPELINE" } : undefined);
    this.stepIndex++;
    if (this.stepIndex >= DEMO_SCRIPT.length) this.restart();
    return ev;
  }

  private restart(): void {
    const paused = this.snapshot.supervisor.status === "PAUSED";
    this.stepIndex = 0;
    this.loop++;
    this.snapshot = initialDemoSnapshot();
    if (paused) {
      // a clean slate for the next loop, but the office keeps showing the pause until the next session starts
      this.snapshot.supervisor.status = "PAUSED";
      this.snapshot.nextAction = { kind: "PAUSED", text: "Paused — the demo story restarts in a moment" };
      this.snapshot.nextExpectedAction = this.snapshot.nextAction.text;
      this.loopGap = true;
    }
  }

  private scheduleNext(): void {
    if (this.halted) return;
    const step = DEMO_SCRIPT[this.stepIndex]!;
    const ms = (this.loopGap ? DEMO_LOOP_GAP_MS : step.after) / this.speed;
    this.loopGap = false;
    const schedule = this.opts.schedule ?? ((fn, d) => setTimeout(fn, d));
    this.timer = schedule(() => {
      this.tick();
      this.scheduleNext();
    }, ms);
  }

  /* ---------------------------------------------------------- demo control (no command is ever run) ---- */

  /** DEMO CONTINUE: a new demo session starts the story from the top. */
  async demoContinue(): Promise<RunResult> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.halted = false;
    if (this.stepIndex !== 0) this.restart();
    this.scheduleNext();
    return { exitCode: 0, output: "[DEMO] npm run agents:continue was NOT executed.\n[DEMO] continuous session granted · supervisor running in the background (demo story restarts)" };
  }

  /** DEMO GRACEFUL STOP: nothing new starts; the in-flight step "finishes", then everyone is idle and stopped. */
  demoStop(): Promise<RunResult> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.halted = true;
    this.publish({ event: "GRACEFUL_STOP_STARTED", provider: "supervisor", message: "demo: stop requested — finishing the current step" }, { text: "Graceful stop: the current step finishes at a safe point; nothing new is claimed", kind: "STOPPING" });
    const schedule = this.opts.schedule ?? ((fn, d) => setTimeout(fn, d));
    return new Promise((resolve) => {
      schedule(() => {
        // as the orchestrator does: an in-flight task that did not finish is re-queued with its attempt refunded
        const inFlight = this.snapshot.work.task;
        if (inFlight && (this.snapshot.queue?.running ?? 0) > 0) this.publish({ event: "TASK_QUEUED", provider: "system", task: inFlight, message: "requeued: stop requested — attempt refunded (demo)" });
        for (const p of ["claude", "gemini", "codex"] as ProviderId[]) if (this.snapshot.providers[p].health !== "COOLDOWN") this.publish({ event: "PROVIDER_READY", provider: p, message: "demo: step finished at a safe point" });
        this.publish({ event: "SUPERVISOR_STOPPED", provider: "supervisor", message: "demo: stopped at a safe point" }, { text: 'Stopped — safe for human takeover. CONTINUE (demo) restarts the story', kind: "STOPPED" });
        resolve({
          exitCode: 0,
          output: ["[DEMO] npm run agents:stop was NOT executed.", "[DEMO] stop marker written — graceful", "", "SAFE FOR HUMAN TAKEOVER", "=======================", "  ✓ no runner process alive", "  ✓ no supervisor alive", "  ✓ no task in flight (running/testing/review)", "  (demo state — nothing real was checked)"].join("\n"),
        });
      }, DEMO_STOP_MS / this.speed);
    });
  }

  async demoStatus(): Promise<RunResult> {
    const s = this.getSnapshot();
    const lines = [
      "[DEMO] npm run agents:status was NOT executed — this is the demo story's state.",
      "",
      "AUTOPILOT STATUS (DEMO)",
      "=======================",
      `Continuous session: ${s.supervisor.status}  (${s.session.id ?? "none"})`,
      `Active Wave: ${s.work.wave ?? "-"}   Active Slice: ${s.work.slice ?? "-"}   Active Task: ${s.work.task ?? "-"}`,
      `Tasks done: ${s.queue?.done ?? 0} · running: ${s.queue?.running ?? 0} · ready: ${s.queue?.ready ?? 0} · blocked: ${s.queue?.blocked ?? 0}`,
      `Retries: ${s.metrics.retries ?? 0} · Escalations: ${s.metrics.escalations ?? 0} · Commits: ${s.metrics.commits ?? 0}`,
      `Current blocker: ${s.blocker ? s.blocker.reason : "none"}`,
      `Next expected action: ${s.nextAction?.text ?? "-"}`,
    ];
    return { exitCode: 0, output: lines.join("\n") };
  }

  get isHalted(): boolean {
    return this.halted;
  }

  getSnapshot(): Snapshot {
    const s = structuredClone(this.snapshot);
    const now = this.now();
    s.source.readAt = new Date(now).toISOString();
    if (s.supervisor.status === "RUNNING") s.supervisor.heartbeatAt = s.source.readAt;
    s.session.uptimeMs = s.session.startedAt ? Math.max(0, (s.session.stoppedAt ? Date.parse(s.session.stoppedAt) : now) - Date.parse(s.session.startedAt)) : null;
    if (s.supervisor.status === "RUNNING" || s.supervisor.status === "BLOCKED") s.supervisor.phase = s.blocker ? "BLOCKED" : s.work.task ? "RUNNING_QUEUE" : "DISCOVERING";
    s.supervisor.runnerAlive = s.supervisor.status === "RUNNING" && !!s.work.task;
    return s;
  }

  getSession(): Snapshot["session"] {
    return this.getSnapshot().session;
  }

  getTasks(): TaskSummary[] {
    return [];
  }

  getProviders(): Snapshot["providers"] {
    return this.getSnapshot().providers;
  }

  getEventsSince(cursor: string | null) {
    return { events: this.store.since(cursor), cursor: this.store.cursor() };
  }

  subscribe(listener: (u: AdapterUpdate) => void): () => void {
    return this.listeners.add(listener);
  }
}
