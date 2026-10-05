// DEMO adapter: a scripted, looping story told entirely through canonical events. Everything it produces is
// labelled demo (source.mode = "demo", ids prefixed "demo-"), and it is only constructed when DATA_SOURCE=demo.
import { applyEvent } from "../../shared/reducer";
import { emptySnapshot, type Handoff, type Snapshot } from "../../shared/snapshot";
import type { OfficeEvent, ProviderId } from "../../shared/events";
import { EventStore } from "../event-store";
import { Listeners, type AdapterUpdate, type OrchestratorAdapter, type TaskSummary } from "../adapter";

type Step = { after: number; next?: string } & Omit<OfficeEvent, "id" | "timestamp">;

const W = 9; // a wave number that does not exist in the roadmap, so demo data can never be mistaken for real work
const S = "DEMO-S1";
const T1 = "DEMO-T01";
const T2 = "DEMO-T02";
const T3 = "DEMO-T03";

const demoHandoff: Handoff = {
  taskId: T1,
  provider: "claude",
  role: "IMPLEMENTER",
  status: "done",
  changedFiles: ["demo/feature.ts", "demo/feature.test.ts"],
  tests: [
    { name: "typecheck", status: "pass" },
    { name: "unit", status: "pass" },
  ],
  commit: "d3e40c1",
  decisions: ["Demo: kept the public signature, moved validation into a helper"],
  risks: ["Demo: none flagged"],
  reviewerNeeds: ["Demo: confirm the helper name"],
  nextDependency: T2,
};

