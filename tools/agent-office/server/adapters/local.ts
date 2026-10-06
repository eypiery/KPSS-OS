// LOCAL adapter: reads the real orchestrator's runtime files under KPSS_ORCHESTRATION_ROOT (the
// `.agent-orchestration` directory of the control worktree). It only ever calls fs read functions and the two
// fixed git queries in ../git.ts. It never imports the orchestrator's own modules: several of those create
// directories as a side effect of reading (e.g. tasks.mjs › tasksDir → ensureDir), which would break read-only.
import fs from "node:fs";
import path from "node:path";
import { PROVIDERS, WORKER_ID, type OfficeEvent, type ProviderId } from "../../shared/events";
import type { GovernorState, Handoff, Snapshot } from "../../shared/snapshot";
import { RawGovernorConfigSchema, computeGovernor, ledgerCall, type LedgerCall } from "../../shared/governor";
import { redactDeep } from "../../shared/redact";
import { EventStore } from "../event-store";
import { Listeners, type AdapterUpdate, type OrchestratorAdapter, type TaskSummary } from "../adapter";
import { PathRejected, SAFE_ID, realInside, resolveInside } from "../safe-path";
import { commitFiles, commitInfo, execGit, revParse, type GitRunner } from "../git";
import { ATTEMPT_RECORDS, AttemptRecordSchemas, GATE_RECORD, GateRecordSchema, buildHandoff, type AttemptRecords } from "./handoff";
import {
  RawAuthorizationSchema,
  RawConfigSchema,
  RawDryRunSchema,
  RawHealthSchema,
  RawLeaseSchema,
  RawRunnerSchema,
  RawSessionSchema,
  RawTaskSchema,
  buildSnapshot,
  eventId,
  inFlight,
  mapHistoryEvent,
  mapOrchestratorEvent,
  parseRoleLogName,
  roleOfKey,
  toDryRun,
  type LocalState,
  type RawTask,
  type RoleLog,
} from "./local-normalize";
import { z } from "zod";

/** Files that must exist for the source to count as an orchestration root. */
export const REQUIRED = ["config/orchestration.json", "scripts/ao.mjs"] as const;
const MAX_TASK_FILES = 2000;
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const FIRST_READ_TAIL_BYTES = 1024 * 1024;

type Diag = string[];

/** Incremental, read-only tail of an append-only JSONL file. Handles truncation/rotation by restarting. */
export class JsonlTail {
  private offset = -1;
  private partial = "";
  private head = "";
  constructor(private readonly file: () => string | null) {}

  read(diag: Diag): string[] {
    const f = this.file();
    if (!f || !fs.existsSync(f)) {
      this.offset = -1;
      this.head = "";
      return [];
    }
    const size = fs.statSync(f).size;
    let skipFirst = false;
    if (this.offset === -1) {
      // first read: only the tail, and the first (probably partial) line of that tail is dropped
      this.offset = Math.max(0, size - FIRST_READ_TAIL_BYTES);
      skipFirst = this.offset > 0;
      this.partial = "";
      this.head = headOf(f);
    }
    // The orchestrator only appends, so the file's first bytes never change (they can only grow up to HEAD_BYTES).
    // If they do, the file was replaced (a wiped runtime, or a new log already longer than our offset), and
    // continuing at the old offset would cut lines in half.
    const head = headOf(f);
    if (size < this.offset || !head.startsWith(this.head)) {
      diag.push(`${path.basename(f)} ${size < this.offset ? "shrank" : "was replaced"} (rotated or truncated) — re-reading it`);
      this.offset = Math.max(0, size - FIRST_READ_TAIL_BYTES);
      skipFirst = this.offset > 0;
      this.partial = "";
    }
    this.head = head;
    if (size === this.offset) return [];
    const fd = fs.openSync(f, "r");
    try {
      const len = Math.min(size - this.offset, 4 * 1024 * 1024);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, this.offset);
      this.offset += len;
      const lines = (this.partial + buf.toString("utf8")).split("\n");
      this.partial = lines.pop() ?? "";
      if (skipFirst) lines.shift();
      return lines.filter((l) => l.trim());
    } finally {
      fs.closeSync(fd);
    }
  }
}

export interface LocalAdapterOptions {
  root: string;
  pollMs?: number;
  maxEvents?: number;
  now?: () => number;
  git?: GitRunner;
}

