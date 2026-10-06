// Pure normalization of the orchestrator's on-disk records (see docs/SOURCE_MAP.md) into the canonical contract.
// Nothing here touches the filesystem; local.ts reads, this module maps. Unknown or missing data stays null.
import crypto from "node:crypto";
import { z } from "zod";
import { PROVIDERS, WORKER_ID, type OfficeEvent, type ProviderId, type Role } from "../../shared/events";
import { HandoffSchema, activityForRole, emptySnapshot, type DryRun, type GovernorState, type Handoff, type NextAction, type ProviderState, type RunnerActive, type Snapshot } from "../../shared/snapshot";

/* ---------------------------------------------------------------- raw record schemas (loose) ---- */

const str = z.string();
const optStr = str.nullable().optional();

export const RawSessionSchema = z
  .object({
    sessionId: str,
    status: str,
    enabled: z.boolean().optional(),
    startedAt: optStr,
    stoppedAt: optStr,
    stopRequested: z.boolean().optional(),
    phase: optStr,
    currentWave: z.union([z.number(), str]).nullable().optional(),
    activeSlice: optStr,
    lastCompletedSlice: optStr,
    completedSlices: z.array(str).optional(),
    lastHeartbeat: optStr,
    iterations: z.number().optional(),
    cooldownUntil: optStr,
    cooldownReason: optStr,
    blocker: z.object({ category: optStr, reason: optStr, humanDecision: optStr, tasks: z.array(str).optional(), at: optStr }).passthrough().nullable().optional(),
    pauseReason: optStr,
  })
  .passthrough();
export type RawSession = z.infer<typeof RawSessionSchema>;

export const RawLeaseSchema = z.object({ owner: optStr, pid: z.number().nullable().optional(), acquiredAt: optStr, expiresAt: str }).passthrough();

export const RawRunnerSchema = z
  .object({
    pid: z.number().nullable().optional(),
    startedAt: optStr,
    heartbeatAt: optStr,
    stopping: z.boolean().optional(),
    activeWave: z.union([z.number(), str]).nullable().optional(),
    active: z.array(z.object({ id: str, step: optStr, slot: z.union([z.number(), str]).nullable().optional(), since: optStr, provider: optStr, worker: optStr }).passthrough()).optional(),
  })
  .passthrough();
export type RawRunner = z.infer<typeof RawRunnerSchema>;

export const RawTaskSchema = z
  .object({
    id: str,
    wave: z.union([z.number(), str]).nullable().optional(),
    slice: optStr,
    title: optStr,
    status: str,
    assignedAgent: optStr,
    attemptCount: z.number().optional(),
    startedAt: optStr,
    completedAt: optStr,
    commitHash: optStr,
    branch: optStr,
    dependencies: z.array(str).optional(),
    notBefore: optStr,
    executions: z.array(z.object({ attempt: z.number(), provider: str, class: optStr, outcome: optStr, at: optStr }).passthrough()).optional(),
    takeover: z.object({ to: str, reason: optStr, at: optStr }).passthrough().nullable().optional(),
    blocker: z.object({ reason: optStr, category: optStr, recommendedHumanDecision: optStr, at: optStr }).passthrough().nullable().optional(),
  })
  .passthrough();
export type RawTask = z.infer<typeof RawTaskSchema>;

export const RawHealthSchema = z.record(str, z.object({ kind: optStr, detail: optStr, strikes: z.number().optional(), until: str, at: optStr }).passthrough());
export type RawHealth = z.infer<typeof RawHealthSchema>;

export const RawConfigSchema = z
  .object({
    target: z.object({ integrationBranch: str.optional() }).passthrough().optional(),
    retry: z.object({ maxAttempts: z.number().optional() }).passthrough().optional(),
    providers: z.record(str, z.unknown()).optional(),
  })
  .passthrough();
export type RawConfig = z.infer<typeof RawConfigSchema>;

/** config/authorization.json — only the owner's continuous-mode switch is read. */
export const RawAuthorizationSchema = z.object({ continuous: z.object({ enabled: z.boolean().optional() }).passthrough().nullable().optional() }).passthrough();

/** reports/continuous/dry-run.json (ao.mjs › continue --dry-run) — only the summary keys are read. */
export const RawDryRunSchema = z
  .object({
    at: str,
    currentWave: z.union([z.number(), str]).nullable().optional(),
    outcome: optStr,
    proposedSlice: z.object({ id: optStr }).passthrough().nullable().optional(),
    halt: z.object({ category: optStr, kind: optStr, reason: optStr }).passthrough().nullable().optional(),
  })
  .passthrough();

export function toDryRun(raw: z.infer<typeof RawDryRunSchema> | null): DryRun | null {
  if (!raw) return null;
  const at = isoOrNull(raw.at);
  if (!at) return null;
  return {
    at,
    wave: raw.currentWave ?? null,
    outcome: raw.outcome ?? null,
    proposedSlice: raw.proposedSlice?.id ?? null,
    haltCategory: raw.halt?.category ?? raw.halt?.kind ?? null,
    haltReason: raw.halt?.reason ? raw.halt.reason.slice(0, 400) : null,
  };
}

/* ---------------------------------------------------------------- role logs -------------------- */

/** `<roleKey>-<provider>-<transport>.log`, written by providers.mjs while a role runs. */
export const ROLE_LOG = /^(implementer|tester|reviewer|specGuardian|lead|planner)-(claude|gemini|codex)-(cli|container|agy)\.log$/;