/** The script. `after` is the pause (ms at speed 1) before the step fires. */
export const DEMO_SCRIPT: Step[] = [
  { after: 400, event: "SUPERVISOR_STARTED", provider: "supervisor", message: "continuous session granted (demo)", metadata: { sessionId: "demo-session" }, next: "Discover the next slice" },
  { after: 900, event: "PROVIDER_READY", provider: "codex", message: "idle — no work routed" },
  { after: 600, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W, message: "analysing roadmap + commit evidence", next: "Gemini proposes a slice" },
  { after: 2600, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: S, message: `proposed ${S}`, next: "Lead Engineer reviews the proposal" },
  { after: 700, event: "LEAD_REVIEW_STARTED", provider: "claude", wave: W, slice: S },
  { after: 2400, event: "LEAD_ACCEPTED", provider: "claude", wave: W, slice: S, message: "ACCEPT", next: "Plan the slice" },
  { after: 600, event: "PLAN_STARTED", provider: "gemini", wave: W, slice: S },
  { after: 2400, event: "PLAN_APPROVED", provider: "gemini", wave: W, slice: S, message: "3 tasks queued", next: `Start ${T1}` },
  { after: 300, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T1 },
  { after: 150, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T2 },
  { after: 150, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T3 },
  { after: 500, event: "PROVIDER_READY", provider: "claude" },
  { after: 300, event: "TASK_STARTED", provider: "system", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "WORKTREE_CREATED", provider: "system", task: T1, worktree: "slot-1" },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T1 },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3, worktree: "slot-1", next: "Tests run after the patch" },
  { after: 3200, event: "PROVIDER_CALL", provider: "gemini", role: "IMPLEMENTER", task: T1 },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 1, maxAttempts: 3 },
  { after: 2600, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 1, message: "typecheck", next: "Retry with a different approach" },
  { after: 400, event: "PROVIDER_READY", provider: "claude" },
  { after: 300, event: "RETRY", provider: "gemini", task: T1, attempt: 2, maxAttempts: 3, message: "attempt 2/3" },
  { after: 1600, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T1, attempt: 2, maxAttempts: 3, worktree: "slot-1" },
  { after: 3000, event: "PROVIDER_CALL", provider: "gemini", role: "IMPLEMENTER", task: T1 },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 2, maxAttempts: 3 },
  { after: 2400, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 2, message: "unit: 2 failing", next: "Lead triage decides" },
  { after: 600, event: "ESCALATION", provider: "claude", task: T1, attempt: 3, maxAttempts: 3, fromProvider: "gemini", toProvider: "claude", message: "Lead triage: TAKEOVER" },
  { after: 2600, event: "IMPLEMENTATION_STARTED", provider: "claude", role: "IMPLEMENTER", task: T1, attempt: 3, maxAttempts: 3, worktree: "slot-1", metadata: { takeover: true }, next: "Independent tester verifies" },
  { after: 3400, event: "PROVIDER_CALL", provider: "claude", role: "IMPLEMENTER", task: T1 },
  { after: 300, event: "TEST_STARTED", provider: "gemini", role: "TESTER", task: T1, attempt: 3, maxAttempts: 3 },
  { after: 2200, event: "TEST_PASSED", provider: "gemini", task: T1, message: "typecheck · unit" },
  { after: 400, event: "REVIEW_STARTED", provider: "gemini", role: "REVIEWER", task: T1 },
  { after: 400, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T1 },
  { after: 2400, event: "REVIEW_ACCEPTED", provider: "gemini", task: T1 },
  { after: 500, event: "SPEC_ACCEPTED", provider: "codex", task: T1, next: "Commit to the integration branch" },
  { after: 600, event: "COMMIT_CREATED", provider: "system", task: T1, commit: "d3e40c1a9b", message: `${T1}: demo change` },
  { after: 200, event: "TASK_DONE", provider: "claude", task: T1 },
  { after: 200, event: "HANDOFF_CREATED", provider: "claude", task: T1, fromProvider: "claude", toProvider: "gemini", message: `handoff for ${T2}`, metadata: { handoff: demoHandoff } },
  { after: 900, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 400, event: "PROVIDER_COOLDOWN", provider: "claude", message: "rate_limit", metadata: { untilOffsetMs: 14_000 }, next: `Start ${T2} while Claude cools down` },
  { after: 800, event: "TASK_STARTED", provider: "system", task: T2, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T2, attempt: 1, maxAttempts: 3, worktree: "slot-1" },
  { after: 3600, event: "PROVIDER_CALL", provider: "gemini", role: "IMPLEMENTER", task: T2 },
  { after: 300, event: "TEST_STARTED", provider: "codex", role: "TESTER", task: T2, attempt: 1, maxAttempts: 3 },
  { after: 2400, event: "TEST_PASSED", provider: "codex", task: T2 },
  { after: 300, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T2 },
  { after: 1800, event: "SPEC_ACCEPTED", provider: "codex", task: T2 },
  { after: 1500, event: "PROVIDER_READY", provider: "claude", message: "cooldown over" },
  { after: 300, event: "REVIEW_STARTED", provider: "claude", role: "REVIEWER", task: T2 },
  { after: 2200, event: "REVIEW_ACCEPTED", provider: "claude", task: T2 },
  { after: 400, event: "COMMIT_CREATED", provider: "system", task: T2, commit: "5b7f2e08c4", message: `${T2}: demo change` },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T2 },
  { after: 600, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 100, event: "PROVIDER_READY", provider: "claude" },
  { after: 500, event: "TASK_STARTED", provider: "system", task: T3, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T3, attempt: 1, maxAttempts: 3, worktree: "slot-1" },
  { after: 3000, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T3, attempt: 1, maxAttempts: 3 },
  { after: 2000, event: "TEST_PASSED", provider: "claude", task: T3 },
  { after: 300, event: "REVIEW_STARTED", provider: "claude", role: "REVIEWER", task: T3 },
  { after: 300, event: "SPEC_REVIEW_STARTED", provider: "gemini", role: "SPEC_GUARDIAN", task: T3 },
  { after: 2200, event: "REVIEW_ACCEPTED", provider: "claude", task: T3 },
  { after: 300, event: "SPEC_ACCEPTED", provider: "gemini", task: T3 },
  { after: 400, event: "COMMIT_CREATED", provider: "system", task: T3, commit: "9ac01f6e2d", message: `${T3}: demo change` },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T3 },
  { after: 300, event: "SLICE_DONE", provider: "supervisor", wave: W, slice: S, message: `${S} complete`, next: "Discover the next slice" },
  { after: 800, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "claude" },
  { after: 400, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W },
  { after: 2400, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: "DEMO-S2" },
  { after: 400, event: "LEAD_REVIEW_STARTED", provider: "claude", wave: W, slice: "DEMO-S2" },
  { after: 2200, event: "LEAD_BLOCKED", provider: "claude", wave: W, slice: "DEMO-S2", message: "Lead Engineer BLOCK: the next step needs a production credential", metadata: { category: "needs-human", humanDecision: "Demo: decide the credential question, then say \"devam et\"" } },
  { after: 200, event: "BLOCKED", provider: "supervisor", message: "Lead Engineer BLOCK: the next step needs a production credential", metadata: { category: "needs-human", humanDecision: "Demo: decide the credential question, then say \"devam et\"" }, next: "Human decision needed (demo)" },
  { after: 9000, event: "SUPERVISOR_PAUSED", provider: "supervisor", message: "demo loop restarts" },
];