export class LocalAdapter implements OrchestratorAdapter {
  readonly mode = "local" as const;
  private readonly store: EventStore;
  private readonly listeners = new Listeners<AdapterUpdate>();
  private readonly eventsTail: JsonlTail;
  private readonly historyTail: JsonlTail;
  /** Budget/Limit Governor ledger (its newest LEDGER_TAIL_BYTES), re-read only when the file changed. */
  private ledger: { stamp: string; calls: LedgerCall[] } = { stamp: "", calls: [] };
  private snapshot: Snapshot;
  private tasks: RawTask[] = [];
  private timer: NodeJS.Timeout | null = null;
  private refreshing = false;
  private lastSteps = new Map<string, string>();
  private stopSeen = false;
  private calls: LocalState["calls"] = {};
  private callsSince: string | null = null;
  readonly malformed = { events: 0, history: 0 };
  /** Which sessions history.jsonl shows as running (granted, not yet paused/blocked) — the dry-run boundary. */
  readonly sessions = new SessionTracker();
  private leadBlock: LocalState["leadBlock"] = null;
  /** Role logs already announced as AGENT_ASSIGNED, per `<task>/attempt-<n>`. */
  private assigned = new BoundedMap<string, Set<string>>(200);
  /** `<task>:<from>:<to>` escalations already in the stream (from lead triage or a routing record). */
  private escalations = new BoundedMap<string, true>(500);
  private handoffCache = new BoundedMap<string, { mtimeMs: number; handoff: Handoff | null }>(200);
  private commitFileCache = new BoundedMap<string, string[] | null>(200);
  /** Handoffs carried by canonical HANDOFF_CREATED events (future orchestrator record), newest per task. */
  private eventHandoffs = new BoundedMap<string, Handoff>(50);

  constructor(private readonly opts: LocalAdapterOptions) {
    this.store = new EventStore(opts.maxEvents ?? 1000);
    this.eventsTail = new JsonlTail(() => this.file("state", "events.jsonl"));
    this.historyTail = new JsonlTail(() => this.file("state", "continuous", "history.jsonl"));
    this.snapshot = buildSnapshot(this.offlineState(["not read yet"]));
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now();
  }

  private get label(): string {
    return `${path.basename(path.dirname(this.opts.root))}/${path.basename(this.opts.root)}`;
  }

  private offlineState(diagnostics: string[]): LocalState {
    return { now: this.now(), label: this.label, diagnostics, offline: true, config: null, session: null, supervisorLease: null, runner: null, tasks: [], health: null, stopMarker: false, roleLogs: {}, calls: {}, git: { integrationHead: null, subject: null, at: null } };
  }

  /** Resolves a fixed relative path inside the root; null when it does not exist or is refused. */
  private file(...segments: string[]): string | null {
    try {
      return realInside(this.opts.root, ...segments);
    } catch (e) {
      if (e instanceof PathRejected) return null;
      throw e;
    }
  }

  private readJson<T>(schema: z.ZodType<T>, diag: Diag, ...segments: string[]): T | null {
    const f = this.file(...segments);
    if (!f) return null;
    try {
      if (fs.statSync(f).size > MAX_JSON_BYTES) {
        diag.push(`${segments.join("/")} is larger than ${MAX_JSON_BYTES} bytes — skipped`);
        return null;
      }
      const parsed = schema.safeParse(JSON.parse(fs.readFileSync(f, "utf8")));
      if (!parsed.success) {
        diag.push(`${segments.join("/")} does not match the expected shape — ignored`);
        return null;
      }
      return parsed.data;
    } catch (e) {
      // a file being replaced atomically can be momentarily unreadable; that is a diagnostic, not a crash
      diag.push(`${segments.join("/")} is unreadable (${e instanceof SyntaxError ? "corrupt JSON" : (e as NodeJS.ErrnoException).code ?? "error"})`);
      return null;
    }
  }

  /** Startup/refresh validation of the root itself. */
  checkRoot(): string[] {
    const problems: string[] = [];
    let st: fs.Stats | null = null;
    try {
      st = fs.statSync(this.opts.root);
    } catch {
      return [`KPSS_ORCHESTRATION_ROOT does not exist: ${this.label}`];
    }
    if (!st.isDirectory()) return [`KPSS_ORCHESTRATION_ROOT is not a directory: ${this.label}`];
    for (const r of REQUIRED) if (!this.file(...r.split("/"))) problems.push(`required file missing: ${r}`);
    return problems;
  }

