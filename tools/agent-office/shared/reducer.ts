// Folds canonical events into a snapshot. The demo adapter builds its whole state this way; the local adapter
// derives state from the orchestrator's files instead and never uses this to invent values.
import { PROVIDERS, type OfficeEvent, type ProviderId, type Role } from "./events";
import { HandoffSchema, activityForRole, type ProviderState, type Snapshot } from "./snapshot";

const isProvider = (p: unknown): p is ProviderId => typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);

const ROLE_BY_START: Partial<Record<OfficeEvent["event"], Role>> = {
  SLICE_DISCOVERY_STARTED: "PROPOSER",
  PLAN_STARTED: "PLANNER",
  LEAD_REVIEW_STARTED: "LEAD",
  IMPLEMENTATION_STARTED: "IMPLEMENTER",
  TEST_STARTED: "TESTER",
  REVIEW_STARTED: "REVIEWER",
  SPEC_REVIEW_STARTED: "SPEC_GUARDIAN",
};

const FINISHES = new Set<OfficeEvent["event"]>([
  "TEST_PASSED",
  "REVIEW_ACCEPTED",
  "SPEC_ACCEPTED",
  "LEAD_ACCEPTED",
  "PLAN_APPROVED",
  "TASK_DONE",
  "SLICE_PROPOSED",
]);

const ENDS_WITH_VERDICT = new Set<OfficeEvent["event"]>(["TEST_FAILED", "REVIEW_BLOCKED", "SPEC_REJECTED"]);

function bump(n: number | null, by = 1): number {
  return Math.max(0, (n ?? 0) + by);
}

