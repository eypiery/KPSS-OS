// V3 team model: the Claude Manager (one, read-only: it decides, it never writes code) and the worker instances under
// it (claude#1, gemini#1, gemini#2, codex#1 …), plus the conversation between them. Everything is derived from the
// snapshot and the canonical events — never from a model's hidden reasoning: a message shows the real task message
// (the task title) and a one-line result/handoff summary that the orchestrator itself recorded.
import { PROVIDERS, WORKER_ID, workerNumber, workerProvider, type OfficeEvent, type ProviderId, type Role } from "./events";
import { instanceCount } from "./governor";
import type { Activity, GovernorState, Snapshot } from "./snapshot";

/* ------------------------------------------------------------------------------------------- team ---- */

export type ManagerState = "IDLE" | "REVIEWING" | "TRIAGE" | "BLOCKED" | "COOLDOWN";
export type WorkerState = "ACTIVE" | "IDLE" | "COOLDOWN" | "BLOCKED";

export interface ManagerView {
  provider: ProviderId;
  state: ManagerState;
  /** What it is deciding right now, in Turkish (null when idle). */
  doing: string | null;
  target: string | null;
  since: string | null;
  /** The last decision it made (verdict + target), from LEAD_* / triage events. */
  lastDecision: { text: string; at: string; tone: Tone } | null;
  decisions: number;
}

export interface WorkerView {
  id: string;
  provider: ProviderId;
  n: number;
  state: WorkerState;
  role: Role | null;
  activity: Activity;
  task: string | null;
  title: string | null;
  step: string | null;
  slot: string | null;
  since: string | null;
  depth: string | null;
  takeover: boolean;
  /** Why it is not working (cooldown reason / blocker), Turkish. */
  note: string | null;
}

export interface PoolView {
  provider: ProviderId;
  /** The governor's worker cap for this provider (null = no governor). */
  cap: number | null;
  instances: number;
  active: number;
  idle: number;
  cooldown: number;
  blocked: number;
  /** Ready tasks the governor holds back that name this provider. */
  waiting: number;
}

export interface TeamView {
  manager: ManagerView;
  workers: WorkerView[];
  pools: Record<ProviderId, PoolView>;
  totals: { active: number; idle: number; cooldown: number; blocked: number; waiting: number; workers: number };
}

const VERIFIER_ROLES = new Set<Role>(["TESTER", "REVIEWER", "SPEC_GUARDIAN", "PLANNER", "PROPOSER"]);
const STEP_ROLE: Record<string, Role> = { implement: "IMPLEMENTER", running: "IMPLEMENTER", tester: "TESTER", testing: "TESTER", review: "REVIEWER" };
const LEAD_VERDICTS = new Set<OfficeEvent["event"]>(["LEAD_ACCEPTED", "LEAD_REVISED", "LEAD_BLOCKED"]);

const isProvider = (p: unknown): p is ProviderId => typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);

/** The Manager's provider (roles.lead.providers[0] as the governor reports it; Claude otherwise). */
export function managerProviderOf(s: Snapshot): ProviderId {
  return s.governor?.conserveProvider ?? "claude";
}