export interface RoleLog {
  roleKey: string;
  provider: ProviderId;
  mtimeMs: number;
  /**
   * When the log was created = when the provider took the role (proc.mjs › run opens it with flags "a" before the
   * provider process starts). null where the filesystem does not record a birth time.
   */
  birthMs?: number | null;
  name?: string;
}

export function parseRoleLogName(name: string, mtimeMs: number, birthMs: number | null = null): RoleLog | null {
  const m = ROLE_LOG.exec(name);
  return m ? { roleKey: m[1]!, provider: m[2] as ProviderId, mtimeMs, birthMs, name } : null;
}

export const roleOfKey = (key: string): Role | null => ROLE_BY_KEY[key] ?? null;

const ROLE_BY_KEY: Record<string, Role> = {
  implementer: "IMPLEMENTER",
  tester: "TESTER",
  reviewer: "REVIEWER",
  specGuardian: "SPEC_GUARDIAN",
  lead: "LEAD",
  planner: "PLANNER",
};

/**
 * Pipeline step (runner.json › active[].step, or the task status when that is fresher, see inFlight) → the role keys
 * that run during it. Deterministic steps map to none.
 */
export function roleKeysForStep(step: string | null | undefined): string[] {
  if (!step) return [];
  if (step === "implement" || step === "running") return ["implementer"];
  if (step === "tester" || step === "testing") return ["tester"];
  if (step === "review") return ["reviewer", "specGuardian"];
  return [];
}

type ActiveEntry = NonNullable<RawRunner["active"]>[number];
const IN_FLIGHT_STATUSES = ["running", "testing", "review"];
/** How far along the pipeline a runner step or a task status is (pipeline.mjs order; status → its first step). */
function stage(stepOrStatus: string | null | undefined): number {
  const v = stepOrStatus ?? "";
  if (v === "claimed") return 0;
  if (v === "prepare") return 1;
  if (v === "running" || v === "implement") return 2;
  if (v === "scope") return 3;
  if (v === "testing" || v.startsWith("gate")) return 4;
  if (v === "tester") return 5;
  if (v === "review") return 6;
  if (v === "source-check") return 7;
  if (v === "commit") return 8;
  if (v === "regate") return 9;
  return -1;
}

/**
 * The tasks in flight. runner.json is rewritten only every 15 s and when a task finishes (runner.mjs › heartbeat), while
 * a task file is rewritten on every transition (tasks.mjs › transition). So, while the runner is alive, a task file in
 * running/testing/review that runner.json does not list yet is in flight too, and a task whose status is further along
 * than its listed step shows the status. Neither guesses: the status is the task's own record.
 */
export function inFlight(listed: ActiveEntry[], tasks: RawTask[]): ActiveEntry[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = listed.map((a) => {
    const status = byId.get(a.id)?.status;
    return status && IN_FLIGHT_STATUSES.includes(status) && stage(status) > stage(a.step) ? { ...a, step: status } : a;
  });
  const ids = new Set(listed.map((a) => a.id));
  for (const t of tasks) if (IN_FLIGHT_STATUSES.includes(t.status) && !ids.has(t.id)) out.push({ id: t.id, step: t.status, slot: null, since: t.startedAt ?? null });
  return out;
}

/* ---------------------------------------------------------------- events ----------------------- */

const isProvider = (p: unknown): p is ProviderId => typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);
const asStr = (v: unknown): string | null => (typeof v === "string" ? v : null);
/** A worker instance id exactly as the governor writes it (gemini#2); anything else is dropped. */
export const asWorker = (v: unknown): string | null => (typeof v === "string" && WORKER_ID.test(v) ? v : null);
/** One short line of model-written text (a summary, a reason): first line only, clipped — never a transcript. */
const oneLine = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const first = v.split("\n").find((l) => l.trim())?.trim() ?? "";
  return first ? (first.length > max ? `${first.slice(0, max - 1)}…` : first) : null;
};
const asInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

export function eventId(source: string, line: string): string {
  return `${source}-${crypto.createHash("sha1").update(line).digest("hex").slice(0, 20)}`;
}

function base(id: string, at: unknown): Pick<OfficeEvent, "id" | "timestamp"> | null {
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  return { id, timestamp: new Date(at).toISOString() };
}

/**
 * One line of state/events.jsonl → canonical events (0..n). Unknown types are skipped, not guessed.
 * Source: tasks.mjs logEvent, dispatch.mjs, pipeline.mjs, runner.mjs.
 */
