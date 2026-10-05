// LOCAL adapter: reads the real orchestrator's runtime files under KPSS_ORCHESTRATION_ROOT (the
// `.agent-orchestration` directory of the control worktree). It only ever calls fs read functions and the two
// fixed git queries in ../git.ts. It never imports the orchestrator's own modules: several of those create
// directories as a side effect of reading (e.g. tasks.mjs › tasksDir → ensureDir), which would break read-only.
import fs from "node:fs";
import path from "node:path";
import type { OfficeEvent, ProviderId } from "../../shared/events";
import type { Snapshot } from "../../shared/snapshot";
import { redactDeep } from "../../shared/redact";
import { EventStore } from "../event-store";
import { Listeners, type AdapterUpdate, type OrchestratorAdapter, type TaskSummary } from "../adapter";
import { PathRejected, SAFE_ID, realInside, resolveInside } from "../safe-path";
import { commitInfo, execGit, revParse, type GitRunner } from "../git";
import {
  RawConfigSchema,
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
  type LocalState,
  type RawTask,
  type RoleLog,
} from "./local-normalize";
import type { z } from "zod";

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
  private snapshot: Snapshot;
  private tasks: RawTask[] = [];
  private timer: NodeJS.Timeout | null = null;
  private refreshing = false;
  private lastSteps = new Map<string, string>();
  private stopSeen = false;
  private calls: LocalState["calls"] = {};
  private callsSince: string | null = null;
  readonly malformed = { events: 0, history: 0 };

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
      raw.push(...mapOrchestratorEvent(rec, eventId("ev", line), maxAttempts));
      this.countCall(rec, session?.startedAt ?? null);
    }
    for (const line of this.historyTail.read(diag)) {
      const rec = parseLine(line);
      if (!rec) {
        this.malformed.history++;
        continue;
      }
      raw.push(...mapHistoryEvent(rec, eventId("hi", line)));
    }
    if (this.malformed.events + this.malformed.history) diag.push(`${this.malformed.events + this.malformed.history} malformed log line(s) ignored`);

    // derived events from observed state changes (runner.json steps, STOP marker)
    raw.push(...this.observeSteps(runner, now), ...this.observeStop(stopMarker, now));

    // role logs of the active attempts and of supervisor-level discovery/planning
    const roleLogs: Record<string, RoleLog[]> = {};
    for (const a of inFlight(runner?.active ?? [], this.tasks)) {
      const t = this.tasks.find((x) => x.id === a.id);
      if (t && SAFE_ID.test(a.id)) roleLogs[a.id] = this.roleLogsIn(["reports", a.id, `attempt-${t.attemptCount ?? 0}`]);
    }
    if (session && (session.phase === "DISCOVERING" || session.phase === "PLANNING")) {
      const wave = String(session.currentWave ?? "");
      const dir = session.phase === "DISCOVERING" ? ["reports", "continuous", `discovery-w${wave}`] : ["reports", `plan-w${wave}${session.activeSlice ? `-${session.activeSlice}` : ""}`];
      if (/^\d{1,3}$/.test(wave)) roleLogs["@supervisor"] = this.roleLogsIn(dir);
    }

    const git = await this.readGit(config?.target?.integrationBranch ?? null);
    const res = this.store.add(redactDeep(raw));
    if (res.rejected.length) diag.push(`${res.rejected.length} event(s) failed validation and were dropped`);

    this.snapshot = redactDeep(
      buildSnapshot({ now, label: this.label, diagnostics: diag, offline: false, config, session, supervisorLease, runner, tasks: this.tasks, health, stopMarker, roleLogs, calls: this.calls, git }),
    );
    return { snapshot: this.snapshot, events: res.added };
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
        out.push({ ...parsed, mtimeMs: fs.statSync(path.join(dir, name)).mtimeMs });
      } catch {
        /* vanished between readdir and stat */
      }
    }
    return out;
  }

  private countCall(rec: Record<string, unknown>, since: string | null): void {
    if (rec.type !== "provider.call" || typeof rec.provider !== "string" || typeof rec.at !== "string") return;
    if (since !== this.callsSince) {
      this.calls = {};
      this.callsSince = since;
    }
    if (since && rec.at < since) return;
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

function parseLine(line: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(line) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