  async start(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.opts.pollMs ?? 1500);
  }

  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async refresh(): Promise<AdapterUpdate> {
    if (this.refreshing) return { snapshot: this.snapshot, events: [] };
    this.refreshing = true;
    try {
      const update = await this.readOnce();
      this.listeners.emit(update);
      return update;
    } catch (e) {
      // never crash the bridge on a source problem
      this.snapshot = buildSnapshot(this.offlineState([`source read failed: ${(e as Error).message.slice(0, 200)}`]));
      const update = { snapshot: this.snapshot, events: [] };
      this.listeners.emit(update);
      return update;
    } finally {
      this.refreshing = false;
    }
  }

  private async readOnce(): Promise<AdapterUpdate> {
    const rootProblems = this.checkRoot();
    if (rootProblems.length) {
      this.snapshot = redactDeep(buildSnapshot(this.offlineState(rootProblems)));
      return { snapshot: this.snapshot, events: [] };
    }
    const diag: Diag = [];
    const now = this.now();
    const config = this.readJson(RawConfigSchema, diag, "config", "orchestration.json");
    const maxAttempts = config?.retry?.maxAttempts ?? null;
    const session = this.readJson(RawSessionSchema, diag, "state", "continuous", "session.json");
    const supervisorLease = this.readJson(RawLeaseSchema, diag, "locks", "supervisor.lock");
    const runner = this.readJson(RawRunnerSchema, diag, "state", "runner.json");
    const health = this.readJson(RawHealthSchema, diag, "state", "provider-health.json");
    const stopMarker = !!this.file("state", "STOP");
    this.tasks = this.readTasks(diag);

    // events (incremental)
    const raw: OfficeEvent[] = [];
    for (const line of this.eventsTail.read(diag)) {
      const rec = parseLine(line);
      if (!rec) {
        this.malformed.events++;
        continue;
      }
      const mapped = mapOrchestratorEvent(rec, eventId("ev", line), maxAttempts);
      for (const e of mapped) {
        if (e.event === "ESCALATION" && e.task && e.fromProvider && e.toProvider) this.escalations.set(`${e.task}:${e.fromProvider}:${e.toProvider}`, true);
        if (e.event === "HANDOFF_CREATED" && e.task && e.metadata?.handoff) this.eventHandoffs.set(e.task, e.metadata.handoff as Handoff);
      }
      raw.push(...mapped);
      this.countCall(rec, session?.startedAt ?? null, session && session.status !== "RUNNING" && session.stoppedAt ? session.stoppedAt : null);
    }
    for (const line of this.historyTail.read(diag)) {
      const rec = parseLine(line);
      if (!rec) {
        this.malformed.history++;
        continue;
      }
      const dryRun = this.sessions.observe(rec, session, now);
      const mapped = mapHistoryEvent(rec, eventId("hi", line));
      for (const e of mapped) if (dryRun) e.metadata = { ...e.metadata, dryRun: true };
      if (rec.type === "slice.lead" && rec.verdict === "BLOCK" && !dryRun && typeof rec.at === "string") {
        this.leadBlock = { sessionId: typeof rec.sessionId === "string" ? rec.sessionId : null, slice: typeof rec.slice === "string" ? rec.slice : null, provider: isProviderId(rec.provider) ? rec.provider : null, at: rec.at };
      }
      raw.push(...mapped);
    }
    if (this.malformed.events + this.malformed.history) diag.push(`${this.malformed.events + this.malformed.history} malformed log line(s) ignored`);

    // derived events from observed state changes (runner.json steps, STOP marker, supervisor lease)
    raw.push(...this.observeSteps(runner, now), ...this.observeStop(stopMarker, now), ...this.observeAlive(session, supervisorLease, now));

    // role logs of the active attempts and of supervisor-level discovery/planning
    const roleLogs: Record<string, RoleLog[]> = {};
    for (const a of inFlight(runner?.active ?? [], this.tasks)) {
      const t = this.tasks.find((x) => x.id === a.id);
      if (!t || !SAFE_ID.test(a.id)) continue;
      const attempt = t.attemptCount ?? 0;
      const dir = ["reports", a.id, `attempt-${attempt}`];
      roleLogs[a.id] = this.roleLogsIn(dir);
      raw.push(...this.observeAssignments(t, attempt, roleLogs[a.id]!), ...this.observeRouting(t, attempt, dir, diag));
    }
    if (session && (session.phase === "DISCOVERING" || session.phase === "PLANNING")) {
      const wave = String(session.currentWave ?? "");
      const dir = session.phase === "DISCOVERING" ? ["reports", "continuous", `discovery-w${wave}`] : ["reports", `plan-w${wave}${session.activeSlice ? `-${session.activeSlice}` : ""}`];
      if (/^\d{1,3}$/.test(wave)) roleLogs["@supervisor"] = this.roleLogsIn(dir);
    }

    const git = await this.readGit(config?.target?.integrationBranch ?? null);
    const res = this.store.add(redactDeep(raw));
    if (res.rejected.length) diag.push(`${res.rejected.length} event(s) failed validation and were dropped`);

    const auth = this.readJson(RawAuthorizationSchema, diag, "config", "authorization.json");
    const continuousEnabled = auth ? auth.continuous?.enabled === true : null;
    const lastDryRun = toDryRun(this.readJson(RawDryRunSchema, diag, "reports", "continuous", "dry-run.json"));
    const handoffs = await this.readHandoffs(runner, diag);
    const governor = this.readGovernor(config, health, now, diag);

    this.snapshot = redactDeep(
      buildSnapshot({
        now,
        label: this.label,
        diagnostics: diag,
        offline: false,
        config,
        session,
        supervisorLease,
        runner,
        tasks: this.tasks,
        health,
        stopMarker,
        roleLogs,
        calls: this.calls,
        git,
        continuousEnabled,
        lastDryRun,
        handoffs,
        leadBlock: this.leadBlock,
        governor,
      }),
    );
    return { snapshot: this.snapshot, events: res.added };
  }

  /**
   * The Budget/Limit Governor as the orchestrator sees it: its config block, the measured-call ledger, live provider
   * cooldowns and the waits it recorded for open tasks. Null for an orchestrator from before the Claude Manager.
   */
  private readGovernor(config: z.infer<typeof RawConfigSchema> | null, health: z.infer<typeof RawHealthSchema> | null, now: number, diag: Diag): GovernorState | null {
    const cfg = RawGovernorConfigSchema.safeParse((config as Record<string, unknown> | null)?.governor);
    if (!cfg.success) return null;
    const calls = this.readLedger(diag);
    const cooldowns: Partial<Record<ProviderId, { until: string; reason: string | null }>> = {};
    for (const p of PROVIDERS) {
      const h = health?.[p];
      if (h && !Number.isNaN(Date.parse(h.until))) cooldowns[p] = { until: new Date(h.until).toISOString(), reason: h.kind ?? null };
    }
    const open = new Set(this.tasks.filter((t) => t.status !== "done").map((t) => t.id));
    const rawWaits = this.readJson(RawGovernorWaitsSchema, diag, "state", "governor.json")?.waits ?? {};
    const waits = Object.entries(rawWaits)
      .filter(([id, w]) => open.has(id) && !Number.isNaN(Date.parse(w.at)))
      .map(([id, w]) => ({ task: id, kind: w.kind ?? "wait", reason: (w.reason ?? "").slice(0, 300), at: new Date(w.at).toISOString() }))
      .sort((a, b) => b.at.localeCompare(a.at));
    const roles = (config as { roles?: { lead?: { providers?: unknown[] } } } | null)?.roles;
    const lead = roles?.lead?.providers?.[0];
    const slots = (config as { concurrency?: { implementers?: unknown } } | null)?.concurrency?.implementers;
    return computeGovernor({
      config: cfg.data,
      managerProvider: isProviderId(lead) ? lead : null,
      slots: Number.isInteger(slots) && (slots as number) >= 1 ? (slots as number) : null,
      calls,
      cooldowns,
      waits,
      now,
    });
  }

  /** state/budget/calls.jsonl: append-only, so its newest bytes hold every call of any window the governor uses. */
  private readLedger(diag: Diag): LedgerCall[] {
    const f = this.file("state", "budget", "calls.jsonl");
    if (!f) return [];
    try {
      const st = fs.statSync(f);
      const stamp = `${st.size}:${st.mtimeMs}`;
      if (stamp === this.ledger.stamp) return this.ledger.calls;
      const start = Math.max(0, st.size - LEDGER_TAIL_BYTES);
      const fd = fs.openSync(f, "r");
      const buf = Buffer.alloc(st.size - start);
      try {
        fs.readSync(fd, buf, 0, buf.length, start);
      } finally {
        fs.closeSync(fd);
      }
      const lines = buf.toString("utf8").split("\n");
      if (start > 0) lines.shift(); // a partial first line
      const calls = lines.map((l) => (l.trim() ? ledgerCall(parseLine(l)) : null)).filter((c): c is LedgerCall => c !== null);
      this.ledger = { stamp, calls };
      return calls;
    } catch (e) {
      diag.push(`state/budget/calls.jsonl is unreadable (${(e as NodeJS.ErrnoException).code ?? "error"})`);
      return this.ledger.calls;
    }
  }

  private readTasks(diag: Diag): RawTask[] {
    const dir = this.file("queue", "tasks");
    if (!dir) return [];
    const names = fs.readdirSync(dir).filter((n) => n.endsWith(".json") && SAFE_ID.test(n.slice(0, -5))).slice(0, MAX_TASK_FILES);
    const out: RawTask[] = [];
    let bad = 0;
    for (const n of names) {
      const local: Diag = [];
      const t = this.readJson(RawTaskSchema, local, "queue", "tasks", n);
      if (t) out.push(t);
      else bad++;
    }
    if (bad) diag.push(`${bad} task file(s) unreadable or malformed — ignored`);
    return out.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  }

  private roleLogsIn(segments: string[]): RoleLog[] {
    let dir: string | null = null;
    try {
      dir = resolveInside(this.opts.root, ...segments);
    } catch {
      return [];
    }
    if (!fs.existsSync(dir)) return [];
    const out: RoleLog[] = [];
    for (const name of fs.readdirSync(dir)) {
      const parsed = parseRoleLogName(name, 0);
      if (!parsed) continue;
      try {
        const st = fs.statSync(path.join(dir, name));
        // birthtime is 0 (or the epoch) where the filesystem does not record it; never later than the last write
        const birth = st.birthtimeMs > 0 && st.birthtimeMs <= st.mtimeMs + 1 ? st.birthtimeMs : null;
        out.push({ ...parsed, mtimeMs: st.mtimeMs, birthMs: birth });
      } catch {
        /* vanished between readdir and stat */
      }
    }
    return out;
  }

  /**
   * A role log that appears in the attempt directory is the orchestrator assigning a role to a provider
   * (dispatch.mjs › runRole → providers.mjs opens `<role>-<provider>-<transport>.log`). Announced once each; when the
   * previous role of the same attempt was held by another provider, the task moved between them (from → to).
   */
  private observeAssignments(t: RawTask, attempt: number, logs: RoleLog[]): OfficeEvent[] {
    const key = `${t.id}/attempt-${attempt}`;
    const seen = this.assigned.get(key) ?? new Set<string>();
    const ordered = [...logs].sort((a, b) => (a.birthMs ?? a.mtimeMs) - (b.birthMs ?? b.mtimeMs));
    const out: OfficeEvent[] = [];
    let prev: RoleLog | null = null;
    for (const l of ordered) {
      const name = l.name ?? `${l.roleKey}-${l.provider}`;
      if (!seen.has(name)) {
        seen.add(name);
        const from = prev && prev.provider !== l.provider ? prev.provider : null;
        out.push({
          id: `obs-${t.id}-${attempt}-assign-${name}`,
          timestamp: new Date(l.birthMs ?? l.mtimeMs).toISOString(),
          event: "AGENT_ASSIGNED",
          provider: l.provider,
          role: roleOfKey(l.roleKey),
          task: t.id,
          slice: t.slice ?? null,
          attempt,
          fromProvider: from,
          toProvider: from ? l.provider : null,
          message: `${l.roleKey} → ${l.provider}${from ? ` (after ${from})` : ""}`,
          metadata: { derivedFrom: `reports/${t.id}/attempt-${attempt}/${name}`, timeFrom: l.birthMs ? "log birth time" : "log write time" },
        });
      }
      prev = l;
    }
    this.assigned.set(key, seen);
    return out;
  }

  /** reports/<task>/attempt-<n>/routing.json › escalated: the router moved the task to another provider (router.mjs). */
  private observeRouting(t: RawTask, attempt: number, dir: string[], diag: Diag): OfficeEvent[] {
    const routing = this.readJson(AttemptRecordSchemas.routing, diag, ...dir, "routing.json");
    const esc = routing?.escalated;
    if (!esc || !isProviderId(esc.from) || !isProviderId(esc.to) || esc.from === esc.to) return [];
    const key = `${t.id}:${esc.from}:${esc.to}`;
    if (this.escalations.get(key)) return [];
    this.escalations.set(key, true);
    const at = routing.at && !Number.isNaN(Date.parse(routing.at)) ? new Date(routing.at).toISOString() : new Date(this.now()).toISOString();
    return [
      {
        id: `obs-${t.id}-${attempt}-escalation`,
        timestamp: at,
        event: "ESCALATION",
        provider: esc.to,
        task: t.id,
        slice: t.slice ?? null,
        attempt,
        fromProvider: esc.from,
        toProvider: esc.to,
        message: `${esc.from} failed ${esc.failures ?? "?"}× → ${esc.to} takes over`,
        metadata: { derivedFrom: `reports/${t.id}/attempt-${attempt}/routing.json › escalated` },
      },
    ];
  }

  /** The supervisor's lease appearing for the current session = its first heartbeat (STARTING → RUNNING). */
  private observeAlive(session: z.infer<typeof RawSessionSchema> | null, lease: z.infer<typeof RawLeaseSchema> | null, now: number): OfficeEvent[] {
    if (!session || session.status !== "RUNNING" || !lease?.acquiredAt || Date.parse(lease.expiresAt) <= now) return [];
    const acquired = Date.parse(lease.acquiredAt);
    if (Number.isNaN(acquired) || (session.startedAt && acquired < Date.parse(session.startedAt) - 1000)) return [];
    return [{ id: `obs-alive-${session.sessionId}-${acquired}`, timestamp: new Date(acquired).toISOString(), event: "SUPERVISOR_ALIVE", provider: "supervisor", message: "supervisor heartbeat (lease acquired)", metadata: { sessionId: session.sessionId, derivedFrom: "locks/supervisor.lock › acquiredAt" } }];
  }

  /**
   * Structured handoffs of the tasks that moved most recently (in flight first). Each is read from its attempt
   * directory only when that directory changed (atomic record writes rename into it, which bumps its mtime).
   */
  private async readHandoffs(runner: z.infer<typeof RawRunnerSchema> | null, diag: Diag): Promise<Handoff[]> {
    const flying = new Set(inFlight(runner?.active ?? [], this.tasks).map((a) => a.id));
    const recency = (t: RawTask) => Date.parse(t.completedAt ?? t.startedAt ?? "") || 0;
    const candidates = this.tasks
      .filter((t) => (t.attemptCount ?? 0) >= 1 && SAFE_ID.test(t.id))
      .sort((a, b) => Number(flying.has(b.id)) - Number(flying.has(a.id)) || recency(b) - recency(a))
      .slice(0, 8);
    const out: Handoff[] = [];
    for (const t of candidates) {
      const fromEvent = this.eventHandoffs.get(t.id);
      if (fromEvent) {
        out.push(fromEvent);
        continue;
      }
      const n = t.attemptCount ?? 0;
      const h = (await this.handoffOf(t, n, diag)) ?? (n > 1 ? await this.handoffOf(t, n - 1, diag) : null);
      if (h) out.push(h);
    }
    return out;
  }

  private async handoffOf(t: RawTask, attempt: number, diag: Diag): Promise<Handoff | null> {
    const dirSegs = ["reports", t.id, `attempt-${attempt}`];
    const dir = this.file(...dirSegs);
    if (!dir) return null;
    let mtimeMs = 0;
    try {
      mtimeMs = fs.statSync(dir).mtimeMs;
    } catch {
      return null;
    }
    const key = `${t.id}/${attempt}/${t.status}/${t.commitHash ?? ""}`;
    const cached = this.handoffCache.get(key);
    if (cached && cached.mtimeMs === mtimeMs) return cached.handoff;
    const records: AttemptRecords = { gates: [] };
    for (const name of ATTEMPT_RECORDS) {
      const r = this.readJson(AttemptRecordSchemas[name] as z.ZodType<unknown>, diag, ...dirSegs, `${name}.json`);
      if (r) (records as Record<string, unknown>)[name] = r;
    }
    for (const n of fs.readdirSync(dir).filter((x) => GATE_RECORD.test(x)).slice(0, 8)) {
      const g = this.readJson(GateRecordSchema, diag, ...dirSegs, n);
      if (g) records.gates.push(g);
    }
    let files: string[] | null = null;
    if (t.commitHash && t.status === "done") {
      if (!this.commitFileCache.has(t.commitHash)) this.commitFileCache.set(t.commitHash, await commitFiles(this.opts.git ?? execGit, path.dirname(this.opts.root), t.commitHash));
      files = this.commitFileCache.get(t.commitHash) ?? null;
    }
    const next = this.tasks.find((x) => x.status !== "done" && (x.dependencies ?? []).includes(t.id))?.id ?? null;
    const handoff = buildHandoff({ taskId: t.id, attempt, taskStatus: t.status, taskCommit: t.commitHash ?? null, commitFiles: files, nextDependency: next, records });
    this.handoffCache.set(key, { mtimeMs, handoff });
    return handoff;
  }

  /** Counts provider.call records inside the session: from its start to its stop (a later dry run is not this session's). */
  private countCall(rec: Record<string, unknown>, since: string | null, until: string | null = null): void {
    if (rec.type !== "provider.call" || typeof rec.provider !== "string" || typeof rec.at !== "string") return;
    if (since !== this.callsSince) {
      this.calls = {};
      this.callsSince = since;
    }
    if (since && rec.at < since) return;
    if (until && Date.parse(rec.at) > Date.parse(until) + 5_000) return;
    const p = rec.provider as ProviderId;
    if (!["claude", "gemini", "codex"].includes(p)) return;
    const c = (this.calls[p] ??= { calls: 0, lastOk: null });
    c.calls++;
    c.lastOk = rec.ok === true;
  }

  /** runner.json is rewritten on every step change; a new step of a task is a real, observed transition. */
  private observeSteps(runner: z.infer<typeof RawRunnerSchema> | null, now: number): OfficeEvent[] {
    const out: OfficeEvent[] = [];
    const seen = new Map<string, string>();
    for (const a of runner?.active ?? []) {
      const step = a.step ?? "";
      seen.set(a.id, step);
      if (this.lastSteps.get(a.id) === step) continue;
      const t = this.tasks.find((x) => x.id === a.id);
      const evType = step === "implement" ? "IMPLEMENTATION_STARTED" : step === "review" ? "REVIEW_STARTED" : step === "commit" ? "CHECKPOINT_CREATED" : step.startsWith("gates") ? "TEST_STARTED" : null;
      if (evType) {
        out.push({
          id: `obs-${a.id}-${t?.attemptCount ?? 0}-${step}`,
          timestamp: new Date(now).toISOString(),
          event: evType,
          provider: "system",
          task: a.id,
          attempt: t?.attemptCount ?? null,
          worktree: a.slot != null ? `slot-${a.slot}` : null,
          worker: typeof a.worker === "string" && WORKER_ID.test(a.worker) ? a.worker : null,
          message: `step: ${step}`,
          metadata: { derivedFrom: "runner.json › active[].step" },
        });
      }
      if (step === "prepare" && !this.lastSteps.has(a.id)) {
        out.push({ id: `obs-${a.id}-${t?.attemptCount ?? 0}-worktree`, timestamp: new Date(now).toISOString(), event: "WORKTREE_CREATED", provider: "system", task: a.id, worktree: a.slot != null ? `slot-${a.slot}` : null, metadata: { derivedFrom: "runner.json › active[].step" } });
      }
    }
    this.lastSteps = seen;
    return out;
  }

  private observeStop(stopMarker: boolean, now: number): OfficeEvent[] {
    const fresh = stopMarker && !this.stopSeen;
    this.stopSeen = stopMarker;
    return fresh ? [{ id: `obs-stop-${now}`, timestamp: new Date(now).toISOString(), event: "GRACEFUL_STOP_STARTED", provider: "supervisor", message: "state/STOP marker present", metadata: { derivedFrom: "state/STOP" } }] : [];
  }

  private async readGit(branch: string | null): Promise<LocalState["git"]> {
    const empty = { integrationHead: null, subject: null, at: null };
    if (!branch) return empty;
    const run = this.opts.git ?? execGit;
    const checkout = path.dirname(this.opts.root);
    const head = await revParse(run, checkout, `refs/heads/${branch}`);
    if (!head) return empty;
    const info = await commitInfo(run, checkout, head);
    return { integrationHead: head, subject: info?.subject ?? null, at: info?.at ?? null };
  }

  getSnapshot(): Snapshot {
    return this.snapshot;
  }

  getSession(): Snapshot["session"] {
    return this.snapshot.session;
  }

  getTasks(): TaskSummary[] {
    return this.tasks.map((t) => {
      const exec = (t.executions ?? []).find((e) => e.attempt === t.attemptCount);
      const provider = exec?.provider ?? t.assignedAgent ?? null;
      return {
        id: t.id,
        title: t.title ?? null,
        wave: t.wave ?? null,
        slice: t.slice ?? null,
        status: t.status,
        attempt: t.attemptCount ?? null,
        provider: provider === "claude" || provider === "gemini" || provider === "codex" ? provider : null,
        commit: t.commitHash ?? null,
      };
    });
  }

  getProviders(): Snapshot["providers"] {
    return this.snapshot.providers;
  }

  getEventsSince(cursor: string | null) {
    return { events: this.store.since(cursor), cursor: this.store.cursor() };
  }

  subscribe(listener: (u: AdapterUpdate) => void): () => void {
    return this.listeners.add(listener);
  }
}