export function applyEvent(prev: Snapshot, ev: OfficeEvent): Snapshot {
  const s: Snapshot = structuredClone(prev);
  const p = isProvider(ev.provider) ? ev.provider : null;
  const prov = (id: ProviderId): ProviderState => s.providers[id];
  const touch = (id: ProviderId, patch: Partial<ProviderState>) => {
    Object.assign(s.providers[id], patch, { lastEventId: ev.id });
  };

  if (ev.wave !== undefined && ev.wave !== null) s.work.wave = ev.wave;
  if (ev.slice) s.work.slice = ev.slice;
  if (ev.task) s.work.task = ev.task;
  if (ev.attempt != null) s.work.attempt = ev.attempt;
  if (ev.maxAttempts != null) s.work.maxAttempts = ev.maxAttempts;

  const startRole = ROLE_BY_START[ev.event];
  if (startRole && p) {
    touch(p, {
      role: startRole,
      activity: activityForRole(startRole),
      health: "WORKING",
      task: ev.task ?? prov(p).task,
      slice: ev.slice ?? s.work.slice ?? prov(p).slice,
      startedAt: ev.timestamp,
      roleStartedAt: ev.timestamp,
      attempt: ev.attempt ?? null,
      maxAttempts: ev.maxAttempts ?? null,
      takeover: ev.metadata?.takeover === true,
      worktree: ev.worktree ?? prov(p).worktree,
      cooldownUntil: null,
      cooldownReason: null,
    });
    s.work.step = startRole;
  } else if (FINISHES.has(ev.event) && p) {
    touch(p, { activity: "DONE", health: "READY", ...(ev.event === "TASK_DONE" ? { takeover: false } : {}) });
  } else if (ENDS_WITH_VERDICT.has(ev.event) && p) {
    // a verifier that returned a failing verdict has finished its role; the task goes back to the implementer
    touch(p, { activity: "IDLE", health: "READY", role: null, roleStartedAt: null });
  }

  trackWorkers(s, ev, p);

  switch (ev.event) {
    case "SUPERVISOR_STARTED":
    case "SUPERVISOR_RESUMED": {
      // a grant writes the session first; the supervisor is RUNNING once it reports (SUPERVISOR_ALIVE)
      const starting = ev.status === "STARTING";
      s.supervisor.status = starting ? "STARTING" : "RUNNING";
      s.supervisor.alive = !starting;
      s.supervisor.stopRequested = false;
      s.supervisor.heartbeatAt = starting ? null : ev.timestamp;
      s.session.startedAt ??= ev.timestamp;
      s.session.stoppedAt = null;
      if (typeof ev.metadata?.sessionId === "string") s.session.id = ev.metadata.sessionId;
      break;
    }
    case "SUPERVISOR_ALIVE":
      s.supervisor.status = "RUNNING";
      s.supervisor.alive = true;
      s.supervisor.heartbeatAt = ev.timestamp;
      break;
    case "SUPERVISOR_PAUSED":
      s.supervisor.status = "PAUSED";
      s.supervisor.alive = false;
      s.supervisor.stopRequested = false;
      s.session.stoppedAt = ev.timestamp;
      break;
    case "SUPERVISOR_STOPPED":
      s.supervisor.status = "STOPPED";
      s.supervisor.alive = false;
      s.supervisor.stopRequested = false;
      s.session.stoppedAt = ev.timestamp;
      // nothing is in flight once the supervisor has stopped at a safe point
      s.work = { ...s.work, task: null, taskTitle: null, step: null, attempt: null, maxAttempts: null };
      break;
    case "GRACEFUL_STOP_STARTED":
      s.supervisor.stopRequested = true;
      break;
    case "TASK_QUEUED":
      if (s.queue) {
        s.queue.ready = bump(s.queue.ready);
        // a requeue (stop request / provider outage) moves a running task back; a new task adds one
        if (/^requeued/.test(ev.message ?? "")) s.queue.running = bump(s.queue.running, -1);
        else s.queue.total = bump(s.queue.total);
      }
      break;
    case "TASK_STARTED":
      if (s.queue) {
        s.queue.ready = bump(s.queue.ready, -1);
        s.queue.running = bump(s.queue.running);
      }
      break;
    case "TASK_DONE":
      if (s.queue) {
        s.queue.running = bump(s.queue.running, -1);
        s.queue.done = bump(s.queue.done);
      }
      break;
    case "AGENT_ASSIGNED":
      // the task moved from one provider to another: the previous holder has handed it over
      if (ev.fromProvider && ev.fromProvider !== p && prov(ev.fromProvider).activity !== "COOLDOWN") {
        touch(ev.fromProvider, { activity: "IDLE", health: "READY", role: null, task: null, slice: null, attempt: null, maxAttempts: null, startedAt: null, roleStartedAt: null, takeover: false });
      }
      break;
    case "RETRY":
      s.metrics.retries = bump(s.metrics.retries);
      if (p) touch(p, { activity: "RETRYING", health: "WORKING", attempt: ev.attempt ?? prov(p).attempt, maxAttempts: ev.maxAttempts ?? prov(p).maxAttempts, task: ev.task ?? prov(p).task, slice: ev.slice ?? s.work.slice });
      break;
    case "ESCALATION": {
      s.metrics.escalations = bump(s.metrics.escalations);
      const from = ev.fromProvider;
      const to = ev.toProvider;
      if (from) touch(from, { activity: "IDLE", health: "READY", role: null, task: null, slice: null, attempt: null, maxAttempts: null, startedAt: null, roleStartedAt: null, takeover: false });
      if (to) touch(to, { activity: "WAITING", health: "WORKING", role: null, task: ev.task ?? null, slice: ev.slice ?? s.work.slice, attempt: ev.attempt ?? null, maxAttempts: ev.maxAttempts ?? null, roleStartedAt: null, takeover: true });
      break;
    }
    case "COMMIT_CREATED":
      s.metrics.commits = bump(s.metrics.commits);
      if (ev.commit) {
        s.git.latestCommit = ev.commit;
        s.git.integrationHead = ev.commit;
        s.git.latestCommitAt = ev.timestamp;
        s.git.latestCommitSubject = ev.message ?? null;
      }
      break;
    case "PROVIDER_CALL":
      if (p) touch(p, { callsThisSession: bump(prov(p).callsThisSession) });
      break;
    case "PROVIDER_READY":
      if (p) touch(p, { health: "READY", activity: "IDLE", role: null, task: null, slice: null, attempt: null, maxAttempts: null, startedAt: null, roleStartedAt: null, cooldownUntil: null, cooldownReason: null, takeover: false, worktree: null });
      break;
    case "PROVIDER_UNAVAILABLE":
      if (p) touch(p, { health: "UNAVAILABLE", activity: "IDLE" });
      break;
    case "PROVIDER_COOLDOWN":
      if (p) {
        const until = typeof ev.metadata?.until === "string" ? ev.metadata.until : null;
        touch(p, { health: "COOLDOWN", activity: "COOLDOWN", cooldownUntil: until, cooldownReason: ev.message ?? null, role: null, task: null, slice: null, attempt: null, maxAttempts: null, roleStartedAt: null, takeover: false, worktree: null });
      }
      break;
    case "BLOCKED":
    case "QUEUE_STUCK":
    case "LEAD_BLOCKED": {
      const reason = ev.message ?? ev.event;
      // the supervisor's BLOCKED repeats the Lead's reason: keep the provider the Lead's event attributed it to
      const sameAsBefore = s.blocker?.reason === reason ? s.blocker : null;
      s.blocker = {
        category: typeof ev.metadata?.category === "string" ? ev.metadata.category : ev.event === "QUEUE_STUCK" ? "queue-stuck" : null,
        reason,
        humanDecision: typeof ev.metadata?.humanDecision === "string" ? ev.metadata.humanDecision : null,
        tasks: ev.task ? [ev.task] : [],
        at: sameAsBefore?.at ?? ev.timestamp,
        wave: ev.wave ?? s.work.wave,
        slice: ev.slice ?? sameAsBefore?.slice ?? s.work.slice,
        provider: p ?? sameAsBefore?.provider ?? null,
      };
      if (p) touch(p, { activity: "BLOCKED" });
      if (ev.task && s.queue && ev.event === "BLOCKED") {
        s.queue.running = bump(s.queue.running, -1);
        s.queue.blocked = bump(s.queue.blocked);
      }
      if (ev.provider === "supervisor" || ev.event === "QUEUE_STUCK") {
        s.supervisor.status = "BLOCKED";
        s.supervisor.alive = false;
        s.session.stoppedAt = ev.timestamp;
      }
      break;
    }
    case "SLICE_DONE":
      if (ev.slice && !s.session.completedSlices.includes(ev.slice)) s.session.completedSlices.push(ev.slice);
      break;
    case "HANDOFF_CREATED": {
      const h = HandoffSchema.safeParse(ev.metadata?.handoff);
      if (h.success) s.handoffs = [...s.handoffs.filter((x) => x.taskId !== h.data.taskId), h.data].slice(-20);
      break;
    }
    default:
      break;
  }
  return s;
}