export function mapOrchestratorEvent(rec: Record<string, unknown>, id: string, maxAttempts: number | null): OfficeEvent[] {
  const b = base(id, rec.at);
  if (!b) return [];
  const task = asStr(rec.id);
  const meta = { source: "events.jsonl", type: rec.type };
  switch (rec.type) {
    case "task.created":
      return [{ ...b, event: "TASK_QUEUED", provider: "system", task, wave: asInt(rec.wave), metadata: meta }];
    case "task.transition": {
      const to = asStr(rec.to);
      const note = asStr(rec.note) ?? "";
      const att = /attempt (\d+)\/(\d+)/.exec(note);
      const attempt = att ? Number(att[1]) : null;
      const common = { ...b, provider: "system" as const, task, status: to, message: note || null, metadata: meta };
      if (to === "running") {
        const out: OfficeEvent[] = [{ ...common, event: "TASK_STARTED", attempt, maxAttempts: att ? Number(att[2]) : maxAttempts }];
        if (attempt && attempt > 1) out.push({ ...common, id: `${id}-retry`, event: "RETRY", attempt, maxAttempts: att ? Number(att[2]) : maxAttempts, message: `attempt ${attempt}/${att?.[2] ?? "?"}` });
        return out;
      }
      if (to === "testing") return [{ ...common, event: "TEST_STARTED" }];
      if (to === "review") return [{ ...common, event: "REVIEW_STARTED" }];
      if (to === "done") return [{ ...common, event: "TASK_DONE" }];
      if (to === "blocked") return [{ ...common, event: "BLOCKED" }];
      if (to === "failed") return [{ ...common, event: "TASK_FAILED" }];
      // running → ready is a requeue (pipeline.mjs: provider outage or stop request; the attempt is refunded)
      if (to === "ready" && rec.from === "running") return [{ ...common, event: "TASK_QUEUED", message: note ? `requeued: ${note}` : "requeued" }];
      // pending → ready (dependency promotion) and failed → ready (retry with feedback) add nothing: TASK_QUEUED,
      // TASK_FAILED and the next attempt's RETRY already cover them
      return [];
    }
    case "task.done":
      return [{ ...b, event: "COMMIT_CREATED", provider: isProvider(rec.provider) ? rec.provider : "system", task, commit: typeof rec.commit === "string" && /^[0-9a-f]{4,64}$/i.test(rec.commit) ? rec.commit : null, metadata: meta }];
    case "task.failure": {
      const kind = asStr(rec.kind);
      return [{ ...b, event: "TASK_FAILED", provider: "system", task, attempt: asInt(rec.attempt), maxAttempts, status: kind, message: asStr(rec.message), metadata: meta }];
    }
    case "task.blocked":
      return [{ ...b, event: "BLOCKED", provider: "system", task, message: asStr(rec.category), metadata: { ...meta, category: rec.category } }];
    case "lead.triage": {
      const decision = asStr(rec.decision);
      const from = isProvider(rec.failedProvider) ? rec.failedProvider : null;
      if (decision === "TAKEOVER" && from !== "claude") {
        return [{ ...b, event: "ESCALATION", provider: "claude", role: "LEAD", task, fromProvider: from, toProvider: "claude", message: "Lead triage: TAKEOVER", metadata: meta }];
      }
      return [{ ...b, event: "LEAD_REVISED", provider: "claude", role: "LEAD", task, message: decision ? `Lead triage: ${decision}` : null, metadata: meta }];
    }
    case "provider.outage":
      return isProvider(rec.provider)
        ? [{ ...b, event: "PROVIDER_COOLDOWN", provider: rec.provider, message: asStr(rec.kind), metadata: { ...meta, waitMinutes: rec.waitMinutes } }]
        : [];
    case "provider.call":
      return isProvider(rec.provider)
        ? [{ ...b, event: "PROVIDER_CALL", provider: rec.provider, role: ROLE_BY_KEY[asStr(rec.role) ?? ""] ?? null, task: asStr(rec.task), worker: asWorker(rec.worker), status: rec.ok ? "ok" : asStr(rec.errorKind) ?? "failed", metadata: { ...meta, ms: rec.ms, ...(typeof rec.depth === "string" ? { depth: rec.depth } : {}) } }]
        : [];
    case "runner.start":
      return [{ ...b, event: "RUNNER_STARTED", provider: "system", wave: asInt(rec.wave), metadata: meta }];
    case "runner.stop":
      return [{ ...b, event: "RUNNER_STOPPED", provider: "system", message: asStr(rec.reason), metadata: meta }];
    case "handoff.created": {
      // FUTURE canonical record (docs/FUTURE_ORCHESTRATOR_CHANGE.md); the orchestrator does not write it yet
      const h = HandoffSchema.safeParse(rec.handoff);
      if (!h.success) return [];
      const to = isProvider(rec.to) ? rec.to : null;
      // the Manager-era record also carries the worker, a one-line summary and who works next (lib/handoff.mjs)
      const raw = (rec.handoff ?? {}) as { worker?: { id?: unknown; depth?: unknown }; summary?: unknown; next?: { action?: unknown; to?: unknown } };
      const next = raw.next && typeof raw.next.action === "string" && /^(none|retry|escalate|takeover|human)$/.test(raw.next.action) ? { action: raw.next.action, to: isProvider(raw.next.to) ? raw.next.to : null } : null;
      return [{ ...b, event: "HANDOFF_CREATED", provider: h.data.provider, role: h.data.role, task: h.data.taskId, attempt: h.data.attempt ?? null, worker: asWorker(raw.worker?.id), commit: h.data.commit && /^[0-9a-f]{4,64}$/i.test(h.data.commit) ? h.data.commit : null, fromProvider: to ? h.data.provider : null, toProvider: to, metadata: { ...meta, handoff: h.data, ...(next ? { next } : {}), ...(oneLine(raw.summary) ? { summary: oneLine(raw.summary) } : {}), ...(typeof raw.worker?.depth === "string" ? { depth: raw.worker.depth } : {}) } }];
    }
    case "governor.wait":
      // the Budget/Limit Governor held a ready task back (lib/governor.mjs › noteWait): a wait, never a failure
      return task ? [{ ...b, event: "GOVERNOR_WAIT", provider: "system", task, status: asStr(rec.kind), message: oneLine(rec.reason, 300), metadata: { ...meta, kind: rec.kind } }] : [];
    case "independence.degraded":
    case "readonly.violation":
      return [{ ...b, event: "WARNING", provider: "system", task, message: String(rec.type), metadata: meta }];
    default:
      return [];
  }
}

