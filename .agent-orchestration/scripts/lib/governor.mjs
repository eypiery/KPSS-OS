// Budget / Limit Governor — DETERMINISTIC. The Claude Manager decides how work is cut up and who does it; this module
// decides whether that is allowed right now. Nothing a model says can raise a limit here.
//
//   ledger      every provider call that reached a provider (state/budget/calls.jsonl), rolling window per provider
//   budget      human-owned INTERNAL CONSERVATIVE LIMITS per provider (config › governor.budget) — NOT the providers'
//               subscription quotas, which are not observable: OK → CONSERVE → MANAGER_ONLY → EXHAUSTED (the Manager's
//               provider keeps a reserve so the Manager can still decide when workers are out of calls). A real quota or
//               rate limit still arrives as a provider error and is handled as an outage, independently of these limits.
//   conserve    while Claude is conserving: LOW/MEDIUM work never falls back to (or is assigned to) Claude, Codex verifies
//               Gemini's work before Claude does, and Claude's depth is capped
//   workers     one task = one worker = one slot; per-provider caps (Claude 1 by default); parallel only when the work is
//               independent (no overlapping files, nothing exclusive running); a full cap WAITS — it never spills work
//               onto another provider
//   depth       light / standard / deep → model + reasoning effort per provider; class defaults, clamped by class
//   dispatch    the Manager's plan decisions (worker, depth, parallel, worker counts, scope-preserving splits) are
//               validated and clamped here before anything is queued
//
// A refused call or a waiting task NEVER spends an attempt: budget and cooldown waits have outage semantics.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { appendJsonl, ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { matchesAny } from "./glob.mjs";
import { CLASSES, effectiveClass, providerOrder, routeTask } from "./router.mjs";
import { dependencyCycle, logEvent } from "./tasks.mjs";

export const DEPTHS = ["light", "standard", "deep"];
const RANK = (d) => DEPTHS.indexOf(d);
const H = 3_600_000;
const NOT_CONSUMED = ["rate_limit", "auth", "unavailable", "unsupported"];
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{1,60}$/;

