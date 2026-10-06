// DEMO adapter: a scripted, looping story told entirely through canonical events. Everything it produces is
// labelled demo (source.mode = "demo", ids prefixed "demo-", metadata.demo = true), and it is only constructed when
// DATA_SOURCE=demo. Its control hooks (demoContinue / demoStop / demoStatus) only move this script; they never run
// a command — the control plane labels their results DEMO.
import { applyEvent } from "../../shared/reducer";
import { emptySnapshot, type GovernorState, type Handoff, type NextAction, type Snapshot } from "../../shared/snapshot";
import { PROVIDERS, type OfficeEvent, type ProviderId } from "../../shared/events";
import { computeGovernor, type LedgerCall } from "../../shared/governor";
import { EventStore } from "../event-store";
import { Listeners, type AdapterUpdate, type OrchestratorAdapter, type TaskSummary } from "../adapter";
import type { RunResult } from "../control/runner";

type Step = { after: number; next?: string; nextKind?: NextAction["kind"] } & Omit<OfficeEvent, "id" | "timestamp">;

const W = 9; // a wave number that does not exist in the roadmap, so demo data can never be mistaken for real work
const S = "DEMO-S1";
const T1 = "DEMO-T01";
const T2 = "DEMO-T02";
const T3 = "DEMO-T03";
const T4 = "DEMO-T04";
const BLOCK_REASON = "Claude Manager BLOCK: sonraki adım bir production credential gerektiriyor";
const BLOCK_DECISION = 'Demo: credential sorusuna karar verin, sonra "devam et" deyin';

/** The demo tasks' own titles: the task message the team view shows (a real source reads queue/tasks/<id>.json › title). */
export const DEMO_TASK_TITLES: Record<string, string> = {
  [T1]: "Demo: form doğrulamasını yardımcı fonksiyona taşı",
  [T2]: "Demo: doğrulama hata mesajlarını Türkçeleştir",
  [T3]: "Demo: yardımcı fonksiyona birim testleri ekle",
  [T4]: "Demo: oturum yenileme akışındaki yarış durumunu düzelt (HIGH)",
};

/** The demo's Budget/Limit Governor block — the same shape and defaults as config/orchestration.json › governor. */
export const DEMO_GOVERNOR_CONFIG = {
  windowHours: 5,
  workers: { claude: 1, gemini: 2, codex: 1 },
  budget: { claude: { callsPerWindow: 60, managerReserve: 8, conserveAtPercent: 60 }, codex: { callsPerWindow: 30 } },
  conserve: { claudeFallbackAfterMinutes: 10 },
};
const DEMO_SLOTS = 3;

function demoHandoffOf(taskId: string, provider: ProviderId, files: string[], commit: string, tests: Handoff["tests"], decisions: string[], next: string | null, attempt: number): Handoff {
  return { taskId, provider, role: "IMPLEMENTER", status: "done", changedFiles: files, tests, commit, decisions, risks: ["Demo: işaretlenen risk yok"], reviewerNeeds: [], nextDependency: next, attempt, derivedFrom: "demo script" };
}

const demoHandoff: Handoff = {
  ...demoHandoffOf(
    T1,
    "claude",
    ["demo/feature.ts", "demo/feature.test.ts"],
    "d3e40c1",
    [
      { name: "typecheck", status: "pass" },
      { name: "unit", status: "pass" },
      { name: "independent tester (gemini)", status: "pass" },
    ],
    ["Escalated gemini → claude after 2 failure(s)", "Demo: public imza korundu, doğrulama yardımcı fonksiyona taşındı"],
    T2,
    3,
  ),
  reviewerNeeds: ["Demo: yardımcı fonksiyonun adını onaylayın"],
};
const handoffT2 = demoHandoffOf(T2, "gemini", ["demo/messages.ts"], "5b7f2e0", [{ name: "unit", status: "pass" }, { name: "independent tester (codex)", status: "pass" }], ["Demo: mesaj anahtarları değişmedi"], null, 1);
const handoffT3 = demoHandoffOf(T3, "gemini", ["demo/feature.test.ts"], "9ac01f6", [{ name: "unit", status: "pass" }, { name: "independent tester (codex)", status: "pass" }], ["Demo: yalnız test dosyası değişti"], null, 1);
const handoffT4 = demoHandoffOf(T4, "claude", ["demo/session.ts", "demo/session.test.ts"], "e41b9d3", [{ name: "typecheck", status: "pass" }, { name: "unit", status: "pass" }, { name: "independent tester (gemini)", status: "pass" }], ["Demo: yenileme isteği tek uçuşa indirildi (deep)"], null, 1);