/** One line of state/continuous/history.jsonl → canonical events. Source: continuous.mjs, supervisor.mjs. */
export function mapHistoryEvent(rec: Record<string, unknown>, id: string): OfficeEvent[] {
  const b = base(id, rec.at);
  if (!b) return [];
  const meta = { source: "history.jsonl", type: rec.type, sessionId: rec.sessionId };
  const slice = asStr(rec.slice);
  switch (rec.type) {
    case "session.granted":
      return [{ ...b, event: rec.previousSessionId ? "SUPERVISOR_RESUMED" : "SUPERVISOR_STARTED", provider: "supervisor", message: "continuous session granted by the owner", metadata: meta }];
    case "session.paused":
      return [{ ...b, event: "SUPERVISOR_PAUSED", provider: "supervisor", message: asStr(rec.reason), metadata: meta }];
    case "session.blocked": {
      const bl = (rec.blocker ?? {}) as Record<string, unknown>;
      const ev = bl.category === "queue-stuck" ? "QUEUE_STUCK" : "BLOCKED";
      return [{ ...b, event: ev, provider: "supervisor", message: asStr(bl.reason), metadata: { ...meta, category: bl.category, humanDecision: bl.humanDecision } }];
    }
    case "backoff":
      return [{ ...b, event: "SUPERVISOR_BACKOFF", provider: "supervisor", message: asStr(rec.why), metadata: { ...meta, waitMs: rec.waitMs, streak: rec.streak } }];
    case "runner.exit":
      return [{ ...b, event: "RUNNER_STOPPED", provider: "system", message: asStr(rec.reason), metadata: meta }];
    case "slice.completed": {
      const slices = Array.isArray(rec.slices) ? rec.slices.filter((s): s is string => typeof s === "string") : [];
      return slices.map((s, i) => ({ ...b, id: `${id}-${i}`, event: "SLICE_DONE" as const, provider: "supervisor" as const, slice: s, message: `${s} complete`, metadata: meta }));
    }
    case "slice.proposed":
      return [{ ...b, event: "SLICE_PROPOSED", provider: isProvider(rec.provider) ? rec.provider : null, role: "PROPOSER", slice, status: asStr(rec.verdict), message: `round ${rec.round ?? "?"}: ${rec.verdict ?? "?"}`, metadata: meta }];
    case "slice.lead": {
      const v = asStr(rec.verdict);
      const ev = v === "ACCEPT" ? "LEAD_ACCEPTED" : v === "BLOCK" ? "LEAD_BLOCKED" : "LEAD_REVISED";
      return [{ ...b, event: ev, provider: isProvider(rec.provider) ? rec.provider : null, role: "LEAD", slice, status: v, metadata: meta }];
    }
    case "slice.authorized":
      return [{ ...b, event: "SLICE_AUTHORIZED", provider: "supervisor", slice, wave: asInt(rec.wave), metadata: meta }];
    case "plan.approved":
      return [{ ...b, event: "PLAN_APPROVED", provider: "supervisor", slice, message: `${rec.tasks ?? "?"} task(s) queued`, metadata: meta }];
    case "plan.rejected":
      return [{ ...b, event: "PLAN_REJECTED", provider: "supervisor", slice, attempt: asInt(rec.attempt), metadata: meta }];
    case "wave.transition":
      return [{ ...b, event: "WAVE_DONE", provider: "supervisor", wave: asInt(rec.from), message: `wave ${rec.from} → ${rec.to}`, metadata: meta }];
    case "roadmap.changed":
      return [{ ...b, event: "ROADMAP_CHANGED", provider: "supervisor", metadata: meta }];
    case "slice.duplicate-prevented":
      return [{ ...b, event: "WARNING", provider: "supervisor", slice, message: "duplicate slice prevented", metadata: meta }];
    default:
      return [];
  }
}

/* ---------------------------------------------------------------- snapshot --------------------- */

export interface LocalState {
  now: number;
  label: string;
  diagnostics: string[];
  offline: boolean;
  config: RawConfig | null;
  session: RawSession | null;
  supervisorLease: z.infer<typeof RawLeaseSchema> | null;
  runner: RawRunner | null;
  tasks: RawTask[];
  health: RawHealth | null;
  stopMarker: boolean;
  /** Role logs of the active attempt, per task id; plus discovery/plan logs under key "@supervisor". */
  roleLogs: Record<string, RoleLog[]>;
  /** provider.call counts since the session start, and the last call's outcome. */
  calls: Partial<Record<ProviderId, { calls: number; lastOk: boolean | null }>>;
  git: { integrationHead: string | null; subject: string | null; at: string | null };
  /** config/authorization.json › continuous.enabled (null = file missing/unreadable). */
  continuousEnabled?: boolean | null;
  lastDryRun?: DryRun | null;
  handoffs?: Handoff[];
  /** V3: the Budget/Limit Governor state (null = no governor block in the orchestrator's config). */
  governor?: GovernorState | null;
  /** The latest real (not dry-run) Lead BLOCK verdict from history.jsonl › slice.lead. */
  leadBlock?: { sessionId: string | null; slice: string | null; provider: ProviderId | null; at: string } | null;
}

