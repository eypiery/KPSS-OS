// Shared fixtures for the Claude Manager + Budget/Limit Governor self-test (selftest-manager.mjs) and the offline
// dry-run simulation (manager-dryrun.mjs): a throw-away toy repository, mock claude / gemini / codex transports and a
// scripted Claude Manager. Nothing here talks to a real provider.
import fs from "node:fs";
import path from "node:path";
import { git } from "./lib/proc.mjs";
import { makeToy } from "./selftest.mjs";

export const AUTH = {
  version: 1,
  mode: "explicit",
  authorized: [{ wave: 0, slice: "W0-A", scope: "Toy arithmetic helpers with tests; nothing else.", approvedBy: "selftest", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 6 }],
};

/** One self-contained helper per function name: source file, test file and a passing assertion. */
export const FILES = {
  multiply: { src: "src/multiply.js", test: "test/multiply.test.js", code: "export function multiply(a, b) {\n  return a * b;\n}\n", body: "assert.equal(multiply(3, 4), 12);" },
  divide: { src: "src/divide.js", test: "test/divide.test.js", code: "export function divide(a, b) {\n  return a / b;\n}\n", body: "assert.equal(divide(8, 2), 4);" },
  power: { src: "src/power.js", test: "test/power.test.js", code: "export function power(a, b) {\n  return a ** b;\n}\n", body: "assert.equal(power(2, 3), 8);" },
  modulo: { src: "src/modulo.js", test: "test/modulo.test.js", code: "export function modulo(a, b) {\n  return a % b;\n}\n", body: "assert.equal(modulo(7, 3), 1);" },
  session: { src: "src/lib/auth/session.js", test: "test/auth/session.test.js", imp: "../../src/lib/auth/session.js", code: "export function session(a) {\n  return a;\n}\n", body: "assert.equal(session(1), 1);" },
  token: { src: "src/lib/auth/token.js", test: "test/auth/token.test.js", imp: "../../src/lib/auth/token.js", code: "export function token(a) {\n  return a;\n}\n", body: "assert.equal(token(2), 2);" },
  sessiondoc: { src: "docs/session.md", doc: true, code: "# session()\n\nReturns its argument unchanged.\n" },
};
const filesOf = (fn) => (FILES[fn].doc ? [FILES[fn].src] : [FILES[fn].src, FILES[fn].test]);

export const testSource = (fn, failing = false) => {
  const f = FILES[fn];
  return `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { ${fn} } from "${f.imp ?? "../" + f.src}";\ntest("${fn}", () => { ${failing ? "assert.equal(1, 2);" : f.body} });\n`;
};

export function writeFeature(cwd, fn, { failingTest = false } = {}) {
  const f = FILES[fn];
  for (const rel of filesOf(fn)) fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
  fs.writeFileSync(path.join(cwd, f.src), f.code);
  if (!f.doc) fs.writeFileSync(path.join(cwd, f.test), testSource(fn, failingTest));
}

export const patchText = (fn, { failingTest = false } = {}) => {
  const f = FILES[fn];
  const test = f.doc ? "" : `NEWFILE ${f.test}\n<<<<<<< CONTENT\n${testSource(fn, failingTest)}>>>>>>> END\n`;
  return `AO_PATCH_BEGIN\nNEWFILE ${f.src}\n<<<<<<< CONTENT\n${f.code}>>>>>>> END\n${test}AO_PATCH_END`;
};

export const block = (o) => `done.\nAO_RESULT_BEGIN\n${JSON.stringify(o)}\nAO_RESULT_END`;