const HEAD_BYTES = 256;
/** Newest ledger bytes read (~3000 calls: far more than any internal per-window limit). */
const LEDGER_TAIL_BYTES = 512 * 1024;

/** state/governor.json (governor.mjs › recordWait): the last wait per task. */
const RawGovernorWaitsSchema = z
  .object({ waits: z.record(z.string(), z.object({ kind: z.string().optional(), reason: z.string().optional(), at: z.string() }).passthrough()).optional() })
  .passthrough();

/** The first bytes of a file: the identity of an append-only log. */
function headOf(file: string): string {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
    return buf.subarray(0, n).toString("latin1");
  } finally {
    fs.closeSync(fd);
  }
}

const isProviderId = (p: unknown): p is ProviderId => typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);

/** A Map that forgets its oldest entries past `max` (bounded memory for long-running bridges). */
export class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly max: number) {
    super();
  }
  override set(k: K, v: V): this {
    if (this.has(k)) this.delete(k);
    super.set(k, v);
    while (this.size > this.max) this.delete(this.keys().next().value as K);
    return this;
  }
}

/**
 * Follows history.jsonl in order and answers: was a record written while its session was running? The orchestrator
 * stamps every history record with the CURRENT session file's id (continuous.mjs › recordHistory), so a dry run
 * (`agents:continue --dry-run`) that runs after a session ended carries that ended session's id, or null when no
 * session file exists. Discovery records (slice.proposed / slice.lead) are only written by discoverOnce, which runs
 * either inside a running session or as a dry run; outside every running session they are therefore dry-run records.
 */