const DEFAULTS = {
  windowHours: 5,
  idleWaitMinutes: 10,
  workers: {},
  budget: {},
  conserve: { keepOffClasses: ["LOW", "MEDIUM", "CODEX_SPECIALIST"], verifiersPrefer: ["codex"], maxDepth: "standard", claudeFallbackAfterMinutes: 10 },
  depth: {
    defaultByClass: { LOW: "light", MEDIUM: "standard", HIGH: "standard", CRITICAL: "standard", CODEX_SPECIALIST: "standard" },
    minByClass: { HIGH: "standard", CRITICAL: "standard" },
    maxByClass: { LOW: "standard", MEDIUM: "standard", CODEX_SPECIALIST: "standard" },
    lightVerificationClasses: ["LOW"],
  },
  manager: { maxSplitsPerPlan: 3, maxPartsPerSplit: 4 },
};

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
function merge(a, b) {
  if (!isObj(b)) return b === undefined ? a : b;
  const out = { ...(isObj(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) if (!k.startsWith("$")) out[k] = merge(out[k], v);
  return out;
}

export function governorSettings(cfg) {
  return merge(DEFAULTS, cfg.orch.governor ?? {});
}

/** The Claude Manager runs in the read-only "lead" role (formerly "Lead Engineer"); every other role is a worker. */
export const isManagerRole = (roleKey) => roleKey === "lead";
export const conserveProvider = (cfg) => cfg.orch.roles.lead?.providers?.[0] ?? "claude";

/* ------------------------------------------------------------------------------ ledger ---------- */

export const ledgerFile = () => path.join(dirs.state, "budget", "calls.jsonl");
let ledgerCache = { key: null, rows: [] };

function readLedger() {
  const f = ledgerFile();
  let st;
  try {
    st = fs.statSync(f);
  } catch {
    return [];
  }
  const key = `${f}:${st.mtimeMs}:${st.size}`;
  if (ledgerCache.key !== key) {
    const rows = [];
    for (const line of fs.readFileSync(f, "utf8").split("\n")) {
      if (!line) continue;
      try {
        const r = JSON.parse(line);
        if (r && typeof r.provider === "string" && !Number.isNaN(Date.parse(r.at))) rows.push(r);
      } catch {
        /* a torn line is skipped, never fatal */
      }
    }
    ledgerCache = { key, rows };
  }
  return ledgerCache.rows;
}

/**
 * Record one provider call. Only calls that REACHED the provider consume budget (ok, agent error, timeout, abort);
 * a rate-limit / auth / outage reply did no work and is not counted.
 */
export function recordCall({ provider, role, ok, errorKind = null, task = null, worker = null, depth = null, at = nowIso() }) {
  if (!ok && NOT_CONSUMED.includes(errorKind)) return false;
  appendJsonl(ledgerFile(), { at, provider, role, kind: isManagerRole(role) ? "manager" : "worker", ok: !!ok, ...(task ? { task } : {}), ...(worker ? { worker } : {}), ...(depth ? { depth } : {}) });
  compactLedger();
  return true;
}

/** keep the ledger small: past 2 000 lines, rewrite it with the last 24 h only */
function compactLedger() {
  const rows = readLedger();
  if (rows.length < 2000) return;
  const keep = rows.filter((r) => Date.parse(r.at) > Date.now() - 24 * H);
  const tmp = `${ledgerFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, keep.map((r) => JSON.stringify(r)).join("\n") + (keep.length ? "\n" : ""));
  fs.renameSync(tmp, ledgerFile());
}

export function callsInWindow(cfg, provider, now = Date.now()) {
  const win = governorSettings(cfg).windowHours * H;
  return readLedger().filter((r) => r.provider === provider && Date.parse(r.at) > now - win && Date.parse(r.at) <= now);
}

/**
 * Where a provider stands against its INTERNAL conservative limit in the rolling window. Counts are measured calls, not
 * tokens. These limits are NOT the subscription quota (nothing here knows or estimates that quota): they are a deliberately
 * low internal ceiling the owner sets in config › governor.budget. `limitKind` says so for every consumer.
 */
export function budgetOf(cfg, provider, now = Date.now()) {
  const set = governorSettings(cfg);
  const win = set.windowHours * H;
  const calls = callsInWindow(cfg, provider, now);
  const managerUsed = calls.filter((c) => c.kind === "manager").length;
  const base = { provider, windowHours: set.windowHours, used: calls.length, managerUsed, workerUsed: calls.length - managerUsed };
  const b = set.budget[provider];
  if (!b?.callsPerWindow) return { ...base, limited: false, limitKind: null, level: "OK", cap: null, reserve: 0, conserveAt: null, workerRoomAt: null, managerRoomAt: null };
  const cap = b.callsPerWindow;
  const reserve = b.managerReserve ?? 0;
  const conserveAt = Math.ceil((cap * (b.conserveAtPercent ?? 100)) / 100);
  const used = calls.length;
  const level = used >= cap ? "EXHAUSTED" : used >= cap - reserve ? "MANAGER_ONLY" : used >= conserveAt ? "CONSERVE" : "OK";
  const times = calls.map((c) => Date.parse(c.at)).sort((a, b) => a - b);
  // room for one more call under `limit` once the (used - limit + 1)-th oldest call has left the window
  const roomAt = (limit) => (used < limit ? null : new Date(times[used - limit] + win).toISOString());
  return { ...base, limited: true, limitKind: "internal-conservative", cap, reserve, conserveAt, level, workerRoomAt: roomAt(cap - reserve), managerRoomAt: roomAt(cap), conserveEndsAt: roomAt(conserveAt) };
}

/** May this role call this provider now? A refusal carries retryAfterMs and must be treated as an outage (no attempt). */
export function admitCall(cfg, provider, roleKey, now = Date.now()) {
  const b = budgetOf(cfg, provider, now);
  if (!b.limited) return { ok: true, budget: b };
  if (b.level === "EXHAUSTED") return { ok: false, budget: b, reason: `internal budget: ${provider} used ${b.used}/${b.cap} calls of its internal limit in ${b.windowHours} h (not the subscription quota)`, retryAfterMs: Math.max(60_000, Date.parse(b.managerRoomAt) - now) };
  if (b.level === "MANAGER_ONLY" && !isManagerRole(roleKey)) {
    return { ok: false, budget: b, reason: `internal budget: ${provider} worker calls used up (${b.used}/${b.cap} of the internal limit in ${b.windowHours} h; ${b.reserve} kept for the Claude Manager; not the subscription quota)`, retryAfterMs: Math.max(60_000, Date.parse(b.workerRoomAt) - now) };
  }
  return { ok: true, budget: b };
}

/** Is the Manager's provider (Claude) at or over its conserve threshold? */
export function conserving(cfg, now = Date.now()) {
  const b = budgetOf(cfg, conserveProvider(cfg), now);
  return b.limited && b.level !== "OK" ? b : null;
}

function cooldownOf(provider, now = Date.now()) {
  const e = readJson(path.join(dirs.state, "provider-health.json"), {})[provider];
  return e && Date.parse(e.until) > now ? e : null;
}

/* ------------------------------------------------------------------------------ routing --------- */

/** The router's order with the budget applied: while Claude is conserving it is kept off LOW/MEDIUM/specialist work. */
export function governRoute(cfg, task, route, now = Date.now()) {
  const set = governorSettings(cfg);
  const out = { ...route, order: [...route.order], notes: [...(route.notes ?? [])], conserved: false };
  const cp = conserveProvider(cfg);
  const b = conserving(cfg, now);
  if (b && set.conserve.keepOffClasses.includes(route.class) && !task.takeover && !route.escalated && out.order.includes(cp)) {
    out.order = out.order.filter((p) => p !== cp);
    out.conserved = true;
    out.notes.push(`${cp} is conserving its budget (${b.used}/${b.cap} calls, ${b.level}) → not used for ${route.class} work`);
  }
  return out;
}

const fmtWait = (ms) => (ms < 60_000 ? `${Math.max(1, Math.ceil(ms / 1000))} s` : ms < 2 * H ? `${Math.round(ms / 60_000)} min` : `${(ms / H).toFixed(1)} h`);

/**
 * May the Manager's provider (Claude) take LOW/MEDIUM/specialist work over from a cheaper worker that is unavailable?
 * Only when that cheaper worker is out for a LONG time (a real outage, e.g. a quota reset hours away). A short rate-limit
 * cooldown means: wait for the cheaper worker (no attempt is spent) — never burn Claude on it. Takeovers, escalations and
 * an explicit Manager assignment of Claude are authority decisions and are not affected (conservation still applies).
 */
export function claudeFallback(cfg, task, route, provider, now = Date.now()) {
  const set = governorSettings(cfg);
  const cp = conserveProvider(cfg);
  if (provider !== cp || task.takeover || route.escalated || !set.conserve.keepOffClasses.includes(route.class)) return { ok: true };
  const minMs = (set.conserve.claudeFallbackAfterMinutes ?? 0) * 60_000;
  if (minMs <= 0) return { ok: true };
  for (const p of route.order.slice(0, Math.max(0, route.order.indexOf(cp)))) {
    const cool = cooldownOf(p, now);
    const left = cool ? Date.parse(cool.until) - now : (() => {
      const a = admitCall(cfg, p, "implementer", now);
      return a.ok ? null : a.retryAfterMs;
    })();
    if (left != null && left < minMs) return { ok: false, kind: "availability", reason: `waits for ${p} (${cool ? "cooling down" : "out of budget"} for ${fmtWait(left)}) instead of spending ${cp} on ${route.class} work`, retryAfterMs: Math.max(60_000, left) };
  }
  return { ok: true };
}

/** Tester / reviewer / guardian order: independent of the implementer, and Codex before Claude while Claude conserves. */
export function verifierOrder(cfg, roleKey, implementer, cls, now = Date.now()) {
  const set = governorSettings(cfg);
  let list = providerOrder(cfg, roleKey, { avoid: implementer });
  const cp = conserveProvider(cfg);
  if (implementer !== cp && set.conserve.keepOffClasses.includes(cls) && conserving(cfg, now) && list.includes(cp)) {
    const prefer = set.conserve.verifiersPrefer.filter((p) => list.includes(p) && p !== implementer);
    const rest = list.filter((p) => !prefer.includes(p));
    const i = rest.indexOf(cp);
    list = [...rest.slice(0, i), ...prefer, ...rest.slice(i)];
  }
  return list;
}

/* ------------------------------------------------------------------------------ depth ----------- */

export function clampDepth(cfg, depth, cls) {
  const d = governorSettings(cfg).depth;
  let out = DEPTHS.includes(depth) ? depth : d.defaultByClass[cls] ?? "standard";
  const min = d.minByClass[cls];
  const max = d.maxByClass[cls];
  if (min && RANK(out) < RANK(min)) out = min;
  if (max && RANK(out) > RANK(max)) out = max;
  return out;
}

/**
 * Depth (= model + reasoning effort profile) for one role call. Implementer: the Manager's choice, else the class default,
 * clamped by class. Verifiers: light for the classes the policy verifies lightly, standard otherwise. The Manager's
 * provider is capped while it conserves.
 */
export function depthFor(cfg, task, provider, { role = "implementer", cls = null, now = Date.now() } = {}) {
  const set = governorSettings(cfg);
  const klass = cls ?? effectiveClass(cfg, task).class;
  const notes = [];
  let depth;
  if (role === "implementer") {
    const want = task.dispatch?.depth ?? null;
    depth = clampDepth(cfg, want ?? set.depth.defaultByClass[klass], klass);
    if (want && want !== depth) notes.push(`depth ${want} → ${depth} (class ${klass})`);
  } else depth = set.depth.lightVerificationClasses.includes(klass) ? "light" : "standard";
  if (provider === conserveProvider(cfg) && RANK(depth) > RANK(set.conserve.maxDepth) && conserving(cfg, now)) {
    notes.push(`${provider} conserving → depth ${depth} capped at ${set.conserve.maxDepth}`);
    depth = set.conserve.maxDepth;
  }
  return { depth, notes };
}

/* ------------------------------------------------------------------------------ workers --------- */

function staticPrefix(glob) {
  const i = glob.search(/[*?{[]/);
  return (i === -1 ? glob : glob.slice(0, i)).replace(/\\/g, "/");
}
/** conservative: two file lists "may overlap" when one static prefix is a prefix of the other */
export function mayOverlap(a = [], b = []) {
  return a.some((x) => b.some((y) => {
    const px = staticPrefix(x);
    const py = staticPrefix(y);
    return px.startsWith(py) || py.startsWith(px);
  }));
}

/**
 * The runner's worker floor. One entry per running task: { id, provider, workerId, allowedFiles, exclusive }.
 * Caps: the slot count (total) and config › governor.workers per provider (lowered — never raised — by the Manager's
 * per-plan worker request carried on the task).
 */
export class WorkerPool {
  constructor(cfg, total) {
    this.total = total;
    this.caps = governorSettings(cfg).workers ?? {};
    this.map = new Map();
  }
  capFor(provider, entry = null) {
    const human = Number.isInteger(this.caps[provider]) ? this.caps[provider] : Infinity;
    const asked = entry?.workers?.[provider];
    return Math.min(human, Number.isInteger(asked) && asked >= 1 ? asked : Infinity);
  }
  count(provider) {
    let n = 0;
    for (const e of this.map.values()) if (e.provider === provider) n++;
    return n;
  }
  get size() {
    return this.map.size;
  }
  entries() {
    return [...this.map.values()];
  }
  get(id) {
    return this.map.get(id) ?? null;
  }
  /** structural checks (provider null = skip the per-provider cap) */
  check(entry, provider, { exclusive = false } = {}) {
    const others = [...this.map.values()].filter((e) => e.id !== entry.id);
    if (others.length >= this.total) return { ok: false, kind: "cap", reason: `all ${this.total} worker slot(s) busy` };
    if (others.some((e) => e.exclusive)) return { ok: false, kind: "exclusive", reason: `${others.find((e) => e.exclusive).id} runs alone (Claude Manager: parallel:false)` };
    if (exclusive && others.length) return { ok: false, kind: "exclusive", reason: "runs alone (Claude Manager: parallel:false) — waits for the running work to finish" };
    const clash = others.find((e) => mayOverlap(e.allowedFiles, entry.allowedFiles ?? []));
    if (clash) return { ok: false, kind: "independence", reason: `files may overlap with ${clash.id} (parallel work must be independent)` };
    if (provider) {
      const cap = this.capFor(provider, entry);
      if (others.filter((e) => e.provider === provider).length >= cap) return { ok: false, kind: "cap", reason: `${provider} worker cap ${cap} reached` };
    }
    return { ok: true };
  }
  nextId(provider) {
    const used = new Set([...this.map.values()].filter((e) => e.provider === provider).map((e) => e.workerId));
    for (let n = 1; ; n++) if (!used.has(`${provider}#${n}`)) return `${provider}#${n}`;
  }
  reserve(entry, provider, { exclusive = false } = {}) {
    const c = this.check(entry, provider, { exclusive });
    if (!c.ok) return c;
    const workerId = this.nextId(provider);
    this.map.set(entry.id, { id: entry.id, provider, workerId, allowedFiles: entry.allowedFiles ?? [], exclusive: !!exclusive, workers: entry.workers ?? null, since: Date.now() });
    return { ok: true, provider, workerId };
  }
  /** a fallback inside an attempt (outage of the reserved provider) moves the worker — only within that provider's cap */
  switch(id, provider) {
    const e = this.map.get(id);
    if (!e) return false;
    if (e.provider === provider) return true;
    if (this.count(provider) >= this.capFor(provider, e)) return false;
    e.workerId = this.nextId(provider);
    e.provider = provider;
    return true;
  }
  release(id) {
    this.map.delete(id);
  }
}

/**
 * May this ready task start now — BEFORE a slot is prepared or an agent is opened?
 * Returns { ok, provider, workerEntry, exclusive } or { ok:false, kind: independence|exclusive|cap|availability, reason, retryAfterMs? }.
 * A full cap waits for that worker; only a provider that is unavailable (cooldown / budget) lets the next one in the
 * governed order take the work (the existing outage fallback).
 */
export function admitTask(cfg, task, { pool, now = Date.now() } = {}) {
  const exclusive = task.dispatch?.parallel === false;
  const entry = { id: task.id, allowedFiles: task.allowedFiles, workers: task.dispatch?.workers ?? null };
  const pre = pool.check(entry, null, { exclusive });
  if (!pre.ok) return pre;
  const raw = routeTask(cfg, task);
  if (!raw.order.length) return { ok: true, provider: null, entry, exclusive }; // configuration gap: the pipeline BLOCKS it for a human
  const route = governRoute(cfg, task, raw, now);
  const waits = [];
  for (const p of route.order) {
    const cool = cooldownOf(p, now);
    if (cool) {
      waits.push({ why: `${p} cooling down until ${cool.until} (${cool.kind})`, ms: Date.parse(cool.until) - now });
      continue;
    }
    const a = admitCall(cfg, p, "implementer", now);
    if (!a.ok) {
      waits.push({ why: a.reason, ms: a.retryAfterMs });
      continue;
    }
    const f = claudeFallback(cfg, task, route, p, now);
    if (!f.ok) return f;
    if (pool.count(p) >= pool.capFor(p, entry)) return { ok: false, kind: "cap", reason: `waits for a free ${p} worker (cap ${pool.capFor(p, entry)})` };
    return { ok: true, provider: p, entry, exclusive, route };
  }
  if (route.conserved && !waits.length) waits.push({ why: route.notes.at(-1), ms: Math.max(60_000, Date.parse(conserving(cfg, now)?.conserveEndsAt ?? nowIso()) - now) });
  return { ok: false, kind: "availability", reason: waits.map((w) => w.why).join("; ") || "no eligible worker available", retryAfterMs: Math.max(60_000, Math.min(...waits.map((w) => w.ms ?? 60_000))) };
}

/* ------------------------------------------------------------------------------ Manager dispatch -- */

const clipLine = (s, max = 200) => {
  const first = String(s ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
};
const clipText = (s, max) => (String(s ?? "").length > max ? `${String(s).slice(0, max)} …` : String(s ?? ""));

/** Apply ONE Manager split; scope-preserving or refused. */
function applySplit(proposal, sp, auth, set) {
  if (!isObj(sp) || typeof sp.task !== "string") return { ok: false, reason: "malformed split" };
  const parent = proposal.tasks.find((t) => t.id === sp.task);
  if (!parent) return { ok: false, reason: `${sp.task} is not a task of this plan` };
  if (parent.splitFrom) return { ok: false, reason: `${sp.task} is already a split part` };
  const parts = sp.parts;
  if (!Array.isArray(parts) || parts.length < 2 || parts.length > set.manager.maxPartsPerSplit) return { ok: false, reason: `a split needs 2..${set.manager.maxPartsPerSplit} parts` };
  const suffixes = parts.map((p) => p?.suffix);
  if (!suffixes.every((s) => typeof s === "string" && /^[a-z]$/.test(s)) || new Set(suffixes).size !== suffixes.length) return { ok: false, reason: "part suffixes must be distinct single letters a-z" };
  const taken = new Set(proposal.tasks.map((t) => t.id));
  const parentCriteria = parent.acceptanceCriteria.map((c) => c.trim());
  const covered = new Set();
  const made = [];
  for (const p of parts) {
    const id = `${parent.id}${p.suffix}`;
    if (!TASK_ID.test(id) || taken.has(id)) return { ok: false, reason: `part id ${id} is invalid or already used` };
    if (auth?.slice && !id.startsWith(auth.slice)) return { ok: false, reason: `part id ${id} must start with the authorized slice ${auth.slice}` };
    if (!Array.isArray(p.allowedFiles) || !p.allowedFiles.length || !p.allowedFiles.every((f) => typeof f === "string" && f)) return { ok: false, reason: `part ${p.suffix} has no allowed files` };
    for (const f of p.allowedFiles) {
      const inParent = parent.allowedFiles.includes(f) || (!/[*?{[]/.test(f) && matchesAny(parent.allowedFiles, f));
      if (!inParent) return { ok: false, reason: `part ${p.suffix} adds ${f}, which ${parent.id} may not touch` };
    }
    if (!Array.isArray(p.acceptanceCriteria) || !p.acceptanceCriteria.length) return { ok: false, reason: `part ${p.suffix} has no acceptance criteria (a criterion would be dropped)` };
    for (const c of p.acceptanceCriteria) {
      if (!parentCriteria.includes(String(c).trim())) return { ok: false, reason: `part ${p.suffix} invents the criterion "${clipLine(c, 80)}" (criteria must be copied verbatim from ${parent.id})` };
      covered.add(String(c).trim());
    }
    const after = Array.isArray(p.after) ? p.after : [];
    if (!after.every((s) => suffixes.includes(s) && s !== p.suffix)) return { ok: false, reason: `part ${p.suffix} depends on an unknown part` };
    const title = `${parent.title} — ${clipLine(p.title, 80) || `part ${p.suffix}`}`;
    const description = `${clipText(p.description, 1200)}\n\nPart ${p.suffix} of ${parent.id} (split by the Claude Manager). Original task: ${clipText(parent.description, 1500)}`;
    made.push({ ...parent, id, title, description, allowedFiles: [...new Set(p.allowedFiles)], acceptanceCriteria: p.acceptanceCriteria.map((c) => String(c).trim()), dependencies: [...parent.dependencies, ...after.map((s) => `${parent.id}${s}`)], splitFrom: parent.id });
  }
  const missing = parentCriteria.filter((c) => !covered.has(c));
  if (missing.length) return { ok: false, reason: `the parts drop the criterion "${clipLine(missing[0], 80)}"` };
  const ids = made.map((t) => t.id);
  const tasks = proposal.tasks.flatMap((t) => (t.id === parent.id ? made : [{ ...t, dependencies: t.dependencies.flatMap((d) => (d === parent.id ? ids : [d])) }]));
  if (auth?.maxTasks && tasks.length > auth.maxTasks) return { ok: false, reason: `${tasks.length} tasks would exceed the authorized maxTasks ${auth.maxTasks}` };
  const cyc = dependencyCycle(tasks);
  if (cyc) return { ok: false, reason: `dependency cycle ${cyc.join(" → ")}` };
  return { ok: true, proposal: { ...proposal, tasks }, ids };
}

/**
 * Validate and clamp the Claude Manager's plan decisions. `manager` is the parsed Manager review
 * ({ ok, provider, tasks: Map(id → {class, reason, worker, depth, parallel, contextFiles}), workers, splits }) or null when
 * the Manager was unavailable (then every task keeps the deterministic defaults: dispatch = null).
 * Returns { proposal (splits applied, classification + dispatch set), report }.
 */
export function reviewDispatch(cfg, proposal, manager, auth, { baseSha = null } = {}) {
  void baseSha; // part files are subsets of already-linted parent globs; the plan lint re-runs on the result
  const set = governorSettings(cfg);
  const report = { decidedBy: manager?.ok ? manager.provider : null, clamped: [], rejected: [], workers: null, splits: { applied: [], rejected: [] } };
  let p = structuredClone(proposal);
  if (!manager?.ok) {
    for (const t of p.tasks) {
      t.classification = null;
      t.dispatch = null;
    }
    return { proposal: p, report };
  }
  const splits = Array.isArray(manager.splits) ? manager.splits : [];
  splits.forEach((sp, i) => {
    if (i >= set.manager.maxSplitsPerPlan) return report.splits.rejected.push({ task: sp?.task ?? "?", reason: `more than ${set.manager.maxSplitsPerPlan} splits per plan` });
    const r = applySplit(p, sp, auth, set);
    if (r.ok) {
      p = r.proposal;
      report.splits.applied.push({ task: sp.task, parts: r.ids });
    } else report.splits.rejected.push({ task: sp?.task ?? "?", reason: r.reason });
  });

  if (isObj(manager.workers)) {
    const w = {};
    for (const [prov, n] of Object.entries(manager.workers)) {
      if (!cfg.orch.providers[prov]) {
        report.rejected.push(`workers.${prov}: unknown provider`);
        continue;
      }
      if (!Number.isInteger(n) || n < 1) {
        report.rejected.push(`workers.${prov}: ${JSON.stringify(n)} is not a worker count ≥ 1`);
        continue;
      }
      const cap = Number.isInteger(set.workers[prov]) ? set.workers[prov] : cfg.orch.concurrency.implementers;
      w[prov] = Math.min(n, cap);
      if (w[prov] !== n) report.clamped.push(`workers.${prov}: ${n} → ${w[prov]} (human cap)`);
    }
    report.workers = w;
  }

  const ids = new Set(p.tasks.map((t) => t.id));
  const splitParents = new Set(report.splits.applied.map((s) => s.task));
  for (const id of manager.tasks?.keys?.() ?? []) if (!ids.has(id) && !splitParents.has(id)) report.rejected.push(`${id}: not a task of this plan — ignored`);

  for (const t of p.tasks) {
    const dec = manager.tasks?.get?.(t.id) ?? (t.splitFrom ? manager.tasks?.get?.(t.splitFrom) : null) ?? null;
    t.classification = dec && CLASSES.includes(dec.class) ? { proposed: dec.class, source: "lead", reason: dec.reason ?? "" } : null;
    const klass = effectiveClass(cfg, t).class;
    const allowed = routeTask(cfg, { ...t, executions: [], takeover: null, dispatch: null }).order;
    let worker = null;
    if (dec?.worker != null) {
      if (allowed.includes(dec.worker)) worker = dec.worker;
      else report.rejected.push(`${t.id}: worker ${dec.worker} is not allowed for class ${klass} (allowed: ${allowed.join(", ") || "none"})`);
    }
    let depth = null;
    if (dec?.depth != null) {
      if (!DEPTHS.includes(dec.depth)) report.rejected.push(`${t.id}: unknown depth ${JSON.stringify(dec.depth)}`);
      else {
        depth = clampDepth(cfg, dec.depth, klass);
        if (depth !== dec.depth) report.clamped.push(`${t.id}: depth ${dec.depth} → ${depth} (class ${klass})`);
      }
    }
    t.dispatch = { worker, depth, parallel: dec?.parallel !== false, workers: report.workers, decidedBy: manager.provider, ...(dec?.reason ? { reason: clipLine(dec.reason, 160) } : {}) };
  }
  return { proposal: p, report };
}

/* ------------------------------------------------------------------------------ audit / status --- */

/** Static policy checks (preflight): the governor block must say what the owner decided, consistently. */
export function validateGovernor(cfg) {
  const set = governorSettings(cfg);
  const out = [];
  const add = (ok, name, detail = "") => out.push({ ok: !!ok, name, detail });
  const lead = cfg.orch.roles.lead;
  add(set.windowHours > 0, "budget window is positive", `${set.windowHours} h`);
  for (const [p, n] of Object.entries(set.workers)) add(Number.isInteger(n) && n >= 1, `worker cap for ${p} is a whole number ≥ 1`, String(n));
  const cp = conserveProvider(cfg);
  if (lead) {
    // a pipeline without a Manager role runs on the deterministic rules alone (preflight warns about it separately)
    add(lead.mode === "read" && (lead.providers ?? []).length > 0, "Claude Manager runs read-only (it never writes code)", `lead: ${(lead.providers ?? []).join(",")} mode=${lead.mode}`);
    add(Number.isInteger(set.workers[cp]), `the Manager's provider (${cp}) has an explicit worker cap`, String(set.workers[cp]));
    add((set.budget[cp]?.managerReserve ?? 0) > 0, `the Manager's provider (${cp}) has a budget with a reserve for the Manager`, String(set.budget[cp]?.managerReserve ?? "no budget"));
  }
  for (const [p, b] of Object.entries(set.budget)) {
    add(Number.isInteger(b.callsPerWindow) && b.callsPerWindow > 0, `budget.${p}.callsPerWindow is a positive whole number`, String(b.callsPerWindow));
    add(Number.isInteger(b.managerReserve ?? 0) && (b.managerReserve ?? 0) >= 0 && (b.managerReserve ?? 0) < b.callsPerWindow, `budget.${p}.managerReserve is below the cap`, `${b.managerReserve ?? 0} < ${b.callsPerWindow}`);
    const pct = b.conserveAtPercent ?? 100;
    add(pct > 0 && pct <= 100, `budget.${p}.conserveAtPercent is 1..100`, String(pct));
  }
  add(set.conserve.keepOffClasses.every((c) => CLASSES.includes(c) && !["HIGH", "CRITICAL"].includes(c)), "conservation never takes Claude away from HIGH/CRITICAL work (that work waits instead)", set.conserve.keepOffClasses.join(","));
  add(DEPTHS.includes(set.conserve.maxDepth), "conservation depth cap is a known depth", set.conserve.maxDepth);
  const d = set.depth;
  for (const c of CLASSES) {
    const def = d.defaultByClass[c];
    add(DEPTHS.includes(def), `default depth for ${c} is known`, String(def));
    if (d.minByClass[c] && d.maxByClass[c]) add(RANK(d.minByClass[c]) <= RANK(d.maxByClass[c]), `min ≤ max depth for ${c}`);
  }
  add(set.manager.maxPartsPerSplit >= 2 && set.manager.maxSplitsPerPlan >= 0, "split limits are sane", `${set.manager.maxSplitsPerPlan} splits × ${set.manager.maxPartsPerSplit} parts`);
  return out;
}

/** Read-only snapshot for `agents:status` / `agents:budget`. `active` = the runner's active list (runner.json). */
export function governorSnapshot(cfg, { now = Date.now(), active = [] } = {}) {
  const set = governorSettings(cfg);
  const providers = {};
  for (const p of Object.keys(cfg.orch.providers).filter((k) => !k.startsWith("$"))) {
    const b = budgetOf(cfg, p, now);
    providers[p] = { ...b, cooldown: cooldownOf(p, now), workers: { active: active.filter((a) => a.provider === p).length, cap: Number.isInteger(set.workers[p]) ? set.workers[p] : null } };
  }
  const c = conserving(cfg, now);
  return { at: new Date(now).toISOString(), windowHours: set.windowHours, conserveProvider: conserveProvider(cfg), conserving: !!c, providers, slots: cfg.orch.concurrency.implementers };
}

export function renderBudgetLine(snap) {
  return "internal limits, not subscription quotas — " + Object.entries(snap.providers)
    .map(([p, b]) => `${p} ${b.used}${b.limited ? `/${b.cap}` : ""}${b.limited ? ` ${b.level}` : ""}${b.reserve ? ` (reserve ${b.reserve})` : ""} · workers ${b.workers.active}/${b.workers.cap ?? snap.slots}`)
    .join(" | ");
}

/** Persist the last governor wait per task (state/governor.json) and log a `governor.wait` event only when it changes. */
export function noteWait(taskId, w) {
  const f = path.join(ensureDir(dirs.state), "governor.json");
  const cur = readJson(f, { waits: {} });
  const key = `${w.kind}:${w.reason}`;
  if (cur.waits[taskId]?.key === key) return false;
  cur.waits[taskId] = { key, kind: w.kind, reason: w.reason, at: nowIso(), retryAfterMs: w.retryAfterMs ?? null };
  writeJsonAtomic(f, cur);
  logEvent("governor.wait", { id: taskId, kind: w.kind, reason: w.reason });
  return true;
}

export function clearWait(taskId) {
  const f = path.join(dirs.state, "governor.json");
  const cur = readJson(f, null);
  if (cur?.waits?.[taskId]) {
    delete cur.waits[taskId];
    writeJsonAtomic(f, cur);
  }
}