/** A role log is "live" while the provider keeps writing to it. */
export const LIVE_LOG_MS = 10 * 60_000;
const RUNNER_ALIVE_MS = 90_000; // report.mjs › statusSnapshot uses the same window
/** How long a freshly granted session may run without a supervisor lease before it counts as STOPPED. */
export const SUPERVISOR_START_GRACE_MS = 60_000;

export function buildSnapshot(st: LocalState): Snapshot {
  const s = emptySnapshot("local", st.label, new Date(st.now));
  s.source.diagnostics = [...st.diagnostics];
  s.source.state = st.offline ? "OFFLINE" : st.diagnostics.length ? "DEGRADED" : "ONLINE";
  if (st.offline) return s;

  const maxAttempts = st.config?.retry?.maxAttempts ?? null;
  const sess = st.session;
  const leaseAlive = !!st.supervisorLease && Date.parse(st.supervisorLease.expiresAt) > st.now;
  const runnerAlive = !!st.runner?.pid && !!st.runner.heartbeatAt && st.now - Date.parse(st.runner.heartbeatAt) < RUNNER_ALIVE_MS;

  // supervisor
  let status: Snapshot["supervisor"]["status"] = "IDLE";
  if (sess) {
    // `agents:continue` writes the RUNNING session first and spawns the supervisor afterwards; until the supervisor's
    // first heartbeat (continuous.mjs › grantSession → supervisor.mjs › beat) there is no lease yet. That window is STARTING.
    const starting = sess.status === "RUNNING" && !leaseAlive && !st.supervisorLease && !sess.lastHeartbeat && !!sess.startedAt && st.now - Date.parse(sess.startedAt) < SUPERVISOR_START_GRACE_MS;
    if (sess.status === "RUNNING") status = leaseAlive ? "RUNNING" : starting ? "STARTING" : "STOPPED";
    else if (sess.status === "PAUSED") status = "PAUSED";
    else if (sess.status === "BLOCKED") status = "BLOCKED";
    else status = "UNKNOWN";
    if (status === "STOPPED") s.source.diagnostics.push("session.json says RUNNING but the supervisor lease is not fresh (crashed or not started)");
  }
  s.supervisor = {
    status,
    phase: sess?.phase ?? null,
    heartbeatAt: isoOrNull(sess?.lastHeartbeat),
    alive: sess ? leaseAlive : null,
    stopRequested: sess ? !!sess.stopRequested || st.stopMarker : st.stopMarker,
    runnerAlive,
  };
  if (s.source.diagnostics.length && s.source.state === "ONLINE") s.source.state = "DEGRADED";

  // session
  const startedAt = isoOrNull(sess?.startedAt);
  const endAt = sess?.status === "RUNNING" ? st.now : sess?.stoppedAt ? Date.parse(sess.stoppedAt) : null;
  s.session = {
    id: sess?.sessionId ?? null,
    startedAt,
    stoppedAt: sess?.status === "RUNNING" ? null : isoOrNull(sess?.stoppedAt),
    uptimeMs: startedAt && endAt !== null && Number.isFinite(endAt) ? Math.max(0, Math.round(endAt - Date.parse(startedAt))) : null,
    iterations: sess?.iterations ?? null,
    completedSlices: sess?.completedSlices ?? [],
  };

  // work
  const active = runnerAlive ? inFlight(st.runner?.active ?? [], st.tasks) : [];
  const first = active[0];
  const firstTask = first ? st.tasks.find((t) => t.id === first.id) : undefined;
  s.work = {
    wave: firstTask?.wave ?? sess?.currentWave ?? (runnerAlive ? (st.runner?.activeWave ?? null) : null),
    slice: firstTask?.slice ?? sess?.activeSlice ?? null,
    task: first?.id ?? null,
    taskTitle: firstTask?.title ?? null,
    step: first?.step ?? null,
    attempt: firstTask?.attemptCount ?? null,
    maxAttempts: first ? maxAttempts : null,
  };

  // queue (tasks.mjs › summarize; running = running + testing + review as in `agents:status`)
  const c = (k: string) => st.tasks.filter((t) => t.status === k).length;
  s.queue = { ready: c("ready"), running: c("running") + c("testing") + c("review"), done: c("done"), blocked: c("blocked"), pending: c("pending"), failed: c("failed"), total: st.tasks.length };

  // metrics (report.mjs › autopilotStatus formulas)
  s.metrics = {
    retries: st.tasks.reduce((n, t) => n + Math.max(0, (t.attemptCount ?? 0) - 1), 0),
    escalations: st.tasks.filter((t) => new Set((t.executions ?? []).map((e) => e.provider)).size > 1 || !!t.takeover).length,
    commits: st.tasks.filter((t) => !!t.commitHash).length,
  };

  // git
  s.git = {
    integrationBranch: st.config?.target?.integrationBranch ?? null,
    integrationHead: st.git.integrationHead,
    latestCommit: st.git.integrationHead,
    latestCommitSubject: st.git.subject,
    latestCommitAt: isoOrNull(st.git.at),
  };

  // providers
  for (const id of PROVIDERS) s.providers[id] = providerState(st, id, active, maxAttempts);

  // blocker: the session's hard blocker first, otherwise the first BLOCKED task
  if (sess?.status === "BLOCKED" && sess.blocker?.reason) {
    const tasks = sess.blocker.tasks ?? [];
    const blockedTask = tasks.length ? st.tasks.find((t) => t.id === tasks[0]) : undefined;
    // supervisor.mjs › discoverOnce words a Lead BLOCK as "Lead Engineer BLOCK: …"; the matching slice.lead record of
    // the same session names the slice and the Lead's provider
    const lead = st.leadBlock && st.leadBlock.sessionId === sess.sessionId && /^Lead Engineer BLOCK/.test(sess.blocker.reason) ? st.leadBlock : null;
    s.blocker = {
      category: sess.blocker.category ?? null,
      reason: sess.blocker.reason,
      humanDecision: sess.blocker.humanDecision ?? null,
      tasks,
      at: isoOrNull(sess.blocker.at),
      wave: blockedTask?.wave ?? sess.currentWave ?? null,
      slice: blockedTask?.slice ?? sess.activeSlice ?? lead?.slice ?? null,
      provider: blockedTask ? blockedProvider(blockedTask) : (lead?.provider ?? null),
    };
  } else {
    const bt = st.tasks.filter((t) => t.status === "blocked");
    if (bt[0]) {
      s.blocker = {
        category: bt[0].blocker?.category ?? null,
        reason: bt[0].blocker?.reason ?? `${bt[0].id} is BLOCKED`,
        humanDecision: bt[0].blocker?.recommendedHumanDecision ?? null,
        tasks: bt.map((t) => t.id),
        at: isoOrNull(bt[0].blocker?.at),
        wave: bt[0].wave ?? null,
        slice: bt[0].slice ?? null,
        provider: blockedProvider(bt[0]),
      };
    }
  }

  s.policy = { continuousEnabled: st.continuousEnabled ?? null };
  s.history = { lastDryRun: st.lastDryRun ?? null };
  s.handoffs = st.handoffs ?? [];
  s.governor = st.governor ?? null;
  s.runnerActive = runnerAlive ? runnerActiveOf(st.runner?.active ?? [], st.tasks) : [];
  s.taskTitles = taskTitles(st.tasks);
  s.nextAction = nextAction(s, sess, st, active);
  s.nextExpectedAction = legacyNextAction(s, sess);
  return s;
}