/** The script. `after` is the pause (ms at speed 1) before the step fires. */
export const DEMO_SCRIPT: Step[] = [
  // NOTE: tests pin two checkpoints — Gemini implements after 17 steps, the structured handoff exists after 38.
  { after: 400, event: "SUPERVISOR_STARTED", provider: "supervisor", status: "STARTING", message: "continuous session granted (demo)", next: "Supervisor başlıyor: ilk heartbeat bekleniyor", nextKind: "STARTING" },
  { after: 1600, event: "SUPERVISOR_ALIVE", provider: "supervisor", message: "supervisor heartbeat (demo)", next: "Sonraki slice aranıyor → Manager incelemesi", nextKind: "DISCOVERING" },
  { after: 500, event: "PROVIDER_READY", provider: "codex", message: "idle — no work routed" },
  { after: 500, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W, message: "analysing roadmap + commit evidence", next: "Sonraki slice aranıyor (Gemini öneriyor) → Manager incelemesi", nextKind: "DISCOVERING" },
  { after: 3200, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: S, message: `proposed ${S}` },
  { after: 500, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", wave: W, slice: S, message: "Claude Manager reviews the proposal", next: "Claude Manager önerilen slice'ı inceliyor", nextKind: "LEAD_REVIEW" },
  { after: 2800, event: "LEAD_ACCEPTED", provider: "claude", wave: W, slice: S, message: "ACCEPT", next: `${S} planlanıyor (Gemini) → Manager plan incelemesi`, nextKind: "PLANNING" },
  { after: 700, event: "PLAN_STARTED", provider: "gemini", wave: W, slice: S },
  { after: 3000, event: "PLAN_APPROVED", provider: "gemini", wave: W, slice: S, message: "4 tasks queued · Manager: T02/T03 independent (parallel), T04 HIGH → claude, deep", next: `4 açık görev — runner sıradaki olarak ${T1} alır`, nextKind: "PIPELINE" },
  { after: 300, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T1 },
  { after: 120, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T2 },
  { after: 120, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T3 },
  { after: 120, event: "TASK_QUEUED", provider: "system", wave: W, slice: S, task: T4 },
  { after: 500, event: "TASK_STARTED", provider: "system", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "WORKTREE_CREATED", provider: "system", task: T1, worktree: "slot-1" },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T1, attempt: 1, worker: "gemini#1", message: "implementer → gemini#1" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", wave: W, slice: S, task: T1, attempt: 1, maxAttempts: 3, worktree: "slot-1", worker: "gemini#1", metadata: { depth: "standard" }, next: `Gemini bekleniyor: ${T1} uyguluyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3600, event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER", task: T1, attempt: 1, fromProvider: "gemini", toProvider: "claude", message: "tester → claude (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 1, maxAttempts: 3, next: `Claude bekleniyor: ${T1} test ediyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2800, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 1, message: "typecheck" },
  { after: 500, event: "RETRY", provider: "gemini", task: T1, attempt: 2, maxAttempts: 3, worker: "gemini#1", message: "attempt 2/3", next: `Retry planlandı: ${T1} deneme 2/3`, nextKind: "RETRY_SCHEDULED" },
  { after: 1800, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T1, attempt: 2, maxAttempts: 3, worktree: "slot-1", worker: "gemini#1", metadata: { depth: "standard" }, next: `Gemini bekleniyor: ${T1} uyguluyor (deneme 2/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3200, event: "AGENT_ASSIGNED", provider: "claude", role: "TESTER", task: T1, attempt: 2, fromProvider: "gemini", toProvider: "claude", message: "tester → claude (after gemini)" },
  { after: 300, event: "TEST_STARTED", provider: "claude", role: "TESTER", task: T1, attempt: 2, maxAttempts: 3, next: `Claude bekleniyor: ${T1} test ediyor (deneme 2/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2600, event: "TEST_FAILED", provider: "claude", task: T1, attempt: 2, message: "unit: 2 failing" },
  { after: 500, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", task: T1, attempt: 2, maxAttempts: 3, message: "Manager triage after Gemini's second failure", next: `Claude Manager triage yapıyor: ${T1}`, nextKind: "LEAD_REVIEW" },
  { after: 2800, event: "ESCALATION", provider: "claude", task: T1, attempt: 3, maxAttempts: 3, fromProvider: "gemini", toProvider: "claude", message: "Manager triage: TAKEOVER" },
  { after: 2400, event: "IMPLEMENTATION_STARTED", provider: "claude", role: "IMPLEMENTER", task: T1, attempt: 3, maxAttempts: 3, worktree: "slot-1", worker: "claude#1", metadata: { takeover: true, depth: "standard" }, next: `Claude bekleniyor: ${T1} uyguluyor (deneme 3/3, takeover)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 3800, event: "AGENT_ASSIGNED", provider: "gemini", role: "TESTER", task: T1, attempt: 3, fromProvider: "claude", toProvider: "gemini", message: "tester → gemini (after claude)" },
  { after: 300, event: "TEST_STARTED", provider: "gemini", role: "TESTER", task: T1, attempt: 3, maxAttempts: 3, next: `Gemini bekleniyor: ${T1} test ediyor (deneme 3/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "TEST_PASSED", provider: "gemini", task: T1, message: "typecheck · unit" },
  { after: 500, event: "REVIEW_STARTED", provider: "gemini", role: "REVIEWER", task: T1, next: `${T1} üzerinde review + spec guardian`, nextKind: "PIPELINE" },
  { after: 400, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T1 },
  { after: 2800, event: "REVIEW_ACCEPTED", provider: "gemini", task: T1 },
  { after: 500, event: "SPEC_ACCEPTED", provider: "codex", task: T1, next: "Integration branch'e commit", nextKind: "PIPELINE" },
  { after: 700, event: "COMMIT_CREATED", provider: "system", task: T1, commit: "d3e40c1a9b", message: `${T1}: demo change` },
  { after: 300, event: "HANDOFF_CREATED", provider: "claude", task: T1, attempt: 3, worker: "claude#1", fromProvider: "claude", toProvider: "gemini", message: `handoff for ${T2}`, metadata: { handoff: demoHandoff, summary: "Doğrulama yardımcı fonksiyona taşındı; typecheck, unit ve bağımsız test geçti", next: { action: "none", to: null } } },
  { after: 300, event: "TASK_DONE", provider: "claude", task: T1, worker: "claude#1" },
  { after: 1200, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 500, event: "PROVIDER_COOLDOWN", provider: "claude", message: "rate_limit", metadata: { untilOffsetMs: 16_000 }, next: `Provider cooldown (Claude, rate limit) — ${T2} ve ${T3} Gemini'de paralel başlar`, nextKind: "COOLDOWN" },
  { after: 900, event: "TASK_STARTED", provider: "system", task: T2, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T2, attempt: 1, worker: "gemini#1", message: "implementer → gemini#1" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T2, attempt: 1, maxAttempts: 3, worktree: "slot-1", worker: "gemini#1", metadata: { depth: "standard" }, next: `Gemini bekleniyor: ${T2} uyguluyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 600, event: "TASK_STARTED", provider: "system", task: T3, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "AGENT_ASSIGNED", provider: "gemini", role: "IMPLEMENTER", task: T3, attempt: 1, worker: "gemini#2", message: "implementer → gemini#2 (parallel: independent files)" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "gemini", role: "IMPLEMENTER", task: T3, attempt: 1, maxAttempts: 3, worktree: "slot-2", worker: "gemini#2", metadata: { depth: "light" }, next: `2 Gemini worker paralel: ${T2} (gemini#1), ${T3} (gemini#2)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 500, event: "GOVERNOR_WAIT", provider: "system", task: T4, status: "availability", message: "claude cooling down (rate_limit) — HIGH work waits for a Claude worker instead of moving to a cheaper one", metadata: { kind: "availability" } },
  { after: 3000, event: "AGENT_ASSIGNED", provider: "codex", role: "TESTER", task: T2, attempt: 1, message: "tester → codex (after gemini#1)" },
  { after: 300, event: "TEST_STARTED", provider: "codex", role: "TESTER", task: T2, attempt: 1, maxAttempts: 3, next: `Codex bekleniyor: ${T2} test ediyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "TEST_PASSED", provider: "codex", task: T2 },
  { after: 400, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T2 },
  { after: 2000, event: "SPEC_ACCEPTED", provider: "codex", task: T2 },
  { after: 700, event: "PROVIDER_READY", provider: "claude", message: "cooldown over" },
  { after: 300, event: "REVIEW_STARTED", provider: "claude", role: "REVIEWER", task: T2, next: `Claude bekleniyor: ${T2} inceliyor`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2400, event: "REVIEW_ACCEPTED", provider: "claude", task: T2 },
  { after: 500, event: "COMMIT_CREATED", provider: "system", task: T2, commit: "5b7f2e08c4", message: `${T2}: demo change` },
  { after: 200, event: "HANDOFF_CREATED", provider: "gemini", task: T2, attempt: 1, worker: "gemini#1", message: `handoff for ${T2}`, metadata: { handoff: handoffT2, summary: "Hata mesajları Türkçeleşti; anahtarlar değişmedi, bağımsız test geçti", next: { action: "none", to: null } } },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T2, worker: "gemini#1" },
  { after: 400, event: "TASK_STARTED", provider: "system", task: T4, attempt: 1, maxAttempts: 3 },
  { after: 300, event: "AGENT_ASSIGNED", provider: "claude", role: "IMPLEMENTER", task: T4, attempt: 1, worker: "claude#1", message: "implementer → claude#1 (HIGH, deep)" },
  { after: 200, event: "IMPLEMENTATION_STARTED", provider: "claude", role: "IMPLEMENTER", task: T4, attempt: 1, maxAttempts: 3, worktree: "slot-1", worker: "claude#1", metadata: { depth: "deep" }, next: `Claude bekleniyor: ${T4} uyguluyor (deneme 1/3, deep)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 1800, event: "AGENT_ASSIGNED", provider: "codex", role: "TESTER", task: T3, attempt: 1, message: "tester → codex (after gemini#2)" },
  { after: 300, event: "TEST_STARTED", provider: "codex", role: "TESTER", task: T3, attempt: 1, maxAttempts: 3, next: `Codex bekleniyor: ${T3} test ediyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2200, event: "TEST_PASSED", provider: "codex", task: T3 },
  { after: 400, event: "REVIEW_STARTED", provider: "codex", role: "REVIEWER", task: T3, message: "Claude is implementing: Codex verifies Gemini's work", next: `${T3} üzerinde review (Codex)`, nextKind: "PIPELINE" },
  { after: 2400, event: "REVIEW_ACCEPTED", provider: "codex", task: T3 },
  { after: 500, event: "COMMIT_CREATED", provider: "system", task: T3, commit: "9ac01f6e2d", message: `${T3}: demo change` },
  { after: 200, event: "HANDOFF_CREATED", provider: "gemini", task: T3, attempt: 1, worker: "gemini#2", message: `handoff for ${T3}`, metadata: { handoff: handoffT3, summary: "Yardımcı fonksiyona 6 birim testi eklendi; yalnız test dosyası değişti", next: { action: "none", to: null } } },
  { after: 200, event: "TASK_DONE", provider: "gemini", task: T3, worker: "gemini#2" },
  { after: 1600, event: "AGENT_ASSIGNED", provider: "gemini", role: "TESTER", task: T4, attempt: 1, fromProvider: "claude", toProvider: "gemini", message: "tester → gemini (after claude#1)" },
  { after: 300, event: "TEST_STARTED", provider: "gemini", role: "TESTER", task: T4, attempt: 1, maxAttempts: 3, next: `Gemini bekleniyor: ${T4} test ediyor (deneme 1/3)`, nextKind: "WAITING_FOR_PROVIDER" },
  { after: 2200, event: "TEST_PASSED", provider: "gemini", task: T4 },
  { after: 300, event: "SPEC_REVIEW_STARTED", provider: "codex", role: "SPEC_GUARDIAN", task: T4 },
  { after: 2000, event: "SPEC_ACCEPTED", provider: "codex", task: T4 },
  { after: 500, event: "COMMIT_CREATED", provider: "system", task: T4, commit: "e41b9d3f70", message: `${T4}: demo change` },
  { after: 200, event: "HANDOFF_CREATED", provider: "claude", task: T4, attempt: 1, worker: "claude#1", message: `handoff for ${T4}`, metadata: { handoff: handoffT4, summary: "Yenileme isteği tek uçuşa indirildi; yarış testi eklendi, tüm kapılar geçti", next: { action: "none", to: null } } },
  { after: 200, event: "TASK_DONE", provider: "claude", task: T4, worker: "claude#1" },
  { after: 400, event: "SLICE_DONE", provider: "supervisor", wave: W, slice: S, message: `${S} complete`, next: "Kuyruk boş — supervisor sonraki slice'ı arar", nextKind: "QUEUE_EMPTY" },
  { after: 700, event: "PROVIDER_READY", provider: "gemini" },
  { after: 100, event: "PROVIDER_READY", provider: "claude" },
  { after: 100, event: "PROVIDER_READY", provider: "codex" },
  { after: 7000, event: "SLICE_DISCOVERY_STARTED", provider: "gemini", wave: W, next: "Sonraki slice aranıyor (Gemini öneriyor) → Manager incelemesi", nextKind: "DISCOVERING" },
  { after: 2800, event: "SLICE_PROPOSED", provider: "gemini", wave: W, slice: "DEMO-S2" },
  { after: 400, event: "LEAD_REVIEW_STARTED", provider: "claude", role: "LEAD", wave: W, slice: "DEMO-S2", next: "Claude Manager önerilen slice'ı inceliyor", nextKind: "LEAD_REVIEW" },
  { after: 300, event: "PROVIDER_READY", provider: "gemini" },
  { after: 2400, event: "LEAD_BLOCKED", provider: "claude", wave: W, slice: "DEMO-S2", message: BLOCK_REASON, metadata: { category: "needs-human", humanDecision: BLOCK_DECISION } },
  { after: 200, event: "BLOCKED", provider: "supervisor", wave: W, slice: "DEMO-S2", message: BLOCK_REASON, metadata: { category: "needs-human", humanDecision: BLOCK_DECISION }, next: `İnsan kararı: ${BLOCK_DECISION}`, nextKind: "BLOCKED" },
  { after: 16_000, event: "SUPERVISOR_PAUSED", provider: "supervisor", message: "demo loop restarts" },
];

/** A measured "call" in the demo story: every role start by a provider (the LEAD role is the Manager's). */
const CALL_EVENTS = new Set<OfficeEvent["event"]>(["SLICE_DISCOVERY_STARTED", "LEAD_REVIEW_STARTED", "PLAN_STARTED", "IMPLEMENTATION_STARTED", "TEST_STARTED", "REVIEW_STARTED", "SPEC_REVIEW_STARTED"]);

function initialDemoSnapshot(): Snapshot {
  const s = emptySnapshot("demo", "DEMO DATA");
  s.source.state = "ONLINE";
  s.source.diagnostics = ["Scripted demo story. Nothing here comes from a real orchestrator."];
  s.supervisor = { status: "IDLE", phase: null, heartbeatAt: null, alive: false, stopRequested: false, runnerAlive: false };
  s.queue = { ready: 0, running: 0, done: 0, blocked: 0, pending: 0, failed: 0, total: 0 };
  s.metrics = { retries: 0, escalations: 0, commits: 0 };
  s.session.iterations = 0;
  s.policy = { continuousEnabled: true };
  s.nextAction = { kind: "READY_TO_CONTINUE", text: "Demo: senaryo birazdan başlıyor" };
  s.nextExpectedAction = s.nextAction.text;
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) {
    s.providers[p].health = "READY";
    s.providers[p].callsThisSession = 0;
  }
  s.git.integrationBranch = "demo/integration";
  s.taskTitles = { ...DEMO_TASK_TITLES };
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
  /** The demo's measured calls (role starts) and the governor waits still open, for the Budget/Limit Governor panel. */
  private calls: LedgerCall[] = [];
  private waits = new Map<string, GovernorState["waits"][number]>();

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
    this.observeGovernor(ev);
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

  /** The governor records of the story: a role start is a measured call; a GOVERNOR_WAIT holds until the task starts. */
  private observeGovernor(ev: OfficeEvent): void {
    const p = (PROVIDERS as readonly string[]).includes(ev.provider ?? "") ? (ev.provider as ProviderId) : null;
    if (p && CALL_EVENTS.has(ev.event)) this.calls.push({ at: Date.parse(ev.timestamp), provider: p, kind: ev.role === "LEAD" ? "manager" : "worker" });
    if (ev.event === "GOVERNOR_WAIT" && ev.task) this.waits.set(ev.task, { task: ev.task, kind: ev.status ?? "wait", reason: ev.message ?? "", at: ev.timestamp });
    if ((ev.event === "TASK_STARTED" || ev.event === "TASK_DONE") && ev.task) this.waits.delete(ev.task);
    if (ev.event === "SUPERVISOR_STOPPED") this.waits.clear();
  }

  private governor(now: number): GovernorState | null {
    const cooldowns: Partial<Record<ProviderId, { until: string; reason: string | null }>> = {};
    for (const p of PROVIDERS) {
      const st = this.snapshot.providers[p];
      if (st.cooldownUntil) cooldowns[p] = { until: st.cooldownUntil, reason: st.cooldownReason };
    }
    return computeGovernor({ config: DEMO_GOVERNOR_CONFIG, managerProvider: "claude", slots: DEMO_SLOTS, calls: this.calls, cooldowns, waits: [...this.waits.values()].reverse(), now });
  }

  private restart(): void {
    const paused = this.snapshot.supervisor.status === "PAUSED";
    this.stepIndex = 0;
    this.loop++;
    this.snapshot = initialDemoSnapshot();
    this.calls = [];
    this.waits.clear();
    if (paused) {
      // a clean slate for the next loop, but the office keeps showing the pause until the next session starts
      this.snapshot.supervisor.status = "PAUSED";
      this.snapshot.nextAction = { kind: "PAUSED", text: "Duraklatıldı — demo senaryosu birazdan yeniden başlar" };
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
    this.publish({ event: "GRACEFUL_STOP_STARTED", provider: "supervisor", message: "demo: stop requested — finishing the current step" }, { text: "Güvenli durdurma: mevcut adım güvenli noktada biter; yeni iş alınmaz", kind: "STOPPING" });
    const schedule = this.opts.schedule ?? ((fn, d) => setTimeout(fn, d));
    return new Promise((resolve) => {
      schedule(() => {
        // as the orchestrator does: an in-flight task that did not finish is re-queued with its attempt refunded
        const inFlight = this.snapshot.work.task;
        if (inFlight && (this.snapshot.queue?.running ?? 0) > 0) this.publish({ event: "TASK_QUEUED", provider: "system", task: inFlight, message: "requeued: stop requested — attempt refunded (demo)" });
        for (const p of ["claude", "gemini", "codex"] as ProviderId[]) if (this.snapshot.providers[p].health !== "COOLDOWN") this.publish({ event: "PROVIDER_READY", provider: p, message: "demo: step finished at a safe point" });
        this.publish({ event: "SUPERVISOR_STOPPED", provider: "supervisor", message: "demo: stopped at a safe point" }, { text: "Durdu — insan devralabilir (safe for human takeover). DEVAM ET (demo) senaryoyu yeniden başlatır", kind: "STOPPED" });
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
    s.governor = this.governor(now);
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