const STEP_BY_EVENT: Partial<Record<OfficeEvent["event"], string>> = { IMPLEMENTATION_STARTED: "implement", TEST_STARTED: "tester", REVIEW_STARTED: "review", SPEC_REVIEW_STARTED: "review" };

/**
 * runnerActive as the runner would list it: a task is held by the worker instance that implements it (events with a
 * `worker`) from its implementation start until it is done, blocked, re-queued, escalated, or the supervisor stops.
 */
function trackWorkers(s: Snapshot, ev: OfficeEvent, p: ProviderId | null): void {
  const list = (s.runnerActive ??= []);
  const at = ev.task ? list.findIndex((a) => a.task === ev.task) : -1;
  if (ev.event === "SUPERVISOR_STOPPED") {
    s.runnerActive = [];
    return;
  }
  if (!ev.task) return;
  if (ev.event === "TASK_DONE" || (ev.event === "BLOCKED" && ev.provider !== "supervisor") || ev.event === "ESCALATION" || (ev.event === "TASK_QUEUED" && /^requeued/.test(ev.message ?? ""))) {
    if (at !== -1) list.splice(at, 1);
    return;
  }
  if ((ev.event === "IMPLEMENTATION_STARTED" || (ev.event === "AGENT_ASSIGNED" && ev.role === "IMPLEMENTER")) && ev.worker && p) {
    const entry = { task: ev.task, worker: ev.worker, provider: p, step: "implement", slot: ev.worktree ?? (at !== -1 ? list[at]!.slot : null), since: at !== -1 && list[at]!.worker === ev.worker ? list[at]!.since : ev.timestamp };
    if (at !== -1) list[at] = entry;
    else list.push(entry);
    return;
  }
  const step = STEP_BY_EVENT[ev.event];
  if (step && at !== -1) list[at] = { ...list[at]!, step };
}