/** The provider that ran the blocked attempt: the execution recorded as "blocked", else the last execution. */
function blockedProvider(t: RawTask): ProviderId | null {
  const ex = t.executions ?? [];
  const p = ex.find((e) => e.outcome === "blocked")?.provider ?? ex.at(-1)?.provider ?? null;
  return isProvider(p) ? p : null;
}

function providerState(st: LocalState, id: ProviderId, active: NonNullable<RawRunner["active"]>, maxAttempts: number | null): ProviderState {
  const p: ProviderState = {
    health: "UNKNOWN",
    role: null,
    activity: "IDLE",
    task: null,
    startedAt: null,
    attempt: null,
    maxAttempts: null,
    cooldownUntil: null,
    cooldownReason: null,
    callsThisSession: st.calls[id]?.calls ?? null,
    takeover: false,
    worktree: null,
    lastEventId: null,
    slice: null,
    roleStartedAt: null,
  };
  const enabled = (st.config?.providers?.[id] as { enabled?: boolean } | undefined)?.enabled;
  if (enabled === false) {
    p.health = "UNAVAILABLE";
    return p;
  }
  const cool = st.health?.[id];
  if (cool && Date.parse(cool.until) > st.now) {
    p.health = "COOLDOWN";
    p.activity = "COOLDOWN";
    p.cooldownUntil = isoOrNull(cool.until);
    p.cooldownReason = cool.kind ?? null;
  }

  // the role this provider holds right now: a live role log of an active step (or the running execution record)
  for (const a of active) {
    const task = st.tasks.find((t) => t.id === a.id);
    const keys = roleKeysForStep(a.step);
    const logs = (st.roleLogs[a.id] ?? []).filter((l) => st.now - l.mtimeMs < LIVE_LOG_MS);
    let roleKey: string | null = null;
    let roleLog: RoleLog | undefined;
    for (const k of keys) {
      const newest = logs.filter((l) => l.roleKey === k).sort((x, y) => y.mtimeMs - x.mtimeMs)[0];
      if (newest?.provider === id) {
        roleKey = k;
        roleLog = newest;
      }
    }
    // Lead triage runs after a failed attempt without its own runner step (pipeline.mjs › leadTriage writes
    // lead-<provider>-*.log into the same attempt directory): it holds the role while its log is the newest live one
    const newestLog = [...logs].sort((x, y) => y.mtimeMs - x.mtimeMs)[0];
    if (newestLog?.roleKey === "lead") {
      roleKey = newestLog.provider === id ? "lead" : null;
      roleLog = roleKey ? newestLog : undefined;
    }
    if (!roleKey && (a.step === "implement" || a.step === "running") && task) {
      const exec = (task.executions ?? []).find((e) => e.attempt === task.attemptCount && e.outcome === "running");
      if (exec?.provider === id) roleKey = "implementer";
    }
    if (!roleKey) continue;
    const role = ROLE_BY_KEY[roleKey] ?? null;
    p.role = role;
    p.activity = p.activity === "COOLDOWN" ? "COOLDOWN" : activityForRole(role);
    p.health = p.health === "COOLDOWN" ? "COOLDOWN" : "WORKING";
    p.task = a.id;
    p.slice = task?.slice ?? null;
    p.startedAt = isoOrNull(a.since);
    p.roleStartedAt = roleLog?.birthMs ? new Date(roleLog.birthMs).toISOString() : null;
    p.attempt = task?.attemptCount ?? null;
    p.maxAttempts = maxAttempts;
    p.takeover = task?.takeover?.to === id && role === "IMPLEMENTER";
    p.worktree = a.slot != null ? `slot-${a.slot}` : null;
    if (p.attempt && p.attempt > 1 && role === "IMPLEMENTER" && !p.takeover) p.activity = "RETRYING";
    return p;
  }

  // supervisor-level work (slice discovery / planning) — live planner/lead logs
  const supLogs = (st.roleLogs["@supervisor"] ?? []).filter((l) => st.now - l.mtimeMs < LIVE_LOG_MS && l.provider === id).sort((x, y) => y.mtimeMs - x.mtimeMs);
  const phase = st.session?.phase;
  if (supLogs[0] && (phase === "DISCOVERING" || phase === "PLANNING") && p.health !== "COOLDOWN") {
    const role: Role = supLogs[0].roleKey === "lead" ? "LEAD" : phase === "DISCOVERING" ? "PROPOSER" : "PLANNER";
    p.role = role;
    p.activity = activityForRole(role);
    p.health = "WORKING";
    p.slice = st.session?.activeSlice ?? null;
    p.roleStartedAt = supLogs[0].birthMs ? new Date(supLogs[0].birthMs).toISOString() : null;
    return p;
  }

  if (p.health === "UNKNOWN") {
    const last = st.calls[id]?.lastOk;
    if (last === true) p.health = "READY";
    else if (last === false) p.health = "UNKNOWN";
  }
  return p;
}

