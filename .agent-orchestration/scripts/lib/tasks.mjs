// Task model, persistence and state machine.
//
// One JSON file per task under queue/tasks/ (atomic writes), plus an append-only audit log in
// state/events.jsonl. Nothing lives only in memory, so a killed process loses no history.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { LeaseLock, appendJsonl, ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { assertValid } from "./validate.mjs";

export const STATUSES = ["pending", "ready", "running", "review", "testing", "failed", "blocked", "done"];

const ALLOWED = {
  pending: ["ready", "blocked"],
  ready: ["running", "blocked", "pending"],
  running: ["testing", "failed", "blocked", "ready"],
  testing: ["review", "failed", "blocked", "running", "ready"],
  review: ["done", "failed", "blocked", "testing", "ready"],
  failed: ["ready", "blocked"],
  blocked: ["ready"], // only via an explicit human `agents:unblock`
  done: [],
};

const taskSchema = () => readJson(path.join(dirs.schemas, "task.schema.json"));
const tasksDir = () => ensureDir(path.join(dirs.queue, "tasks"));
const taskFile = (id) => path.join(tasksDir(), `${id}.json`);
export const eventsFile = () => path.join(dirs.state, "events.jsonl");

export function logEvent(type, data = {}) {
  appendJsonl(eventsFile(), { at: nowIso(), type, ...data });
}

export function newTask(input) {
  const t = {
    id: input.id,
    wave: input.wave,
    slice: input.slice ?? null,
    title: input.title,
    description: input.description,
    status: "pending",
    dependencies: input.dependencies ?? [],
    assignedAgent: null,
    complexity: input.complexity ?? "standard",
    allowedFiles: input.allowedFiles,
    acceptanceCriteria: input.acceptanceCriteria,
    source: input.source ?? {},
    gateProfile: input.gateProfile ?? "code",
    classification: input.classification ?? null, // { proposed, source: "lead"|"planner", reason } — the router adds the deterministic floor
    dispatch: input.dispatch ?? null, // the Claude Manager's { worker, depth, parallel, workers } after the governor's clamps (null = defaults)
    ...(input.splitFrom ? { splitFrom: input.splitFrom } : {}), // a scope-preserving part of a planner task (Claude Manager split)
    contextFiles: input.contextFiles ?? [],
    executions: [], // [{ attempt, provider, class, outcome }] — drives the Gemini/Codex → Claude escalation
    takeover: null, // set when the Lead Engineer takes the task over
    attemptCount: 0,
    createdAt: nowIso(),
    startedAt: null,
    completedAt: null,
    commitHash: null,
    blocker: null,
    notBefore: null,
    lastFeedback: null,
    branch: null,
    history: [],
  };
  return assertValid(taskSchema(), t, `task ${t.id}`);
}

export function saveTask(task) {
  writeJsonAtomic(taskFile(task.id), task);
  return task;
}

export function loadTask(id) {
  const t = readJson(taskFile(id), null);
  if (!t) throw new Error(`unknown task ${id}`);
  return t;
}

export function listTasks() {
  const dir = tasksDir();
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson(path.join(dir, f)))
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}

export function addTask(input) {
  if (fs.existsSync(taskFile(input.id))) throw new Error(`task ${input.id} already exists`);
  const t = newTask(input);
  saveTask(t);
  logEvent("task.created", { id: t.id, wave: t.wave });
  return t;
}

/** Move a task along an allowed edge; `patch` is merged in the same atomic write. */
export function transition(task, to, patch = {}, note = "") {
  const from = task.status;
  if (from !== to && !ALLOWED[from]?.includes(to)) throw new Error(`illegal transition ${from} -> ${to} for ${task.id}`);
  Object.assign(task, patch);
  task.status = to;
  task.history.push({ at: nowIso(), from, to, ...(note ? { note } : {}) });
  if (task.history.length > 200) task.history.splice(0, task.history.length - 200);
  saveTask(task);
  logEvent("task.transition", { id: task.id, from, to, note });
  return task;
}

/** pending -> ready once every dependency is done. Returns tasks promoted. */
export function resolveReadiness() {
  const all = listTasks();
  const done = new Set(all.filter((t) => t.status === "done").map((t) => t.id));
  const promoted = [];
  for (const t of all) {
    if (t.status === "pending" && t.dependencies.every((d) => done.has(d))) {
      transition(t, "ready", {}, "dependencies satisfied");
      promoted.push(t.id);
    }
  }
  return promoted;
}

export function dependencyCycle(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 2) return null;
    if (state.get(id) === 1) return [...trail, id];
    state.set(id, 1);
    for (const d of byId.get(id)?.dependencies ?? []) {
      if (!byId.has(d)) continue;
      const c = visit(d, [...trail, id]);
      if (c) return c;
    }
    state.set(id, 2);
    return null;
  };
  for (const t of tasks) {
    const c = visit(t.id, []);
    if (c) return c;
  }
  return null;
}

/* ---- leases: a task can be held by exactly one worker --------------------------------- */

export function taskLock(taskId, owner) {
  return new LeaseLock(path.join(ensureDir(dirs.locks), `task-${taskId}.lock`), owner);
}

/**
 * Pick the next claimable ready task for a worker. Returns { task, lock } or null.
 * `sinceOk` skips tasks in provider back-off (`notBefore`).
 */
export function claimNext(owner, ttlMs, { accept = () => true } = {}) {
  for (const t of listTasks()) {
    if (t.status !== "ready") continue;
    if (t.notBefore && Date.parse(t.notBefore) > Date.now()) continue;
    if (!accept(t)) continue;
    const lock = taskLock(t.id, owner);
    if (!lock.acquire(ttlMs, { task: t.id })) continue;
    // re-read under the lock: another worker might have changed it between list and acquire
    const fresh = loadTask(t.id);
    if (fresh.status !== "ready") {
      lock.release();
      continue;
    }
    return { task: fresh, lock };
  }
  return null;
}

/**
 * After a crash: tasks stuck in an active state whose lease is gone. The interrupted attempt counts
 * as a failed attempt; the task is re-queued (ready) unless its attempts are exhausted (blocked).
 */
export function recoverOrphans(maxAttempts = 3) {
  const recovered = [];
  for (const t of listTasks()) {
    if (!["running", "testing", "review"].includes(t.status)) continue;
    const lock = taskLock(t.id, "recovery");
    const cur = lock.read();
    const alive = cur && Date.parse(cur.expiresAt) > Date.now();
    if (alive) continue;
    // a crash is not the provider's failure: it must not count towards the Gemini/Codex → Claude escalation
    t.executions = (t.executions ?? []).map((e) => (e.outcome === "running" ? { ...e, outcome: "crashed" } : e));
    transition(t, "failed", { lastFeedback: "The orchestrator process died while this task was active. Start again from a clean worktree." }, "orphan recovery");
    if (t.attemptCount >= maxAttempts) {
      transition(t, "blocked", { blocker: { reason: "orchestrator crashed during the final attempt", category: "crash", error: t.lastFeedback, attemptsTried: [], files: [], recommendedHumanDecision: "Inspect reports/<task>/ and unblock when satisfied.", at: nowIso() } }, "orphan recovery: attempts exhausted");
    } else {
      transition(t, "ready", {}, "orphan recovery: re-queued");
    }
    try {
      fs.rmSync(lock.file, { force: true });
    } catch {
      /* ignore */
    }
    recovered.push(t.id);
  }
  return recovered;
}

export function summarize(tasks = listTasks()) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const t of tasks) counts[t.status]++;
  return { total: tasks.length, ...counts };
}