function initialDemoSnapshot(): Snapshot {
  const s = emptySnapshot("demo", "DEMO DATA");
  s.source.state = "ONLINE";
  s.source.diagnostics = ["Scripted demo story. Nothing here comes from a real orchestrator."];
  s.supervisor = { status: "IDLE", phase: null, heartbeatAt: null, alive: false, stopRequested: false };
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.metrics = { retries: 0, escalations: 0, commits: 0 };
  s.session.iterations = 0;
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) {
    s.providers[p].health = "READY";
    s.providers[p].callsThisSession = 0;
  }
  s.git.integrationBranch = "demo/integration";
  return s;
}

export class DemoAdapter implements OrchestratorAdapter {
  readonly mode = "demo" as const;
  private snapshot = initialDemoSnapshot();
  private readonly store: EventStore;
  private readonly listeners = new Listeners<AdapterUpdate>();
  private timer: NodeJS.Timeout | null = null;
  private stepIndex = 0;
  private loop = 0;
  private seq = 0;

  constructor(
    private readonly opts: { speed?: number; maxEvents?: number; now?: () => number; schedule?: (fn: () => void, ms: number) => NodeJS.Timeout } = {},
  ) {
    this.store = new EventStore(opts.maxEvents ?? 1000);
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  async start(): Promise<void> {
    this.scheduleNext();
  }

  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Fires the next scripted step immediately (used by tests and by the scheduler). */
  tick(): OfficeEvent {
    const step = DEMO_SCRIPT[this.stepIndex]!;
    const { after: _after, next, ...rest } = step;
    const ts = new Date(this.now()).toISOString();
    const metadata = { ...(rest.metadata ?? {}) } as Record<string, unknown>;
    if (typeof metadata.untilOffsetMs === "number") {
      metadata.until = new Date(this.now() + metadata.untilOffsetMs / (this.opts.speed ?? 1)).toISOString();
      delete metadata.untilOffsetMs;
    }
    const ev: OfficeEvent = { ...rest, metadata: { ...metadata, demo: true }, id: `demo-${this.loop}-${String(this.seq++).padStart(4, "0")}`, timestamp: ts };
    const res = this.store.add([ev]);
    this.snapshot = applyEvent(this.snapshot, ev);
    if (next) this.snapshot.nextExpectedAction = next;
    this.snapshot.session.iterations = (this.snapshot.session.iterations ?? 0) + 1;
    this.stepIndex++;
    if (this.stepIndex >= DEMO_SCRIPT.length) {
      this.stepIndex = 0;
      this.loop++;
      this.snapshot = initialDemoSnapshot();
    }
    this.listeners.emit({ snapshot: this.getSnapshot(), events: res.added });
    return ev;
  }

  private scheduleNext(): void {
    const step = DEMO_SCRIPT[this.stepIndex]!;
    const ms = step.after / (this.opts.speed ?? 1);
    const schedule = this.opts.schedule ?? ((fn, d) => setTimeout(fn, d));
    this.timer = schedule(() => {
      this.tick();
      this.scheduleNext();
    }, ms);
  }

  getSnapshot(): Snapshot {
    const s = structuredClone(this.snapshot);
    const now = this.now();
    s.source.readAt = new Date(now).toISOString();
    if (s.supervisor.status === "RUNNING") s.supervisor.heartbeatAt = s.source.readAt;
    s.session.uptimeMs = s.session.startedAt ? Math.max(0, now - Date.parse(s.session.startedAt)) : null;
    if (s.supervisor.status === "RUNNING" || s.supervisor.status === "BLOCKED") s.supervisor.phase = s.blocker ? "BLOCKED" : s.work.task ? "RUNNING_QUEUE" : "DISCOVERING";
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