/** V1 contract of `nextExpectedAction`, kept verbatim for existing consumers; the V2 UI reads `nextAction`. */
export function legacyNextAction(s: Snapshot, sess: RawSession | null): string | null {
  if (s.supervisor.status === "BLOCKED") return s.blocker?.humanDecision ? `Human decision: ${s.blocker.humanDecision}` : "Human decision needed (see the blocker)";
  if (s.supervisor.status === "PAUSED") return 'Paused — the owner resumes with "devam et"';
  if (s.supervisor.stopRequested) return "Graceful stop: finishing the in-flight step, claiming nothing new";
  if (s.supervisor.status === "STOPPED") return 'Supervisor is not alive — the owner resumes with "devam et"';
  if (s.supervisor.status === "STARTING") return "Supervisor starting: waiting for its first heartbeat";
  if (sess?.phase === "COOLDOWN" && sess.cooldownUntil) return `Back-off until ${sess.cooldownUntil}${sess.cooldownReason ? ` (${sess.cooldownReason})` : ""}`;
  if (s.work.task && s.work.step) {
    const order = ["prepare", "implement", "scope", "gates", "tester", "review", "source-check", "commit", "regate"];
    const cur = s.work.step.startsWith("gate") ? "gates" : s.work.step;
    const i = order.indexOf(cur);
    const next = i >= 0 && i < order.length - 1 ? order[i + 1] : null;
    return next ? `${s.work.task}: ${cur} → ${next}` : `${s.work.task}: ${cur}`;
  }
  if (sess?.phase === "DISCOVERING") return "Slice discovery → Lead Engineer review";
  if (sess?.phase === "PLANNING") return "Planning the authorized slice → Lead plan review";
  if (s.supervisor.status === "RUNNING") return "Supervisor at a safe point (next iteration)";
  return null;
}

const cap = (p: string) => p.charAt(0).toUpperCase() + p.slice(1);
const hhmm = (iso: string) => new Date(iso).toISOString().slice(11, 16) + " UTC";
const STEP_ORDER = ["prepare", "implement", "scope", "gates", "tester", "review", "source-check", "commit", "regate"];
const STEP_VERB: Record<string, string> = { implement: "uyguluyor", running: "uyguluyor", tester: "test ediyor", testing: "test ediyor", review: "inceliyor" };
const ROLE_VERB: Record<string, string> = { IMPLEMENTER: "uyguluyor", TESTER: "test ediyor", REVIEWER: "inceliyor", SPEC_GUARDIAN: "spec kontrolü yapıyor", PLANNER: "planlıyor", PROPOSER: "öneriyor" };

