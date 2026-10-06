// Builds a throw-away `.agent-orchestration` directory whose files have the exact shapes the real orchestrator
// writes (see docs/SOURCE_MAP.md for the source line of every field).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const NOW = Date.parse("2026-10-05T19:50:00.000Z");
export const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

export interface FixtureOptions {
  session?: Record<string, unknown> | null;
  runner?: Record<string, unknown> | null;
  tasks?: Record<string, unknown>[];
  health?: Record<string, unknown>;
  events?: Record<string, unknown>[];
  history?: Record<string, unknown>[];
  roleLogs?: { dir: string[]; name: string; mtime: number }[];
  supervisorLeaseExpires?: number | null;
}

export function task(id: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    wave: 4,
    slice: "W4-H",
    title: `Task ${id}`,
    description: "fixture",
    status: "pending",
    dependencies: [],
    assignedAgent: null,
    complexity: "standard",
    allowedFiles: ["src/x.ts"],
    acceptanceCriteria: ["works"],
    executions: [],
    takeover: null,
    attemptCount: 0,
    createdAt: iso(-3_600_000),
    startedAt: null,
    completedAt: null,
    commitHash: null,
    blocker: null,
    notBefore: null,
    lastFeedback: null,
    branch: null,
    history: [],
    ...patch,
  };
}

export function defaultFixture(): FixtureOptions {
  return {
    session: {
      sessionId: "cs-20261005194000-abc123",
      grantedBy: "project-owner",
      status: "RUNNING",
      enabled: true,
      startedAt: iso(-600_000),
      stoppedAt: null,
      stopRequested: false,
      phase: "RUNNING_QUEUE",
      currentWave: 4,
      activeSlice: "W4-H",
      completedSlices: ["W4-G"],
      lastHeartbeat: iso(-10_000),
      iterations: 7,
      blocker: null,
    },
    runner: {
      pid: 4242,
      owner: "runner-host-4242",
      startedAt: iso(-500_000),
      heartbeatAt: iso(-5_000),
      stopping: false,
      activeWave: 4,
      base: "1".repeat(40),
      active: [{ id: "W4-H-T02", step: "implement", slot: 1, since: iso(-60_000) }],
      summary: {},
    },
    tasks: [
      task("W4-H-T01", { status: "done", attemptCount: 1, commitHash: "a".repeat(40), executions: [{ attempt: 1, provider: "gemini", class: "standard", outcome: "done", at: iso(-400_000) }] }),
      task("W4-H-T02", { status: "running", attemptCount: 2, assignedAgent: "gemini", executions: [{ attempt: 1, provider: "gemini", class: "standard", outcome: "failed", at: iso(-200_000) }, { attempt: 2, provider: "gemini", class: "standard", outcome: "running", at: iso(-60_000) }] }),
      task("W4-H-T03", { status: "ready" }),
      task("W4-H-T04", { status: "pending", dependencies: ["W4-H-T03"] }),
    ],
    health: { claude: { kind: "rate_limit", detail: "limit reached", strikes: 1, until: iso(300_000), at: iso(-30_000) } },
    events: [
      { at: iso(-400_000), type: "task.created", id: "W4-H-T02", wave: 4 },
      { at: iso(-300_000), type: "task.transition", id: "W4-H-T02", from: "ready", to: "running", note: "attempt 1/3" },
      { at: iso(-250_000), type: "provider.call", provider: "gemini", role: "implementer", ok: true, errorKind: null, ms: 1200, patchMode: true, task: "W4-H-T02" },
      { at: iso(-200_000), type: "task.failure", id: "W4-H-T02", kind: "retry", attempt: 1, message: "typecheck failed" },
      { at: iso(-199_000), type: "task.transition", id: "W4-H-T02", from: "running", to: "failed", note: "attempt 1 failed" },
      { at: iso(-198_000), type: "task.transition", id: "W4-H-T02", from: "failed", to: "ready", note: "retry" },
      { at: iso(-60_000), type: "task.transition", id: "W4-H-T02", from: "ready", to: "running", note: "attempt 2/3" },
      { at: iso(-30_000), type: "provider.outage", provider: "claude", kind: "rate_limit", waitMinutes: 5 },
      { at: iso(-20_000), type: "task.done", id: "W4-H-T01", commit: "a".repeat(40), provider: "gemini" },
    ],
    history: [
      { at: iso(-600_000), sessionId: "cs-20261005194000-abc123", type: "session.granted", previousSessionId: null },
      { at: iso(-550_000), sessionId: "cs-20261005194000-abc123", type: "slice.proposed", round: 1, provider: "gemini", verdict: "PROPOSE", slice: "W4-H", problems: [], hardBlock: null },
      { at: iso(-540_000), sessionId: "cs-20261005194000-abc123", type: "slice.lead", round: 1, provider: "claude", verdict: "ACCEPT", slice: "W4-H", issues: [], blocker: null },
    ],
    roleLogs: [{ dir: ["reports", "W4-H-T02", "attempt-2"], name: "implementer-gemini-agy.log", mtime: NOW - 5_000 }],
    supervisorLeaseExpires: NOW + 120_000,
  };
}

/** Writes the fixture and returns the `.agent-orchestration` root. */
export function makeRoot(opts: FixtureOptions = defaultFixture()): string {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "agent-office-"));
  const root = path.join(base, ".agent-orchestration");
  const w = (rel: string, content: string) => {
    const f = path.join(root, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
  };
  w("config/orchestration.json", JSON.stringify({ target: { integrationBranch: "agents/integration" }, retry: { maxAttempts: 3 }, providers: { claude: { enabled: true }, gemini: { enabled: true }, codex: { enabled: true } } }));
  w("scripts/ao.mjs", "// fixture\n");
  w(".env", "ANTHROPIC_API_KEY=sk-ant-should-never-be-read-0000000000\n");
  fs.mkdirSync(path.join(root, "queue", "tasks"), { recursive: true });
  if (opts.session) w("state/continuous/session.json", JSON.stringify(opts.session));
  if (opts.runner) w("state/runner.json", JSON.stringify(opts.runner));
  for (const t of opts.tasks ?? []) w(`queue/tasks/${t.id}.json`, JSON.stringify(t));
  if (opts.health) w("state/provider-health.json", JSON.stringify(opts.health));
  if (opts.events) w("state/events.jsonl", opts.events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  if (opts.history) w("state/continuous/history.jsonl", opts.history.map((e) => JSON.stringify(e)).join("\n") + "\n");
  for (const l of opts.roleLogs ?? []) {
    const f = path.join(root, ...l.dir, l.name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, "log\n");
    fs.utimesSync(f, new Date(l.mtime), new Date(l.mtime));
  }
  if (opts.supervisorLeaseExpires != null) w("locks/supervisor.lock", JSON.stringify({ owner: "supervisor-host-1", pid: 1, acquiredAt: iso(-600_000), expiresAt: new Date(opts.supervisorLeaseExpires).toISOString() }));
  return root;
}

/** Recursive listing with sizes and mtimes — used to prove the adapter wrote nothing. */
export function fingerprint(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const st = fs.statSync(p);
      out.push(`${path.relative(dir, p)}|${e.isDirectory() ? "d" : st.size}|${st.mtimeMs}`);
      if (e.isDirectory()) walk(p);
    }
  };
  walk(dir);
  return out.sort();
}