export class SessionTracker {
  private readonly open = new BoundedMap<string, boolean>(100);

  /** Feeds one history record; returns true when it is a dry-run discovery record. */
  observe(rec: Record<string, unknown>, current: z.infer<typeof RawSessionSchema> | null, now: number): boolean {
    const sid = rec.sessionId;
    if (rec.type === "session.granted" && typeof sid === "string") {
      for (const k of this.open.keys()) this.open.set(k, false); // a new grant supersedes every earlier session
      this.open.set(sid, true);
      return false;
    }
    if ((rec.type === "session.paused" || rec.type === "session.blocked") && typeof sid === "string") {
      this.open.set(sid, false);
      return false;
    }
    if (rec.type !== "slice.proposed" && rec.type !== "slice.lead") return false;
    if (sid === null) return true; // no session file at all: only a dry run discovers without a session
    if (typeof sid !== "string") return false; // no evidence either way
    const known = this.open.get(sid);
    if (known !== undefined) return !known;
    // the grant is older than the part of the log we read: fall back to the current session's own window
    if (current && current.sessionId === sid && typeof rec.at === "string" && current.startedAt) {
      const t = Date.parse(rec.at);
      const end = current.status === "RUNNING" ? now : current.stoppedAt ? Date.parse(current.stoppedAt) + 5_000 : null;
      if (end !== null) return !(t >= Date.parse(current.startedAt) && t <= end);
    }
    return false;
  }

  isOpen(sid: string): boolean | undefined {
    return this.open.get(sid);
  }
}

function parseLine(line: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(line) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