export function deriveTeam(s: Snapshot, events: readonly OfficeEvent[], now: number): TeamView {
  const mp = managerProviderOf(s);
  const titles = s.taskTitles ?? {};
  const active = s.runnerActive ?? [];
  const seen = new Set<string>();
  const depthOf = new Map<string, string>();
  for (const e of events) {
    if (e.worker && WORKER_ID.test(e.worker)) {
      seen.add(e.worker);
      if (e.task && typeof e.metadata?.depth === "string") depthOf.set(`${e.worker}:${e.task}`, e.metadata.depth);
    }
  }

  const workers: WorkerView[] = [];
  for (const p of PROVIDERS) {
    const count = instanceCount(p, s.governor, active, [...seen]);
    for (let n = 1; n <= count; n++) workers.push(idleWorker(p, n));
  }
  const byId = (id: string) => workers.find((w) => w.id === id);
  const firstFree = (p: ProviderId) => workers.find((w) => w.provider === p && w.state === "IDLE");

  // 1. the runner's own record of who holds which task
  for (const a of active) {
    const w = (a.worker && byId(a.worker)) || (a.provider ? firstFree(a.provider) : undefined);
    if (!w) continue;
    // the instance implements its task; a later step means its work is being verified (it still holds the slot)
    const implementing = !a.step || STEP_ROLE[a.step] === "IMPLEMENTER" || a.step === "prepare";
    const stepRole = a.step ? STEP_ROLE[a.step.startsWith("gate") ? "tester" : a.step] : undefined;
    Object.assign(w, { state: "ACTIVE", role: "IMPLEMENTER", activity: implementing ? "IMPLEMENTING" : "WAITING", task: a.task, title: titles[a.task] ?? null, step: a.step, slot: a.slot, since: a.since, depth: depthOf.get(`${w.id}:${a.task}`) ?? null, note: implementing ? null : `doğrulanıyor: ${stepRole ? ROLE_TR[stepRole] : a.step}` });
  }

  // 2. a provider-level role the runner does not list (verifiers, planners, or an orchestrator without worker ids)
  for (const p of PROVIDERS) {
    const st = s.providers[p];
    // a finished role (DONE) or one without work is not work in progress
    if (!st.role || (p === mp && st.role === "LEAD") || st.activity === "DONE" || st.activity === "IDLE") continue;
    const held = workers.find((w) => w.provider === p && w.task === st.task && w.role === "IMPLEMENTER");
    if (st.role === "IMPLEMENTER" && held) {
      Object.assign(held, { activity: st.activity === "RETRYING" ? "RETRYING" : held.activity, takeover: st.takeover });
      continue;
    }
    if (!VERIFIER_ROLES.has(st.role) && st.role !== "IMPLEMENTER") continue;
    // an implementer the runner lists under another instance (or a task it no longer lists) is not re-invented here
    if (st.role === "IMPLEMENTER" && active.some((a) => a.task === st.task)) continue;
    const w = firstFree(p);
    if (!w) continue;
    Object.assign(w, { state: "ACTIVE", role: st.role, activity: st.activity, task: st.task, title: st.task ? (titles[st.task] ?? null) : null, step: null, slot: st.worktree, since: st.roleStartedAt ?? st.startedAt, takeover: st.takeover });
  }

  // 3. cooldown / unavailable / blocked: the free instances of that provider cannot take work
  for (const p of PROVIDERS) {
    const st = s.providers[p];
    const g = s.governor?.providers[p];
    const coolUntil = st.cooldownUntil ?? g?.cooldownUntil ?? null;
    const cooling = st.health === "COOLDOWN" || (coolUntil !== null && Date.parse(coolUntil) > now);
    for (const w of workers.filter((x) => x.provider === p && x.state === "IDLE")) {
      if (cooling) Object.assign(w, { state: "COOLDOWN", activity: "COOLDOWN", note: `cooldown${st.cooldownReason ?? g?.cooldownReason ? ` (${st.cooldownReason ?? g?.cooldownReason})` : ""}${coolUntil ? ` · ${hhmm(coolUntil)}'e kadar` : ""}` });
      else if (st.health === "UNAVAILABLE") Object.assign(w, { state: "BLOCKED", activity: "BLOCKED", note: "provider kullanılamıyor" });
    }
    // a task blocked on this provider's work (not the Manager's own verdict): the instance that held it
    if (st.activity === "BLOCKED" && !(p === mp && s.blocker?.provider === mp && !s.blocker.tasks.length)) {
      const t = s.blocker?.tasks[0] ?? st.task;
      const w = workers.find((x) => x.provider === p && x.task === t) ?? workers.find((x) => x.provider === p && x.state === "IDLE");
      if (w) Object.assign(w, { state: "BLOCKED", activity: "BLOCKED", task: t ?? w.task, title: t ? (titles[t] ?? null) : w.title, note: s.blocker?.reason ? clip(s.blocker.reason, 140) : "engellendi" });
    }
  }

  const manager = deriveManager(s, events, mp);
  const waits = s.governor?.waits ?? [];
  const pools = {} as Record<ProviderId, PoolView>;
  for (const p of PROVIDERS) {
    const mine = workers.filter((w) => w.provider === p);
    pools[p] = {
      provider: p,
      cap: s.governor?.providers[p].workerCap ?? null,
      instances: mine.length,
      active: mine.filter((w) => w.state === "ACTIVE").length,
      idle: mine.filter((w) => w.state === "IDLE").length,
      cooldown: mine.filter((w) => w.state === "COOLDOWN").length,
      blocked: mine.filter((w) => w.state === "BLOCKED").length,
      waiting: waits.filter((w) => new RegExp(`\\b${p}\\b`, "i").test(w.reason)).length,
    };
  }
  const sum = (k: "active" | "idle" | "cooldown" | "blocked") => PROVIDERS.reduce((n, p) => n + pools[p][k], 0);
  return { manager, workers, pools, totals: { active: sum("active"), idle: sum("idle"), cooldown: sum("cooldown"), blocked: sum("blocked"), waiting: waits.length, workers: workers.length } };
}

function idleWorker(p: ProviderId, n: number): WorkerView {
  return { id: `${p}#${n}`, provider: p, n, state: "IDLE", role: null, activity: "IDLE", task: null, title: null, step: null, slot: null, since: null, depth: null, takeover: false, note: null };
}

function deriveManager(s: Snapshot, events: readonly OfficeEvent[], mp: ProviderId): ManagerView {
  const st = s.providers[mp];
  const lead = events.filter((e) => e.provider === mp && (e.event === "LEAD_REVIEW_STARTED" || LEAD_VERDICTS.has(e.event) || (e.event === "ESCALATION" && /triage/i.test(e.message ?? ""))));
  const lastStart = [...lead].reverse().find((e) => e.event === "LEAD_REVIEW_STARTED") ?? null;
  const verdicts = lead.filter((e) => e.event !== "LEAD_REVIEW_STARTED");
  const last = verdicts.at(-1) ?? null;
  const lastDecision = last ? { text: decisionText(last), at: last.timestamp, tone: last.event === "LEAD_BLOCKED" ? ("bad" as const) : last.event === "ESCALATION" || last.event === "LEAD_REVISED" ? ("warn" as const) : ("ok" as const) } : null;
  const base = { provider: mp, lastDecision, decisions: verdicts.length };
  if (st.role === "LEAD" && st.activity === "LEAD_REVIEW") {
    const target = lastStart?.task ?? lastStart?.slice ?? st.task ?? st.slice;
    const triage = !!lastStart?.task;
    return { ...base, state: triage ? "TRIAGE" : "REVIEWING", doing: triage ? `${target} için triage: retry, takeover ya da block` : `${target ?? "slice"} önerisini/planını inceliyor`, target: target ?? null, since: st.roleStartedAt ?? lastStart?.timestamp ?? null };
  }
  if (s.blocker && s.blocker.provider === mp && (last?.event === "LEAD_BLOCKED" || st.activity === "BLOCKED")) return { ...base, state: "BLOCKED", doing: "İnsan kararı bekliyor", target: s.blocker.slice ?? null, since: s.blocker.at };
  if (st.health === "COOLDOWN") return { ...base, state: "COOLDOWN", doing: `Provider cooldown${st.cooldownUntil ? ` · ${hhmm(st.cooldownUntil)}'e kadar` : ""} (Manager reserve korunur)`, target: null, since: null };
  return { ...base, state: "IDLE", doing: null, target: null, since: null };
}

function decisionText(e: OfficeEvent): string {
  const target = e.task ?? e.slice ?? "";
  switch (e.event) {
    case "LEAD_ACCEPTED":
      return `KABUL · ${target}`;
    case "LEAD_REVISED":
      return `REVİZE · ${target}`;
    case "LEAD_BLOCKED":
      return `BLOCK · ${target}`;
    default:
      return `TAKEOVER · ${target} (${e.fromProvider ?? "?"} → ${e.toProvider ?? "?"})`;
  }
}

/* --------------------------------------------------------------------------------------- messages ---- */

export type Tone = "info" | "ok" | "warn" | "bad";
export type MessageKind = "ASSIGN" | "RESULT" | "HANDOFF" | "ESCALATION" | "DECISION" | "WAIT" | "COOLDOWN" | "BLOCK" | "RETRY" | "COMMIT";

export interface ActorRef {
  kind: "manager" | "worker" | "orchestrator" | "governor" | "human";
  /** "manager", "gemini#2", "gemini" (a provider whose instance is unknown), "orchestrator", "governor", "human". */
  id: string;
  label: string;
  provider: ProviderId | null;
}

export interface TeamMessage {
  id: string;
  at: string;
  kind: MessageKind;
  from: ActorRef;
  to: ActorRef;
  task: string | null;
  /** The message itself: one line, Turkish, from event fields only. */
  text: string;
  /** The real task message (title) or the handoff's own one-line summary. */
  detail: string | null;
  tone: Tone;
  dryRun: boolean;
}

export const MAX_MESSAGES = 60;

export const MANAGER: ActorRef = { kind: "manager", id: "manager", label: "Claude Manager", provider: "claude" };
export const ORCHESTRATOR: ActorRef = { kind: "orchestrator", id: "orchestrator", label: "Orkestratör", provider: null };
export const GOVERNOR: ActorRef = { kind: "governor", id: "governor", label: "Governor", provider: null };
export const HUMAN: ActorRef = { kind: "human", id: "human", label: "Siz (insan)", provider: null };

export function workerRef(id: string): ActorRef {
  const p = workerProvider(id);
  return { kind: "worker", id, label: `${cap(p ?? id)}#${workerNumber(id)}`, provider: p };
}

function providerRef(p: ProviderId): ActorRef {
  return { kind: "worker", id: p, label: `${cap(p)} worker`, provider: p };
}

const NEXT_TR: Record<string, string> = { retry: "retry", escalate: "escalation", takeover: "takeover", human: "insan kararı" };

const ROLE_TR: Record<Role, string> = { LEAD: "manager", PLANNER: "planlama", IMPLEMENTER: "uygulama", TESTER: "test", REVIEWER: "review", SPEC_GUARDIAN: "spec kontrolü", PROPOSER: "slice önerisi" };

/**
 * Who told whom what, newest first. A worker's instance comes from the event itself (`worker`) or from the runner's
 * record of who holds that task; otherwise the provider is named without an instance number (never guessed).
 */
export function deriveMessages(s: Snapshot, events: readonly OfficeEvent[]): TeamMessage[] {
  const titles = s.taskTitles ?? {};
  const holder = new Map<string, string>(); // task → worker instance, as the events and the runner show it
  for (const a of s.runnerActive ?? []) if (a.worker) holder.set(a.task, a.worker);
  const mp = managerProviderOf(s);
  const manager: ActorRef = { ...MANAGER, provider: mp };
  const out: TeamMessage[] = [];
  const assigned = new Set<string>();

  const who = (e: OfficeEvent, p: ProviderId | null): ActorRef | null => {
    if (e.worker && WORKER_ID.test(e.worker)) return workerRef(e.worker);
    if (!p) return null;
    const h = e.task ? holder.get(e.task) : undefined;
    if (h && workerProvider(h) === p && (e.role === "IMPLEMENTER" || e.event === "HANDOFF_CREATED" || e.event === "RETRY")) return workerRef(h);
    return providerRef(p);
  };
  const push = (e: OfficeEvent, kind: MessageKind, from: ActorRef, to: ActorRef, text: string, tone: Tone, detail: string | null = null) => {
    out.push({ id: e.id, at: e.timestamp, kind, from, to, task: e.task ?? null, text: clip(text, 200), detail: detail ? clip(detail, 200) : e.task ? (titles[e.task] ?? null) : null, tone, dryRun: e.metadata?.dryRun === true });
  };

  for (const e of events) {
    if (e.worker && e.task && WORKER_ID.test(e.worker)) holder.set(e.task, e.worker);
    const p = isProvider(e.provider) ? e.provider : null;
    const att = e.attempt != null ? ` (deneme ${e.attempt}${e.maxAttempts ? `/${e.maxAttempts}` : ""})` : "";
    const depth = typeof e.metadata?.depth === "string" ? ` · ${e.metadata.depth}` : "";
    switch (e.event) {
      case "SLICE_PROPOSED":
        if (p) push(e, "RESULT", providerRef(p), manager, `Slice önerisi: ${e.slice ?? "?"}`, "info", null);
        break;
      case "LEAD_ACCEPTED":
      case "LEAD_REVISED":
      case "LEAD_BLOCKED":
        if (p === mp) push(e, "DECISION", manager, e.event === "LEAD_BLOCKED" ? HUMAN : ORCHESTRATOR, e.event === "LEAD_BLOCKED" ? `BLOCK: ${e.message ?? e.slice ?? ""}` : `${e.event === "LEAD_ACCEPTED" ? "KABUL" : "REVİZE"}: ${e.task ?? e.slice ?? ""}${e.message && !/^(ACCEPT|REVISE)$/i.test(e.message) ? ` — ${e.message}` : ""}`, e.event === "LEAD_BLOCKED" ? "bad" : e.event === "LEAD_REVISED" ? "warn" : "ok", null);
        break;
      case "PLAN_APPROVED":
        if (p) push(e, "RESULT", providerRef(p), manager, `Plan hazır${e.slice ? ` (${e.slice})` : ""}${e.message ? `: ${e.message}` : ""}`, "ok", null);
        break;
      case "PLAN_REJECTED":
        if (p) push(e, "RESULT", providerRef(p), manager, `Plan reddedildi${e.message ? `: ${e.message}` : ""}`, "bad", null);
        break;
      case "AGENT_ASSIGNED":
      case "IMPLEMENTATION_STARTED": {
        if (!p || !e.task) break;
        const role = e.role ?? (e.event === "IMPLEMENTATION_STARTED" ? "IMPLEMENTER" : null);
        if (!role) break;
        const key = `${e.task}:${e.attempt ?? ""}:${role}:${e.worker ?? p}`;
        if (assigned.has(key)) break;
        assigned.add(key);
        if (role === "IMPLEMENTER") push(e, "ASSIGN", manager, who(e, p)!, `Görev: ${e.task}${att}${depth}${e.metadata?.takeover ? " · takeover" : ""}`, "info");
        else push(e, "ASSIGN", ORCHESTRATOR, providerRef(p), `${ROLE_TR[role]}: ${e.task}${att}`, "info");
        break;
      }
      case "TEST_PASSED":
        if (p) push(e, "RESULT", providerRef(p), manager, `Test geçti: ${e.task ?? ""}${e.message ? ` (${e.message})` : ""}`, "ok");
        break;
      case "TEST_FAILED":
        if (p) push(e, "RESULT", providerRef(p), manager, `Test kaldı: ${e.task ?? ""}${e.message ? ` — ${e.message}` : ""}`, "bad");
        break;
      case "REVIEW_ACCEPTED":
      case "SPEC_ACCEPTED":
        if (p) push(e, "RESULT", providerRef(p), manager, `${e.event === "SPEC_ACCEPTED" ? "Spec" : "Review"} onay: ${e.task ?? ""}`, "ok");
        break;
      case "REVIEW_BLOCKED":
      case "SPEC_REJECTED":
        if (p) push(e, "RESULT", providerRef(p), manager, `${e.event === "SPEC_REJECTED" ? "Spec" : "Review"} red: ${e.task ?? ""}${e.message ? ` — ${e.message}` : ""}`, "bad");
        break;
      case "RETRY":
        if (p) push(e, "RETRY", ORCHESTRATOR, who(e, p)!, `Tekrar dene: ${e.task ?? ""}${att}`, "warn");
        break;
      case "ESCALATION":
        push(e, "ESCALATION", manager, e.toProvider ? providerRef(e.toProvider) : ORCHESTRATOR, `Escalation: ${e.task ?? ""} ${e.fromProvider ?? "?"} → ${e.toProvider ?? "?"}${e.message ? ` (${e.message.replace(/^(Lead|Manager) triage:\s*/i, "")})` : ""}`, "warn");
        break;
      case "HANDOFF_CREATED": {
        const from = who(e, p ?? e.fromProvider ?? null) ?? ORCHESTRATOR;
        const summary = typeof e.metadata?.summary === "string" ? e.metadata.summary : null;
        const next = e.metadata?.next as { action?: unknown; to?: unknown } | undefined;
        const h = e.metadata?.handoff as { changedFiles?: unknown[]; tests?: { status?: string }[]; nextDependency?: unknown } | undefined;
        // lib/handoff.mjs › next.action: none | retry | escalate | takeover | human
        const action = typeof next?.action === "string" ? NEXT_TR[next.action] : undefined;
        const nextText = action ? ` → ${action}${typeof next?.to === "string" ? ` (${next.to})` : ""}` : typeof h?.nextDependency === "string" ? ` → sıradaki: ${h.nextDependency}` : "";
        const facts = h ? ` · ${h.changedFiles?.length ?? 0} dosya · ${(h.tests ?? []).filter((t) => t.status === "pass").length}/${(h.tests ?? []).length} kontrol geçti` : "";
        push(e, "HANDOFF", from, manager, `Handoff: ${e.task ?? ""}${facts}${nextText}`, "ok", summary ?? (e.task ? (titles[e.task] ?? null) : null));
        break;
      }
      case "GOVERNOR_WAIT":
        push(e, "WAIT", GOVERNOR, manager, `${e.task ?? "Görev"} bekletiliyor${e.status ? ` (${e.status})` : ""}: ${e.message ?? ""}`, "warn");
        break;
      case "PROVIDER_COOLDOWN":
        if (p) push(e, "COOLDOWN", GOVERNOR, manager, `${cap(p)} cooldown${e.message ? ` (${e.message})` : ""}${typeof e.metadata?.until === "string" ? ` · ${hhmm(e.metadata.until)}'e kadar` : ""} — deneme harcanmaz`, "warn", null);
        break;
      case "COMMIT_CREATED":
        push(e, "COMMIT", ORCHESTRATOR, manager, `Commit ${e.commit?.slice(0, 7) ?? ""}: ${e.task ?? ""}`, "ok");
        break;
      case "BLOCKED":
      case "QUEUE_STUCK":
        if (e.provider === "supervisor" || e.event === "QUEUE_STUCK") push(e, "BLOCK", ORCHESTRATOR, HUMAN, `İnsan kararı gerekli: ${e.message ?? e.event}`, "bad", typeof e.metadata?.humanDecision === "string" ? e.metadata.humanDecision : null);
        else if (p) push(e, "BLOCK", who(e, p)!, manager, `Engellendi: ${e.task ?? ""}${e.message ? ` — ${e.message}` : ""}`, "bad");
        break;
      default:
        break;
    }
  }
  return out.reverse().slice(0, MAX_MESSAGES);
}

/* ---------------------------------------------------------------------------------------- helpers ---- */

export const cap = (p: string) => p.charAt(0).toUpperCase() + p.slice(1);
const hhmm = (iso: string) => new Date(iso).toISOString().slice(11, 16) + " UTC";
function clip(t: string, n: number): string {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}

/** Governor level → Turkish label (the limits are internal conservative ceilings, never a provider quota). */
export const LEVEL_TR: Record<GovernorState["providers"]["claude"]["level"], string> = {
  OK: "normal",
  CONSERVE: "tasarruf",
  MANAGER_ONLY: "yalnız Manager",
  EXHAUSTED: "iç limit doldu",
};