/** A planner proposal for the toy slice: `fns` become one task each (T01, T02, …), independent unless `deps` says so. */
export function toyPlan(fns = ["multiply", "divide"], { deps = {}, extra = {} } = {}) {
  return {
    wave: 0,
    slice: "W0-A",
    summary: "toy plan",
    openQuestions: [],
    tasks: fns.map((fn, i) => {
      const id = `W0-A-T0${i + 1}`;
      return {
        id,
        title: `Add ${fn} helper`,
        description: `Add ${fn}(a, b) to the toy math module with unit tests.`,
        dependencies: deps[id] ?? [],
        complexity: "standard",
        gateProfile: "code",
        allowedFiles: [FILES[fn].src, FILES[fn].test],
        acceptanceCriteria: [`${fn} returns the expected result`, `${fn} has a unit test`],
        ...(extra[id] ?? {}),
      };
    }),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Mock transport shared by claude / gemini / codex. Every call is recorded in ctl.calls with the provider, role, task,
 * worker id, depth and the resolved model profile, so the tests can assert exactly what each worker received.
 *   ctl.down        Set of providers that answer with a rate-limit error
 *   ctl.downRole    { provider: roleName } — rate-limit only that role
 *   ctl.manager(ids, prompt, n) → Claude Manager plan result (verdict/tasks/workers/splits)
 *   ctl.triage(id, n) → Manager triage result
 *   ctl.behavior[id] = "good" | "bad-test" | (attempt, provider) => …
 *   ctl.fn[id] = helper function name;  ctl.implDelayMs = slow implementers (concurrency tests)
 *   ctl.managerWrites = true → the Manager (illegally) writes a file into its working directory
 */
export function makeMock(ctl) {
  ctl.active = ctl.active ?? {};
  ctl.maxActive = ctl.maxActive ?? {};
  return async (args) => {
    const { prompt, cwd, provider, tag = {}, depth = null, profile = null, mode = null } = args;
    const role = (prompt.match(/^# Role: (.+)$/m) ?? [])[1] ?? "?";
    const id = (prompt.match(/[Tt]ask `([^`]+)`/) ?? [])[1];
    const attempt = Number((prompt.match(/attempt (\d+) of/) ?? [])[1] ?? 1);
    const patchMode = prompt.includes("You work WITHOUT tools");
    const lead = role === "Lead Engineer";
    const leadMode = lead ? (prompt.includes("Mode: PLAN REVIEW") ? "plan" : "triage") : null;
    const call = { role, id, provider, attempt, patchMode, leadMode, prompt, cwd, worker: tag.worker ?? null, depth, model: profile?.model ?? null, effort: profile?.effort ?? null, mode, at: Date.now() };
    ctl.calls.push(call);
    if (ctl.down?.has(provider) || (ctl.downRole && ctl.downRole[provider] === role)) throw Object.assign(new Error("429 rate limit exceeded"), { kind: "rate_limit" });
    if (role === "Implementer" && ctl.limitOnce?.[id] === provider && !ctl.limited?.has(id)) {
      (ctl.limited ??= new Set()).add(id);
      throw Object.assign(new Error("429 rate limit exceeded (simulated once)"), { kind: "rate_limit" });
    }

    if (lead) {
      if (leadMode === "plan") {
        const n = ctl.calls.filter((c) => c.leadMode === "plan").length;
        const ids = [...prompt.matchAll(/"id":\s*"([^"]+)"/g)].map((m) => m[1]);
        if (ctl.managerWrites) fs.writeFileSync(path.join(cwd, "src", "manager-was-here.js"), "export const x = 1;\n");
        const spec = ctl.manager ? ctl.manager(ids, prompt, n) : {};
        return block({ verdict: spec.verdict ?? "OK", summary: spec.summary ?? "decomposition is sound", issues: spec.issues ?? [], tasks: spec.tasks ?? ids.map((x) => ({ id: x, class: "MEDIUM", reason: "mock" })), ...(spec.workers ? { workers: spec.workers } : {}), ...(spec.splits ? { splits: spec.splits } : {}) });
      }
      const n = ctl.calls.filter((c) => c.leadMode === "triage" && c.id === id).length;
      const t = ctl.triage ? ctl.triage(id, n) : {};
      return block({ rootCause: t.rootCause ?? "the previous approach was wrong", decision: t.decision ?? "RETRY_SAME", guidance: t.guidance ?? "TRIAGE-GUIDANCE: use a different approach", approach: "different approach", ...(t.depth ? { depth: t.depth } : {}) });
    }
    if (role === "Planner") {
      const n = ctl.calls.filter((c) => c.role === "Planner").length;
      return block(ctl.plan ? ctl.plan(n, prompt) : toyPlan());
    }
    if (role === "Implementer") {
      ctl.active[provider] = (ctl.active[provider] ?? 0) + 1;
      ctl.maxActive[provider] = Math.max(ctl.maxActive[provider] ?? 0, ctl.active[provider]);
      ctl.maxActive.all = Math.max(ctl.maxActive.all ?? 0, Object.entries(ctl.active).filter(([k]) => k !== "all").reduce((a, [, v]) => a + v, 0));
      try {
        if (ctl.implDelayMs) await sleep(ctl.implDelayMs);
        const spec = ctl.behavior[id] ?? ctl.behavior.default ?? "good";
        const b = typeof spec === "function" ? spec(attempt, provider) : spec;
        const fn = ctl.fn[id] ?? "multiply";
        const files = filesOf(fn);
        if (patchMode) return `${patchText(fn, { failingTest: b === "bad-test" })}\n${block({ status: "done", summary: `implemented ${fn}`, filesChanged: files, notes: `NOTE-${id}-${attempt}` })}`;
        writeFeature(cwd, fn, { failingTest: b === "bad-test" });
        return block({ status: "done", summary: `implemented ${fn}`, filesChanged: files, notes: `NOTE-${id}-${attempt}` });
      } finally {
        ctl.active[provider]--;
      }
    }
    if (role === "Tester") return block({ status: "pass", summary: "criteria covered", testsAdded: [], commandsRun: patchMode ? [] : ["node --test"], failures: [] });
    const criteria = [...(prompt.match(/### Acceptance criteria[^\n]*\n((?:- .*\n?)+)/) ?? [, ""])[1].matchAll(/^- (.+)$/gm)].map((m) => m[1]);
    if (role === "Reviewer") return block({ verdict: "APPROVE", summary: "ok", findings: [{ severity: "minor", file: "src/x.js", message: "consider a doc comment" }] });
    if (role === "Spec Guardian") return block({ verdict: "ACCEPT", summary: "x", criteria: criteria.map((c) => ({ criterion: c, met: true, evidence: "src" })), outOfScope: [], mdDeviations: [] });
    throw new Error(`mock: unknown role ${role}`);
  };
}

/** Mock providers with the production names (and Gemini's real patch-mode shape). */
export const MOCK_PROVIDERS = () => ({
  claude: { enabled: true, transport: "mock", cli: { model: "claude-sonnet-5-5", profiles: { light: { effort: "low" }, deep: { effort: "high" } } } },
  gemini: { enabled: true, transport: "mock", engine: "agy", writeMode: "patch", agy: { model: "gemini-3.8-flash-high", models: { standard: "gemini-3.8-flash-high", light: "gemini-3.8-flash-medium" } } },
  codex: { enabled: true, transport: "mock", cli: { model: "gpt-6.1-sol", profiles: { light: { effort: "low" }, deep: { effort: "high" } } } },
});

export function wipeRuntime(dirs) {
  for (const d of [dirs.state, dirs.queue, dirs.reports, dirs.logs, dirs.locks]) {
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
  }
}

/**
 * A throw-away repo + runtime + config: production routing table / roles / governor policy, mock transports.
 * `governor` is merged over the production governor block (tests shrink the budget to reach its edges quickly).
 */
export function setupWorld({ root, name, seq, loadConfig, dirs, ctl = {}, orch = {}, governor = {}, implementers = 2 }) {
  const repo = makeToy(root, `mg-${seq}-${name}`);
  process.env.AO_REPO = repo;
  process.env.AO_WORKTREE_ROOT = path.join(root, `wt-${seq}-${name}`);
  wipeRuntime(dirs);
  const full = { calls: [], behavior: {}, fn: {}, down: new Set(), ...ctl };
  const base = loadConfig();
  const provs = MOCK_PROVIDERS();
  const cfg = loadConfig({
    gates: { version: 1, levels: ["task", "wave", "final"], gates: { "toy-test": { level: "task", run: ["npm", "test", "--silent"], timeoutMinutes: 2 }, "toy-wave": { level: "wave", run: ["npm", "test", "--silent"], timeoutMinutes: 2 } }, profiles: { code: { task: ["toy-test"] }, docs: { task: [] }, contracts: { task: ["toy-test"] }, spring: { task: [] } }, external: { items: [] } },
    auth: AUTH,
    orch: {
      providers: provs,
      concurrency: { implementers, verifiers: 2 },
      night: { ...base.orch.night, pollSeconds: 1, maxWallClockHours: 1, stopOnConsecutiveBlocked: 99, stopOnConsecutiveProviderOutages: 1 },
      timeouts: { ...base.orch.timeouts, gracefulStopMinutes: 0 },
      sandbox: { mode: "none", requireSandbox: false },
      governor: deepMerge(base.orch.governor ?? {}, governor),
      ...orch,
    },
  });
  const mock = makeMock(full);
  cfg.mockHandlers = Object.fromEntries(Object.keys(provs).map((p) => [p, mock]));
  return { cfg, ctl: full, repo };
}

export function deepMerge(a, b) {
  if (Array.isArray(b) || typeof b !== "object" || b === null) return b;
  const out = { ...(typeof a === "object" && a !== null && !Array.isArray(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) out[k] = deepMerge(out[k], v);
  return out;
}

export const commitsOn = (repo) => git(repo, ["log", "--format=%h %s", "agents/integration", "--not", "toybase"], { allowFail: true }).stdout.split("\n").filter(Boolean);