/** The next thing that happens, from real state only; each branch names the record that justifies it. */
export function nextAction(s: Snapshot, sess: RawSession | null, st: LocalState, active: NonNullable<RawRunner["active"]>): NextAction | null {
  const status = s.supervisor.status;
  if (status === "BLOCKED") return { kind: "BLOCKED", text: s.blocker?.humanDecision ? `İnsan kararı: ${s.blocker.humanDecision}` : "İnsan kararı bekleniyor (engele bakın)" };
  if (s.supervisor.stopRequested && (status === "RUNNING" || status === "STARTING" || s.supervisor.runnerAlive)) return { kind: "STOPPING", text: "Güvenli durdurma: mevcut adım güvenli noktada biter; yeni iş alınmaz" };
  if (status === "PAUSED") return { kind: "PAUSED", text: `Duraklatıldı${sess?.pauseReason ? ` (${sess.pauseReason.slice(0, 160)})` : ""} — sahibi "devam et" ile sürdürür` };
  if (status === "STOPPED") return { kind: "STOPPED", text: 'Supervisor çalışmıyor (çöktü ya da başlatılmadı) — sahibi "devam et" ile sürdürür' };
  if (status === "STARTING") return { kind: "STARTING", text: "Supervisor başlıyor: ilk heartbeat bekleniyor" };
  if (sess?.phase === "COOLDOWN" && sess.cooldownUntil) return { kind: "COOLDOWN", text: `Provider cooldown: ${hhmm(sess.cooldownUntil)} saatine kadar${sess.cooldownReason ? ` — ${sess.cooldownReason.slice(0, 120)}` : ""}` };

  // a task in flight: who it waits for (a provider holding a role) or which deterministic step comes next
  const first = active[0];
  if (first && s.work.task) {
    const holder = (["claude", "gemini", "codex"] as const).find((p) => s.providers[p].task === first.id && s.providers[p].role);
    const att = s.work.attempt != null ? ` (deneme ${s.work.attempt}${s.work.maxAttempts ? `/${s.work.maxAttempts}` : ""})` : "";
    if (holder) {
      const role = s.providers[holder].role;
      if (role === "LEAD") return { kind: "LEAD_REVIEW", text: `Claude Manager triage yapıyor: ${first.id}${att}` };
      const verb = STEP_VERB[first.step ?? ""] ?? (role ? ROLE_VERB[role] : null) ?? "çalışıyor";
      return { kind: "WAITING_FOR_PROVIDER", text: `${cap(holder)} bekleniyor: ${first.id} ${verb}${att}` };
    }
    const cur = (first.step ?? "").startsWith("gate") ? "gates" : (first.step ?? "");
    const i = STEP_ORDER.indexOf(cur === "running" ? "implement" : cur === "testing" ? "gates" : cur);
    const next = i >= 0 && i < STEP_ORDER.length - 1 ? STEP_ORDER[i + 1] : null;
    return { kind: "PIPELINE", text: next ? `${first.id}: ${cur} → ${next}` : `${first.id}: ${cur}` };
  }

  const phase = sess?.phase;
  if (status === "RUNNING" && (phase === "DISCOVERING" || phase === "PLANNING")) {
    const lead = (["claude", "gemini", "codex"] as const).find((p) => s.providers[p].role === "LEAD");
    if (lead) return { kind: "LEAD_REVIEW", text: `Claude Manager ${phase === "DISCOVERING" ? "önerilen slice'ı" : "planı"} inceliyor${lead === "claude" ? "" : ` (${cap(lead)})`}` };
    const worker = (["claude", "gemini", "codex"] as const).find((p) => s.providers[p].role === "PROPOSER" || s.providers[p].role === "PLANNER");
    return phase === "DISCOVERING"
      ? { kind: "DISCOVERING", text: `Sonraki slice aranıyor${worker ? ` (${cap(worker)} öneriyor)` : ""} → Manager incelemesi` }
      : { kind: "PLANNING", text: `${sess?.activeSlice ?? "Yetkili slice"} planlanıyor${worker ? ` (${cap(worker)})` : ""} → Manager plan incelemesi` };
  }

  const ready = st.tasks.filter((t) => t.status === "ready");
  const retry = ready.find((t) => (t.attemptCount ?? 0) >= 1);
  const open = st.tasks.filter((t) => !["done", "blocked"].includes(t.status));
  const blockedTasks = st.tasks.filter((t) => t.status === "blocked");
  if (status === "RUNNING") {
    if (retry) {
      const nb = (retry as { notBefore?: unknown }).notBefore;
      const after = typeof nb === "string" && Date.parse(nb) > st.now ? `, ${hhmm(nb)} sonrası (provider back-off)` : "";
      const max = st.config?.retry?.maxAttempts;
      return { kind: "RETRY_SCHEDULED", text: `Retry planlandı: ${retry.id} deneme ${(retry.attemptCount ?? 0) + 1}${max ? `/${max}` : ""}${after}` };
    }
    if (open.length) return { kind: "PIPELINE", text: `${open.length} açık görev — runner sıradaki olarak ${ready[0]?.id ?? "hazır görevi"} alır` };
    return { kind: "QUEUE_EMPTY", text: "Kuyruk boş — supervisor sonraki slice'ı arar" };
  }

  // no running session
  if (blockedTasks.length) return { kind: "BLOCKED", text: `${blockedTasks.length} görev BLOCKED — karar verin, sonra agents:unblock (CLI)` };
  if (st.continuousEnabled === false) return { kind: "WAITING_FOR_USER", text: "Continuous mod sahibi tarafından kapalı (authorization.json › continuous.enabled)" };
  if (st.continuousEnabled === true) return { kind: "READY_TO_CONTINUE", text: `Devam etmeye hazır — "devam et" yeni oturum başlatır${open.length ? ` (önce kuyruktaki ${open.length} görev çalışır)` : ""}` };
  return { kind: "IDLE", text: "Oturum yok" };
}

function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** runner.json › active[] as the office shows it (worker/provider only when the orchestrator records them). */
export function runnerActiveOf(active: NonNullable<RawRunner["active"]>, tasks: RawTask[]): RunnerActive[] {
  return inFlight(active, tasks)
    .slice(0, 16)
    .map((a) => {
      const worker = asWorker(a.worker);
      const provider = isProvider(a.provider) ? a.provider : worker ? (worker.split("#")[0] as ProviderId) : null;
      const since = typeof a.since === "string" && !Number.isNaN(Date.parse(a.since)) ? new Date(Date.parse(a.since)).toISOString() : null;
      return { task: a.id, worker, provider, step: typeof a.step === "string" ? a.step.slice(0, 40) : null, slot: a.slot != null ? `slot-${a.slot}` : null, since };
    });
}

/** The real task titles (the task message the team shows), bounded. */
export function taskTitles(tasks: RawTask[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of tasks.slice(-300)) if (typeof t.title === "string" && t.title.trim()) out[t.id] = t.title.trim().slice(0, 160);
  return out;
}

