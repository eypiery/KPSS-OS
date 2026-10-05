// Pure normalization of the orchestrator's on-disk records (see docs/SOURCE_MAP.md) into the canonical contract.
// Nothing here touches the filesystem; local.ts reads, this module maps. Unknown or missing data stays null.
import crypto from "node:crypto";
import { z } from "zod";
import { PROVIDERS, type OfficeEvent, type ProviderId, type Role } from "../../shared/events";
import { activityForRole, emptySnapshot, type ProviderState, type Snapshot } from "../../shared/snapshot";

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

export const RawLeaseSchema = z.object({ owner: optStr, pid: z.number().nullable().optional(), expiresAt: str }).passthrough();

export const RawRunnerSchema = z
  .object({
    pid: z.number().nullable().optional(),
    startedAt: optStr,
    heartbeatAt: optStr,
    stopping: z.boolean().optional(),
    activeWave: z.union([z.number(), str]).nullable().optional(),
    active: z.array(z.object({ id: str, step: optStr, slot: z.union([z.number(), str]).nullable().optional(), since: optStr }).passthrough()).optional(),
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

/* ---------------------------------------------------------------- role logs -------------------- */

/** `<roleKey>-<provider>-<transport>.log`, written by providers.mjs while a role runs. */
export const ROLE_LOG = /^(implementer|tester|reviewer|specGuardian|lead|planner)-(claude|gemini|codex)-(cli|container|agy)\.log$/;

export interface RoleLog {
  roleKey: string;
  provider: ProviderId;
  mtimeMs: number;
}

export function parseRoleLogName(name: string, mtimeMs: number): RoleLog | null {
  const m = ROLE_LOG.exec(name);
  return m ? { roleKey: m[1]!, provider: m[2] as ProviderId, mtimeMs } : null;
}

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
        ? [{ ...b, event: "PROVIDER_CALL", provider: rec.provider, role: ROLE_BY_KEY[asStr(rec.role) ?? ""] ?? null, task: asStr(rec.task), status: rec.ok ? "ok" : asStr(rec.errorKind) ?? "failed", metadata: { ...meta, ms: rec.ms } }]
        : [];
    case "runner.start":
      return [{ ...b, event: "RUNNER_STARTED", provider: "system", wave: asInt(rec.wave), metadata: meta }];
    case "runner.stop":
      return [{ ...b, event: "RUNNER_STOPPED", provider: "system", message: asStr(rec.reason), metadata: meta }];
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
  };
  if (s.source.diagnostics.length && s.source.state === "ONLINE") s.source.state = "DEGRADED";

  // session
  const startedAt = isoOrNull(sess?.startedAt);
  const endAt = sess?.status === "RUNNING" ? st.now : sess?.stoppedAt ? Date.parse(sess.stoppedAt) : null;
  s.session = {
    id: sess?.sessionId ?? null,
    startedAt,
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
    s.blocker = { category: sess.blocker.category ?? null, reason: sess.blocker.reason, humanDecision: sess.blocker.humanDecision ?? null, tasks: sess.blocker.tasks ?? [], at: isoOrNull(sess.blocker.at) };
  } else {
    const bt = st.tasks.filter((t) => t.status === "blocked");
    if (bt[0]) s.blocker = { category: bt[0].blocker?.category ?? null, reason: bt[0].blocker?.reason ?? `${bt[0].id} is BLOCKED`, humanDecision: bt[0].blocker?.recommendedHumanDecision ?? null, tasks: bt.map((t) => t.id), at: isoOrNull(bt[0].blocker?.at) };
  }

  s.nextExpectedAction = nextAction(s, sess);
  return s;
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
    for (const k of keys) {
      const newest = logs.filter((l) => l.roleKey === k).sort((x, y) => y.mtimeMs - x.mtimeMs)[0];
      if (newest?.provider === id) roleKey = k;
    }
    // Lead triage runs after a failed attempt without its own runner step (pipeline.mjs › leadTriage writes
    // lead-<provider>-*.log into the same attempt directory): it holds the role while its log is the newest live one
    const newestLog = [...logs].sort((x, y) => y.mtimeMs - x.mtimeMs)[0];
    if (newestLog?.roleKey === "lead") roleKey = newestLog.provider === id ? "lead" : null;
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
    p.startedAt = isoOrNull(a.since);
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
    return p;
  }

  if (p.health === "UNKNOWN") {
    const last = st.calls[id]?.lastOk;
    if (last === true) p.health = "READY";
    else if (last === false) p.health = "UNKNOWN";
  }
  return p;
}

function nextAction(s: Snapshot, sess: RawSession | null): string | null {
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

function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
