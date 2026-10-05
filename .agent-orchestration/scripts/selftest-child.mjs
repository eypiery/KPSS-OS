// Runs INSIDE the isolated child process of `agents:selftest` (AO_RUNTIME_DIR, AO_WORKTREE_ROOT and
// AO_SELFTEST_ROOT point at a temp directory). Every scenario builds its own toy repository, so the
// real queue, slots and KPSS checkout are unreachable from here by construction.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import require_crypto from "node:crypto";
import { loadConfig } from "./lib/config.mjs";
import { dirs } from "./lib/paths.mjs";
import { git } from "./lib/proc.mjs";
import { LeaseLock } from "./lib/store.mjs";
import { addTask, listTasks, loadTask, claimNext, recoverOrphans, transition, saveTask, taskLock } from "./lib/tasks.mjs";
import { startRunner, requestStop } from "./lib/runner.mjs";
import { planWave, approvePlan, renderPlan } from "./lib/plan.mjs";
import { analyze } from "./lib/waves.mjs";
import { resolveBase } from "./lib/worktrees.mjs";
import { disposeConversations } from "./lib/providers.mjs";
import { makeToy, TOY_GATES } from "./selftest.mjs";

const ROOT = process.env.AO_SELFTEST_ROOT;
const REAL = process.argv.includes("--real");
const emit = (name, pass, detail = "") => console.log(`@@RESULT ${JSON.stringify({ name, pass: !!pass, detail })}`);
const say = (m) => console.log(m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = () => {};

const AUTH = {
  version: 1,
  mode: "explicit",
  authorized: [{ wave: 0, slice: "W0-A", scope: "Add multiply(a,b) to the toy math module with tests; nothing else.", approvedBy: "selftest", approvedAt: "2026-10-04T00:00:00Z", maxTasks: 5 }],
};

function wipeRuntime() {
  for (const d of [dirs.state, dirs.queue, dirs.reports, dirs.logs, dirs.locks]) {
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
  }
}

/* ------------------------------------------------------------------ mock providers ------- */

const FILES = {
  multiply: { src: "src/multiply.js", test: "test/multiply.test.js", code: "export function multiply(a, b) {\n  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new TypeError('numbers required');\n  return a * b;\n}\n", body: "assert.equal(multiply(3, 4), 12); assert.throws(() => multiply('a', 1), TypeError);" },
  divide: { src: "src/divide.js", test: "test/divide.test.js", code: "export function divide(a, b) {\n  if (b === 0) throw new RangeError('division by zero');\n  return a / b;\n}\n", body: "assert.equal(divide(8, 2), 4); assert.throws(() => divide(1, 0), RangeError);" },
  power: { src: "src/power.js", test: "test/power.test.js", code: "export function power(a, b) {\n  return a ** b;\n}\n", body: "assert.equal(power(2, 3), 8);" },
};

function writeFeature(cwd, fn, { failingTest = false } = {}) {
  const f = FILES[fn];
  fs.mkdirSync(path.join(cwd, "src"), { recursive: true });
  fs.mkdirSync(path.join(cwd, "test"), { recursive: true });
  fs.writeFileSync(path.join(cwd, f.src), f.code);
  const body = failingTest ? "assert.equal(1, 2);" : f.body;
  fs.writeFileSync(path.join(cwd, f.test), `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { ${fn} } from "../${f.src}";\ntest("${fn}", () => { ${body} });\n`);
}

const block = (o) => `done.\nAO_RESULT_BEGIN\n${JSON.stringify(o)}\nAO_RESULT_END`;

function makeMock(ctl) {
  let active = 0;
  return async ({ prompt, cwd, signal, provider }) => {
    const role = (prompt.match(/^# Role: (.+)$/m) ?? [])[1] ?? "?";
    const id = (prompt.match(/[Tt]ask `([^`]+)`/) ?? [])[1];
    ctl.calls.push({ role, id, cwd, prompt, provider });
    if (role === "Implementer") {
      const attempt = Number((prompt.match(/attempt (\d+) of/) ?? [])[1] ?? 1);
      ctl.maxActive = Math.max(ctl.maxActive ?? 0, ++active);
      try {
        const spec = ctl.behavior[id] ?? ctl.behavior.default ?? "good";
        const b = typeof spec === "function" ? spec(attempt) : spec;
        const fn = ctl.fn[id] ?? "multiply";
        const delay = ctl.implDelayMs ?? 0;
        for (let waited = 0; waited < delay; waited += 200) {
          if (signal?.aborted) throw Object.assign(new Error("aborted"), { kind: "aborted" });
          await sleep(200);
        }
        if (b === "noop") return block({ status: "done", summary: "nothing" });
        writeFeature(cwd, fn, { failingTest: b === "bad-test" });
        if (b === "out-of-scope") fs.appendFileSync(path.join(cwd, "README.md"), "\nsneaky\n");
        if (b === "package-json") fs.writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ name: "toy", scripts: { test: "node --test" }, dependencies: { leftpad: "1.0.0" } }));
        if (b === "secret") fs.appendFileSync(path.join(cwd, FILES[fn].src), `\nconst k = "sk-${"A1b2".repeat(12)}";\n`);
        if (b === "skip-test") fs.appendFileSync(path.join(cwd, FILES[fn].test), `\ntest.skip("later", () => {});\n`);
        if (b === "blocked") return block({ status: "blocked", blocker: "needs a product decision" });
        return block({ status: "done", summary: `implemented ${fn}`, filesChanged: [FILES[fn].src, FILES[fn].test] });
      } finally {
        active--;
      }
    }
    if (role === "Tester") {
      if (ctl.tester === "evil") fs.writeFileSync(path.join(cwd, "src", "evil.js"), "export const evil = 1;\n");
      return block({ status: "pass", summary: "criteria covered", testsAdded: [], commandsRun: ["node --test"], failures: [] });
    }
    const criteria = [...(prompt.match(/### Acceptance criteria[^\n]*\n((?:- .*\n?)+)/) ?? [, ""])[1].matchAll(/^- (.+)$/gm)].map((m) => m[1]);
    if (role === "Reviewer") {
      const v = typeof ctl.reviewer === "function" ? ctl.reviewer(id, ctl.calls.filter((c) => c.role === "Reviewer" && c.id === id).length) : "APPROVE";
      if (ctl.reviewerWrites) fs.writeFileSync(path.join(cwd, "src", "reviewer-wrote-this.js"), "x");
      return block({ verdict: v, summary: "ok", findings: v === "BLOCK" ? [{ severity: "blocker", category: "security", message: "unsafe" }] : [] });
    }
    if (role === "Spec Guardian") {
      const n = ctl.calls.filter((c) => c.role === "Spec Guardian" && c.id === id).length;
      const mode = typeof ctl.guardian === "function" ? ctl.guardian(id, n) : "ACCEPT";
      const out = { verdict: mode === "ACCEPT" || mode === "partial" ? "ACCEPT" : mode, summary: "x", criteria: criteria.map((c, i) => ({ criterion: c, met: !(mode === "partial" && i === 0), evidence: "src" })), outOfScope: mode === "REJECT" ? ["extra feature"] : [], mdDeviations: [] };
      return block(out);
    }
    if (role === "Planner") throw new Error("mock planner not used");
    throw new Error(`mock: unknown role ${role}`);
  };
}

/* ------------------------------------------------------------------ scenario harness ----- */

let seq = 0;
function setup(name, { ctl = {}, orch = {}, providers } = {}) {
  seq++;
  const repo = makeToy(ROOT, `toy-${seq}-${name}`);
  process.env.AO_REPO = repo;
  process.env.AO_WORKTREE_ROOT = path.join(ROOT, `wt-${seq}-${name}`);
  wipeRuntime();
  const full = { calls: [], behavior: {}, fn: {}, ...ctl };
  const base = loadConfig();
  const provs = providers ?? { mock: { enabled: true, transport: "mock" } };
  const roleList = Object.keys(provs);
  const roles = Object.fromEntries(["planner", "implementer", "tester", "reviewer", "specGuardian"].map((r) => [r, { providers: roleList, mode: r === "planner" || r === "reviewer" || r === "specGuardian" ? "read" : r === "tester" ? "write-tests" : "write" }]));
  const cfg = loadConfig({
    gates: TOY_GATES,
    auth: AUTH,
    orch: {
      providers: provs,
      roles,
      // Core queue/gate scenarios use synthetic provider names (mock, flaky, mockA/B).
      // Do not inherit production class allowlists; selftest-routing exercises those unchanged.
      routing: null,
      concurrency: { implementers: 2, verifiers: 1 },
      night: { ...base.orch.night, pollSeconds: 1, maxWallClockHours: 1, stopOnConsecutiveBlocked: 99, stopOnConsecutiveProviderOutages: 1 },
      timeouts: { ...base.orch.timeouts, gracefulStopMinutes: 0 },
      sandbox: { mode: "none", requireSandbox: false },
      ...orch,
    },
  });
  cfg.mockHandlers = Object.fromEntries(roleList.map((p) => [p, p === "flaky" ? full.flaky : makeMock(full)]));
  return { cfg, ctl: full, repo };
}

const mk = (id, over = {}) =>
  addTask({
    id,
    wave: 0,
    slice: "W0-A",
    title: over.title ?? `Add ${over.fn ?? "multiply"} helper`,
    description: "Add the helper function with unit tests as described in the roadmap slice.",
    dependencies: [],
    allowedFiles: over.allowedFiles ?? ["src/multiply.js", "test/multiply.test.js"],
    acceptanceCriteria: over.acceptanceCriteria ?? ["multiply returns the product of two numbers", "multiply throws a TypeError for non-numbers"],
    ...over,
    fn: undefined,
  });

const runAll = (cfg) => startRunner(cfg, { log: quiet });
const task = (id) => loadTask(id);
const integrationLog = (repo) => git(repo, ["log", "--format=%h %s", "agents/integration", "--not", "toybase"], { allowFail: true }).stdout.split("\n").filter(Boolean);

async function scenario(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    emit(name, false, `exception: ${e.message}`.slice(0, 300));
    say(e.stack?.split("\n").slice(0, 4).join(" | "));
  }
  say(`(${name}: ${Math.round((Date.now() - t0) / 1000)}s)`);
}

/* ------------------------------------------------------------------ scenarios ------------ */

await scenario("happy path: parallel tasks, dependency order, atomic commits, isolation, report", async () => {
  const { cfg, ctl, repo } = setup("happy", { ctl: { implDelayMs: 1500, fn: { T1: "multiply", T2: "divide", T3: "power" } } });
  fs.writeFileSync(path.join(repo, "dirty.txt"), "developer wip\n"); // untracked file in the developer checkout
  const devBefore = git(repo, ["status", "--porcelain"]).stdout + fs.readFileSync(path.join(repo, "dirty.txt"), "utf8");
  mk("T1", { allowedFiles: ["src/multiply.js", "test/multiply.test.js"] });
  mk("T2", { fn: "divide", title: "Add divide helper", allowedFiles: ["src/divide.js", "test/divide.test.js"] });
  mk("T3", { fn: "power", title: "Add power helper", dependencies: ["T1", "T2"], allowedFiles: ["src/power.js", "test/power.test.js"] });
  const r = await runAll(cfg);
  const ts = listTasks();
  emit("task queue runs a plan to completion", r.started && ts.every((t) => t.status === "done"), `${ts.filter((t) => t.status === "done").length}/3 done, exit=${r.exitReason}`);
  const log = integrationLog(repo);
  emit("one atomic local commit per task on agents/integration", log.length === 3 && ts.every((t) => t.commitHash), `${log.length} commits: ${log.map((l) => l.split(" ")[0]).join(",")}`);
  const t3 = task("T3");
  emit("dependency order respected (T3 after T1+T2)", Date.parse(t3.startedAt) >= Math.max(Date.parse(task("T1").completedAt), Date.parse(task("T2").completedAt)) - 1, "T3 started after both prerequisites completed");
  emit("two implementers ran in parallel (separate worktrees)", ctl.maxActive === 2, `max concurrent implementers = ${ctl.maxActive}`);
  const cwds = new Set(ctl.calls.filter((c) => c.role === "Implementer").map((c) => c.cwd));
  emit("agent isolation: every task ran in an orchestrator slot, never in the developer checkout", [...cwds].every((c) => c.startsWith(process.env.AO_WORKTREE_ROOT)), `${cwds.size} slot dir(s)`);
  const devAfter = git(repo, ["status", "--porcelain"]).stdout + fs.readFileSync(path.join(repo, "dirty.txt"), "utf8");
  const toyLog = git(repo, ["log", "--oneline", "toybase"]).stdout.split("\n").length;
  emit("developer checkout + branch untouched", devBefore === devAfter && toyLog === 2 && git(repo, ["branch", "--show-current"]).stdout === "toybase", "uncommitted file intact, toybase history unchanged");
  emit("no remote / nothing pushed", git(repo, ["remote"]).stdout === "" , "toy repo has no remote; orchestrator has no push code path");
  const roles = ["Implementer", "Tester", "Reviewer", "Spec Guardian"].map((x) => ctl.calls.filter((c) => c.role === x).length);
  emit("tester, reviewer and spec guardian ran for every task", roles.every((n) => n >= 3), `impl/tester/reviewer/guardian calls = ${roles.join("/")}`);
  const gate = JSON.parse(fs.readFileSync(path.join(dirs.state, "wave-0-gate.json"), "utf8"));
  emit("quality gates ran (task level + wave level)", gate.ok && fs.existsSync(path.join(dirs.reports, "T1", "attempt-1", "gates", "gate-toy-test.log")), "task gate log + wave gate pass");
  emit("report is written", fs.existsSync(path.join(dirs.reports, "latest.md")) && fs.readFileSync(path.join(dirs.reports, "latest.md"), "utf8").includes("T3"), "reports/latest.md");
  emit("state persisted as files", fs.existsSync(path.join(dirs.queue, "tasks", "T1.json")) && fs.existsSync(path.join(dirs.state, "events.jsonl")), "queue/tasks/*.json + state/events.jsonl");
});

await scenario("retry limit: 3 attempts then BLOCKED with blocker report", async () => {
  const { cfg, ctl } = setup("retry", { ctl: { behavior: { default: "bad-test" } } });
  mk("R1");
  await runAll(cfg);
  const t = task("R1");
  const second = ctl.calls.filter((c) => c.role === "Implementer")[1]?.prompt ?? "";
  emit("retry limit enforced (3 attempts → blocked, no endless loop)", t.status === "blocked" && t.attemptCount === 3, `status=${t.status} attempts=${t.attemptCount}`);
  emit("blocker report written with attempts + recommended decision", fs.existsSync(path.join(dirs.reports, "R1", "BLOCKER.md")) && t.blocker?.attemptsTried?.length === 3 && !!t.blocker.recommendedHumanDecision, "reports/R1/BLOCKER.md");
  emit("failure feedback + 'different approach' reach the next attempt", /Feedback from the previous attempt/.test(second) && /DIFFERENT approach/.test(second) && /Quality gate "toy-test" FAILED/.test(second), "attempt 2 prompt carries the gate failure");
});

await scenario("scope guard: out-of-scope edit, forbidden path, skipped test → rejected, then recovered", async () => {
  for (const [label, bad, needle] of [["out-of-scope file", "out-of-scope", /\[out-of-scope\]/], ["forbidden dependency edit", "package-json", /\[forbidden-path\]/], ["test weakened (.skip)", "skip-test", /\[test-weakened\]/]]) {
    const { cfg, ctl } = setup("scope", { ctl: { behavior: { S1: (a) => (a === 1 ? bad : "good") } } });
    mk("S1");
    await runAll(cfg);
    const t = task("S1");
    const second = ctl.calls.filter((c) => c.role === "Implementer")[1]?.prompt ?? "";
    emit(`guard rejects ${label}; attempt 2 succeeds`, t.status === "done" && t.attemptCount === 2 && needle.test(second), `status=${t.status} attempts=${t.attemptCount}`);
  }
});

await scenario("secret-like content → BLOCKED immediately (no retry)", async () => {
  const { cfg } = setup("secret", { ctl: { behavior: { default: "secret" } } });
  mk("K1");
  await runAll(cfg);
  const t = task("K1");
  emit("credential-looking content blocks the task at once", t.status === "blocked" && t.attemptCount === 1 && t.blocker?.category === "secret-like-content", `category=${t.blocker?.category} attempts=${t.attemptCount}`);
});

await scenario("reviewer + spec guardian verdicts are enforced", async () => {
  let s = setup("review-block", { ctl: { reviewer: () => "BLOCK" } });
  mk("V1");
  await runAll(s.cfg);
  emit("reviewer BLOCK → task BLOCKED", task("V1").status === "blocked" && task("V1").blocker?.category === "reviewer-block", task("V1").blocker?.category);

  s = setup("guardian-reject", { ctl: { guardian: (id, n) => (n === 1 ? "REJECT" : "ACCEPT") } });
  mk("V2");
  await runAll(s.cfg);
  const second = s.ctl.calls.filter((c) => c.role === "Implementer")[1]?.prompt ?? "";
  emit("spec guardian REJECT → retry with its findings → ACCEPT → done", task("V2").status === "done" && task("V2").attemptCount === 2 && /out of scope \(remove\)/.test(second), `attempts=${task("V2").attemptCount}`);

  s = setup("guardian-partial", { ctl: { guardian: (id, n) => (n === 1 ? "partial" : "ACCEPT") } });
  mk("V3");
  await runAll(s.cfg);
  emit("ACCEPT with an unmet criterion is treated as REJECT (mechanical safety net)", task("V3").status === "done" && task("V3").attemptCount === 2, `attempts=${task("V3").attemptCount}`);

  s = setup("guardian-block", { ctl: { guardian: () => "BLOCK" } });
  mk("V4");
  await runAll(s.cfg);
  emit("spec guardian BLOCK (ambiguous spec / external gate) → BLOCKED", task("V4").status === "blocked" && task("V4").blocker?.category === "spec-ambiguity-or-external-gate", task("V4").blocker?.category);
});

await scenario("tester + read-only roles cannot smuggle changes in", async () => {
  let s = setup("tester-evil", { ctl: { tester: "evil" } });
  mk("E1");
  await runAll(s.cfg);
  const files = git(s.repo, ["show", "--name-only", "--format=", "agents/integration"]).stdout.split("\n");
  emit("tester's non-test edit is reverted and never committed", task("E1").status === "done" && !files.includes("src/evil.js"), `committed files: ${files.filter(Boolean).join(", ")}`);

  s = setup("reviewer-writes", { ctl: { reviewerWrites: true } });
  mk("E2");
  await runAll(s.cfg);
  const files2 = git(s.repo, ["show", "--name-only", "--format=", "agents/integration"]).stdout.split("\n");
  emit("a read-only role that writes a file is caught and reverted", task("E2").status === "done" && !files2.includes("src/reviewer-wrote-this.js"), "reviewer-wrote-this.js not in commit");
});

await scenario("provider fallback keeps scope; outage burns no attempt", async () => {
  let n = 0;
  const flakyPrompts = [];
  const flaky = async ({ prompt }) => {
    n++;
    flakyPrompts.push(prompt);
    throw Object.assign(new Error("429 rate limit exceeded"), { kind: "rate_limit" });
  };
  let s = setup("fallback", { ctl: { flaky }, providers: { flaky: { enabled: true, transport: "mock" }, mock: { enabled: true, transport: "mock" } } });
  s.cfg.orch.roles.implementer.providers = ["flaky", "mock"];
  mk("F1");
  await runAll(s.cfg);
  const health = JSON.parse(fs.readFileSync(path.join(dirs.state, "provider-health.json"), "utf8"));
  emit("rate-limited provider falls back to the next one; task still completes", task("F1").status === "done" && task("F1").assignedAgent === "mock" && n >= 1, `flaky tried ${n}×, done by ${task("F1").assignedAgent}`);
  emit("rate limit → cooldown recorded, no attempt burned", !!health.flaky && task("F1").attemptCount === 1, `cooldown until ${health.flaky?.until}`);
  const prompts = s.ctl.calls.filter((c) => c.role === "Implementer");
  const sha = (t) => require_crypto.createHash("sha256").update(t).digest("hex").slice(0, 12);
  emit("fallback does not change scope/prompt content (byte-identical prompt to the next provider)", prompts.length >= 1 && flakyPrompts.length >= 1 && sha(flakyPrompts[0]) === sha(prompts[0].prompt) && /Files you may create or modify/.test(prompts[0].prompt), `sha256 ${sha(flakyPrompts[0] ?? "")} == ${sha(prompts[0]?.prompt ?? "")}`);
  emit("task criteria/scope unchanged by the fallback", JSON.stringify(task("F1").acceptanceCriteria) === JSON.stringify(["multiply returns the product of two numbers", "multiply throws a TypeError for non-numbers"]) && JSON.stringify(task("F1").allowedFiles) === JSON.stringify(["src/multiply.js", "test/multiply.test.js"]), "acceptanceCriteria + allowedFiles identical");

  s = setup("all-out", { ctl: { flaky }, providers: { flaky: { enabled: true, transport: "mock" } } });
  mk("F2");
  const r = await runAll(s.cfg);
  emit("every provider down → task re-queued with back-off, attempt refunded, run stops safely", task("F2").status === "ready" && task("F2").attemptCount === 0 && !!task("F2").notBefore && r.exitReason === "provider-outage", `exit=${r.exitReason} notBefore=${task("F2").notBefore?.slice(11, 19)}`);
});

await scenario("graceful stop re-queues in-flight work without losing history", async () => {
  const { cfg } = setup("stop", { ctl: { implDelayMs: 15_000 } });
  mk("G1");
  const run = runAll(cfg);
  await sleep(3500);
  requestStop({ now: false });
  const r = await run;
  const t = task("G1");
  const rn = JSON.parse(fs.readFileSync(path.join(dirs.state, "runner.json"), "utf8"));
  emit("graceful stop: runner exits, task back in queue with attempt refunded", r.exitReason === "stopped" && t.status === "ready" && t.attemptCount === 0 && !t.commitHash, `exit=${r.exitReason} task=${t.status} attempts=${t.attemptCount}`);
  emit("runner heartbeat cleared after stop", rn.pid === null, "state/runner.json pid=null");
  const events = fs.readFileSync(path.join(dirs.state, "events.jsonl"), "utf8");
  emit("history survives the stop (events.jsonl + task history)", /task.transition/.test(events) && t.history.length >= 3, `${t.history.length} history entries`);
});

await scenario("locks, leases and crash recovery", async () => {
  const { cfg } = setup("locks");
  mk("L1");
  mk("L2", { allowedFiles: ["src/divide.js", "test/divide.test.js"] });
  for (const t of listTasks()) transition(t, "ready", {}, "test");
  const a = claimNext("worker-A", 60_000);
  const b = claimNext("worker-B", 60_000);
  const c = claimNext("worker-C", 60_000);
  emit("two workers never claim the same task", !!a && !!b && a.task.id !== b.task.id && c === null, `A=${a?.task.id} B=${b?.task.id} third=${c?.task.id ?? "none"}`);
  const lock = new LeaseLock(path.join(dirs.locks, "x.lock"), "X");
  lock.acquire(60);
  const other = new LeaseLock(path.join(dirs.locks, "x.lock"), "Y");
  const blocked = !other.acquire(60_000);
  await sleep(150);
  const stolen = other.acquire(60_000);
  emit("lease: contended lock refused, expired lease can be taken over", blocked && stolen && !lock.heldByMe(), "owner X lost it after expiry");
  // crash: task is 'running' but its lease is gone
  const t = task("L1");
  transition(t, "running", { attemptCount: 1 }, "simulated");
  fs.rmSync(taskLock("L1", "x").file, { force: true });
  const rec = recoverOrphans(3);
  emit("crash recovery: orphaned task is re-queued (attempt kept)", rec.includes("L1") && task("L1").status === "ready" && task("L1").attemptCount === 1, `recovered: ${rec.join(",")}`);
  const out = spawnSync(process.execPath, ["-e", `import('${new URL("./lib/tasks.mjs", import.meta.url).href}').then(m=>console.log(JSON.stringify(m.listTasks().map(t=>t.id+':'+t.status))))`], { env: process.env, encoding: "utf8" });
  emit("state persists across processes (fresh process reads the same queue)", /L1:ready/.test(out.stdout) && /L2:/.test(out.stdout), out.stdout.trim().slice(0, 80));
});

await scenario("authorization + source-of-truth gates", async () => {
  const { cfg, repo } = setup("auth");
  let msg = "";
  try {
    await planWave(cfg, { wave: 1, slice: null, log: quiet });
  } catch (e) {
    msg = e.message;
  }
  emit("unauthorized wave is refused (never planned)", /not authorized/.test(msg), msg.slice(0, 100));
  msg = "";
  const c2 = loadConfig({ gates: TOY_GATES, auth: { ...AUTH, authorized: [{ ...AUTH.authorized[0], wave: 1, slice: "W1-A" }] } });
  try {
    await planWave(c2, { wave: 1, slice: "W1-A", log: quiet });
  } catch (e) {
    msg = e.message;
  }
  emit("wave order enforced (non-active wave cannot be planned, even if authorized)", /not the active wave/.test(msg), msg.slice(0, 120));
  msg = "";
  try {
    await planWave(cfg, { wave: 0, slice: "W0-A", log: quiet });
  } catch (e) {
    msg = e.message;
  }
  emit("a slice that already has commit evidence cannot be re-planned (finished work is never regenerated)", /commit evidence/.test(msg) && /Refusing to plan it again/.test(msg), msg.slice(0, 120));
  // tampered plan → approval refused
  const plansDir = path.join(dirs.queue, "proposed");
  fs.mkdirSync(plansDir, { recursive: true });
  const base = resolveBase(cfg);
  const an = analyze(cfg, base.sha);
  const rec = { planId: "plan-test", status: "proposed", wave: 0, slice: "W0-A", createdAt: new Date().toISOString(), baseSha: base.sha, roadmapFile: cfg.orch.sourceOfTruth.roadmap, roadmapSha256: "0".repeat(64), problems: [], proposal: { wave: 0, tasks: [{ id: "W0-A-T01", title: "x y z", description: "long enough description", dependencies: [], allowedFiles: ["src/a.js"], acceptanceCriteria: ["does the thing"] }] } };
  fs.writeFileSync(path.join(plansDir, "plan-test.json"), JSON.stringify(rec));
  msg = "";
  try {
    approvePlan(cfg, "plan-test", { log: quiet });
  } catch (e) {
    msg = e.message;
  }
  emit("approval refused when the roadmap changed since the plan was proposed", /roadmap changed/.test(msg), msg.slice(0, 100));
  emit("waves parsed non-destructively from the existing roadmap markdown", an.waves.length === 2 && an.active === 0 && an.waves[0].state === "active", `${an.waves.length} waves, active=${an.active} (git slice evidence)`);
  const dirty = git(repo, ["status", "--porcelain"]).stdout;
  emit("roadmap file never modified", dirty === "", "toy checkout clean");
});

await scenario("provider independence: reviewer/tester/guardian avoid the implementer's provider", async () => {
  const provs = { mockA: { enabled: true, transport: "mock" }, mockB: { enabled: true, transport: "mock" } };
  let r = setup("indep", { providers: provs });
  r.cfg.orch.roles.implementer.providers = ["mockA"];
  for (const k of ["tester", "reviewer", "specGuardian"]) {
    r.cfg.orch.roles[k].providers = ["mockA", "mockB"];
    r.cfg.orch.roles[k].preferDifferentFromImplementer = true;
  }
  mk("I1");
  await runAll(r.cfg);
  const byRole = (role) => r.ctl.calls.find((c) => c.role === role)?.provider;
  const ind = JSON.parse(fs.readFileSync(path.join(dirs.reports, "I1", "attempt-1", "independence.json"), "utf8"));
  emit("implementer=A ⇒ tester, reviewer and spec guardian ran on B", task("I1").status === "done" && byRole("Implementer") === "mockA" && ["Tester", "Reviewer", "Spec Guardian"].every((x) => byRole(x) === "mockB") && ind.degraded.length === 0, `impl=${byRole("Implementer")} tester=${byRole("Tester")} reviewer=${byRole("Reviewer")} guardian=${byRole("Spec Guardian")}`);
  const msg = git(r.repo, ["log", "-1", "--format=%B", "agents/integration"]).stdout;
  emit("commit message states that independence held", /Independence: tester, reviewer and spec guardian ran on providers other than the implementer/.test(msg), "recorded in the commit");

  r = setup("indep-degraded", { providers: { mockA: { enabled: true, transport: "mock" } } });
  mk("I2");
  await runAll(r.cfg);
  const ind2 = JSON.parse(fs.readFileSync(path.join(dirs.reports, "I2", "attempt-1", "independence.json"), "utf8"));
  const msg2 = git(r.repo, ["log", "-1", "--format=%B", "agents/integration"]).stdout;
  emit("only one provider available ⇒ work continues but independence is flagged DEGRADED (never silent)", task("I2").status === "done" && ind2.degraded.length === 3 && /Independence DEGRADED/.test(msg2), `degraded roles: ${ind2.degraded.join(",")}`);
});

await scenario("docker sandbox: slot lifecycle, bundle round-trip, .git tampering cannot reach the host", async () => {
  const dk = await import("./lib/docker.mjs");
  const wl = await import("./lib/worktrees.mjs");
  const { runGates } = await import("./lib/gates.mjs");
  const { remoteSync } = await import("./lib/proc.mjs");
  if (!dk.dockerAvailable()) return emit("docker sandbox available", false, "docker daemon not reachable");
  seq++;
  const repo = makeToy(ROOT, `toy-${seq}-docker`);
  process.env.AO_REPO = repo;
  wipeRuntime();
  const base = loadConfig();
  const cfg = loadConfig({ gates: TOY_GATES, auth: AUTH, orch: { sandbox: { ...base.orch.sandbox, mode: "docker", requireSandbox: true }, target: { ...base.orch.target, slotPrefix: "selftest-slot-" } } });
  dk.configureRemote(cfg);
  wl.resolveBase(cfg);
  wl.ensureIntegration(cfg);
  const slot = wl.ensureSlot(cfg, 1, { log: quiet });
  const t = addTask({ id: "D1", wave: 0, slice: "W0-A", title: "docker slot task", description: "exercise the docker slot lifecycle end to end", dependencies: [], allowedFiles: ["src/**", "test/**"], acceptanceCriteria: ["a file is committed through the bundle round-trip"] });
  const prep = wl.prepareSlot(cfg, slot, t);
  const { slotWrite, slotRead } = await import("./lib/slotfs.mjs");
  slotWrite(slot, "src/from-container.js", Buffer.from("export const x = 1;\n"));
  slotWrite(slot, "test/from-container.test.js", Buffer.from('import test from "node:test";\nimport assert from "node:assert/strict";\nimport { x } from "../src/from-container.js";\ntest("x", () => assert.equal(x, 1));\n'));
  const gates = await runGates(cfg, { cwd: slot, ids: ["toy-test"], changed: ["src/from-container.js", "test/from-container.test.js"], baseSha: prep.base, logDir: path.join(ROOT, "docker-gates") });
  emit("gate (npm test) runs INSIDE the container", gates.ok, gates.ok ? `${gates.results[0].durationMs} ms` : gates.failed?.tail?.slice(0, 160));
  // agent-style sabotage of the slot's git metadata
  const pwned = "/slots/.ao/PWNED-hook-ran";
  remoteSync(slot, ["sh", "-c", `mkdir -p .git/hooks && printf '#!/bin/sh\ntouch ${pwned}\n' > .git/hooks/post-commit && chmod +x .git/hooks/post-commit && printf '[core]\n\tfsmonitor = touch ${pwned}\n[alias]\n\tstatus = !touch ${pwned}\n' >> .git/config`]);
  const commit = wl.commitTask(cfg, slot, t, "feat: docker slot round trip");
  const hookRan = remoteSync("/slots", ["test", "-e", pwned]).status === 0;
  emit("tampered .git hooks/config never execute (re-written before the orchestrator's git runs)", !hookRan, hookRan ? "HOOK EXECUTED" : "sanitized: hook + fsmonitor + alias neutralised");
  const res = wl.integrate(cfg, slot, commit, "selftest");
  const tip = git(repo, ["rev-parse", "agents/integration"]).stdout;
  const files = git(repo, ["show", "--name-only", "--format=", "agents/integration"]).stdout.split("\n");
  emit("task commit crosses the boundary as a verified bundle and fast-forwards the host integration branch", res.ok && tip === commit && files.includes("src/from-container.js"), `host integration = ${tip.slice(0, 7)}`);
  const hostSees = fs.existsSync(path.join(repo, "src", "from-container.js"));
  emit("developer checkout untouched (no file appeared in the working tree)", !hostSees && git(repo, ["status", "--porcelain"]).stdout === "", "toy checkout clean");
  wl.releaseSlot(cfg, slot);
  remoteSync("/slots", ["rm", "-rf", slot, pwned]);
  dk.configureRemote(base);
});

/* ------------------------------------------------------------------ real providers E2E --- */

if (REAL) {
  await scenario("REAL E2E: planner → implementer → tester → reviewer → spec guardian → commit", async () => {
    seq++;
    const repo = makeToy(ROOT, `toy-${seq}-real`);
    process.env.AO_REPO = repo;
    process.env.AO_WORKTREE_ROOT = path.join(ROOT, `wt-${seq}-real`);
    wipeRuntime();
    const base = loadConfig();
    const cfg = loadConfig({
      gates: TOY_GATES,
      auth: AUTH,
      orch: {
        concurrency: { implementers: 1, verifiers: 1 },
        night: { ...base.orch.night, pollSeconds: 3, stopOnConsecutiveProviderOutages: 2 },
        timeouts: { ...base.orch.timeouts, implementerMinutes: 20, testerMinutes: 15, reviewerMinutes: 10, specGuardianMinutes: 10, plannerMinutes: 10, gracefulStopMinutes: 1 },
      },
    });
    const t0 = Date.now();
    // the toy repo's seed commit names W0-A only so that wave 0 is the active wave; the guard itself is covered above
    const plan = await planWave(cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: say });
    emit("REAL planner produced a lint-clean plan from the roadmap", plan.planId && !plan.problems?.length && plan.tasks >= 1, `${plan.tasks} task(s), ${Math.round((Date.now() - t0) / 1000)}s`);
    if (!plan.planId || plan.problems?.length) return;
    approvePlan(cfg, plan.planId, { log: say });
    const r = await startRunner(cfg, { log: say });
    await disposeConversations();
    const ts = listTasks();
    const done = ts.filter((t) => t.status === "done");
    emit("REAL pipeline completed every planned task and committed locally", r.started && done.length === ts.length && ts.length >= 1, `${done.length}/${ts.length} done, exit=${r.exitReason}, ${Math.round((Date.now() - t0) / 60000)} min`);
    for (const t of ts) say(`   ${t.id}: ${t.status} attempts=${t.attemptCount} agent=${t.assignedAgent} commit=${t.commitHash?.slice(0, 7)}`);
    if (done.length === ts.length && ts.length) {
      const tmp = path.join(ROOT, "verify-real");
      git(repo, ["worktree", "add", "--detach", tmp, "agents/integration"]);
      const test = spawnSync(process.execPath, ["--test"], { cwd: tmp, encoding: "utf8" });
      const src = fs.existsSync(path.join(tmp, "src", "math.js")) ? fs.readFileSync(path.join(tmp, "src", "math.js"), "utf8") : "";
      const sources = fs.readdirSync(path.join(tmp, "src")).map((f) => fs.readFileSync(path.join(tmp, "src", f), "utf8")).join("\n");
      emit("REAL result is correct: multiply exists and the toy suite passes on the integration tip", /multiply/.test(sources) && test.status === 0 && !/subtract|divide/i.test(sources.replace(/multiply/g, "")), `node --test exit=${test.status}`);
      const changed = git(repo, ["diff", "--name-only", "toybase", "agents/integration"]).stdout.split("\n").filter(Boolean);
      emit("REAL run stayed inside the roadmap scope (no README/package.json/other edits)", !changed.includes("README.md") && !changed.includes("package.json"), `changed: ${changed.join(", ")}`);
      git(repo, ["worktree", "remove", "--force", tmp], { allowFail: true });
    }
  });
}

say("scenarios finished");
