// Second isolated self-test child: Lead Engineer + model router. Runs INSIDE the throw-away environment of `agents:selftest`
// (AO_RUNTIME_DIR / AO_SELFTEST_ROOT / AO_WORKTREE_ROOT point at a temp directory), always against the PRODUCTION routing
// table and role lists (config/orchestration.json) with mock transports for claude / gemini / codex — so what is asserted
// here is what really runs at night.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadConfig } from "./lib/config.mjs";
import { dirs } from "./lib/paths.mjs";
import { git } from "./lib/proc.mjs";
import { addTask, listTasks, loadTask } from "./lib/tasks.mjs";
import { startRunner } from "./lib/runner.mjs";
import { planWave, approvePlan } from "./lib/plan.mjs";
import { makeToy, TOY_GATES } from "./selftest.mjs";
import { effectiveClass, minimumClass, routeTask, validateRouting, forecastUsage, DEFAULT_MIX, SECURITY_HEAVY_MIX } from "./lib/router.mjs";
import { extractPatch, applyPatch } from "./lib/patch.mjs";
import { excerptFor } from "./lib/context.mjs";
import { readUsage } from "./lib/usage.mjs";
import { writeJsonAtomic } from "./lib/store.mjs";
import { providerOrder } from "./lib/dispatch.mjs";
import { classifyError } from "./lib/providers.mjs";

const ROOT = process.env.AO_SELFTEST_ROOT;
const REAL = process.argv.includes("--real");
const emit = (name, pass, detail = "") => console.log(`@@RESULT ${JSON.stringify({ name, pass: !!pass, detail })}`);
const say = (m) => console.log(m);
const quiet = () => {};

const AUTH = {
  version: 1,
  mode: "explicit",
  authorized: [{ wave: 0, slice: "W0-A", scope: "Add multiply(a,b) to the toy math module with tests; nothing else.", approvedBy: "selftest", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 5 }],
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
  session: { src: "src/lib/auth/session.js", test: "test/auth/session.test.js", imp: "../../src/lib/auth/session.js", code: "export function session(a) {\n  return a;\n}\n", body: "assert.equal(session(1), 1);" },
};

const testSource = (fn, failing) => {
  const f = FILES[fn];
  return `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { ${fn} } from "${f.imp ?? "../" + f.src}";\ntest("${fn}", () => { ${failing ? "assert.equal(1, 2);" : f.body} });\n`;
};

function writeFeature(cwd, fn, { failingTest = false } = {}) {
  const f = FILES[fn];
  for (const rel of [f.src, f.test]) fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
  fs.writeFileSync(path.join(cwd, f.src), f.code);
  fs.writeFileSync(path.join(cwd, f.test), testSource(fn, failingTest));
}

const patchText = (fn, { failingTest = false, extra = "" } = {}) => {
  const f = FILES[fn];
  return `AO_PATCH_BEGIN\nNEWFILE ${f.src}\n<<<<<<< CONTENT\n${f.code}>>>>>>> END\nNEWFILE ${f.test}\n<<<<<<< CONTENT\n${testSource(fn, failingTest)}>>>>>>> END\n${extra}AO_PATCH_END`;
};

const block = (o) => `done.\nAO_RESULT_BEGIN\n${JSON.stringify(o)}\nAO_RESULT_END`;

const DEFAULT_PLAN = {
  wave: 0,
  slice: "W0-A",
  summary: "toy plan",
  openQuestions: [],
  tasks: [
    {
      id: "W0-A-T01",
      title: "Add multiply helper",
      description: "Add multiply(a, b) to the toy math module with unit tests.",
      dependencies: [],
      complexity: "standard",
      gateProfile: "code",
      allowedFiles: ["src/math.js", "test/math.test.js"],
      acceptanceCriteria: ["multiply returns the product of two numbers", "multiply throws a TypeError for non-numbers"],
    },
  ],
};

function makeMock(ctl) {
  return async ({ prompt, cwd, provider }) => {
    if (ctl.down?.has(provider)) throw Object.assign(new Error("429 rate limit exceeded"), { kind: "rate_limit" });
    const role = (prompt.match(/^# Role: (.+)$/m) ?? [])[1] ?? "?";
    const id = (prompt.match(/[Tt]ask `([^`]+)`/) ?? [])[1];
    const attempt = Number((prompt.match(/attempt (\d+) of/) ?? [])[1] ?? 1);
    const patchMode = prompt.includes("You work WITHOUT tools");
    const mode = role === "Lead Engineer" ? (prompt.includes("Mode: PLAN REVIEW") ? "plan" : "triage") : null;
    ctl.calls.push({ role, id, provider, attempt, patchMode, mode, prompt, cwd });

    if (role === "Lead Engineer") {
      if (mode === "plan") {
        const n = ctl.calls.filter((c) => c.mode === "plan").length;
        const ids = [...prompt.matchAll(/"id":\s*"([^"]+)"/g)].map((m) => m[1]);
        const spec = ctl.leadPlan ? ctl.leadPlan(n, ids) : {};
        return block({ verdict: spec.verdict ?? "OK", summary: spec.summary ?? "decomposition is sound", issues: spec.issues ?? [], tasks: ids.map((x) => ({ id: x, class: ctl.classes?.[x] ?? "MEDIUM", reason: "mock classification", contextFiles: spec.contextFiles ?? [] })) });
      }
      const n = ctl.calls.filter((c) => c.mode === "triage" && c.id === id).length;
      const t = ctl.triage ? ctl.triage(id, n) : {};
      return block({ rootCause: t.rootCause ?? "the previous approach was wrong", decision: t.decision ?? "RETRY_SAME", guidance: t.guidance ?? "TRIAGE-GUIDANCE: use a different approach and re-check the criteria", approach: "different approach" });
    }
    if (role === "Planner") {
      const n = ctl.calls.filter((c) => c.role === "Planner").length;
      return block(ctl.plan ? ctl.plan(n, prompt) : DEFAULT_PLAN);
    }
    if (role === "Implementer") {
      const spec = ctl.behavior[id] ?? ctl.behavior.default ?? "good";
      const b = typeof spec === "function" ? spec(attempt, provider) : spec;
      const fn = ctl.fn[id] ?? "multiply";
      const files = [FILES[fn].src, FILES[fn].test];
      if (patchMode) {
        ctl.patchCalls[id] = (ctl.patchCalls[id] ?? 0) + 1;
        if (b === "blocked") return block({ status: "blocked", blocker: "needs a product decision" });
        if (b === "noop") return block({ status: "done", summary: "nothing" });
        if (b === "garbage-patch") return `I could not produce a patch.\n${block({ status: "done", summary: "x" })}`;
        if (b === "out-of-scope-patch" && !prompt.includes("REMINDER:")) return `${patchText(fn, { extra: "NEWFILE README.md\n<<<<<<< CONTENT\nsneaky\n>>>>>>> END\n" })}\n${block({ status: "done", summary: "x", filesChanged: files })}`;
        return `${patchText(fn, { failingTest: b === "bad-test" })}\n${block({ status: "done", summary: `implemented ${fn}`, filesChanged: files })}`;
      }
      if (b === "blocked") return block({ status: "blocked", blocker: "needs a product decision" });
      if (b === "noop") return block({ status: "done", summary: "nothing" });
      writeFeature(cwd, fn, { failingTest: b === "bad-test" });
      return block({ status: "done", summary: `implemented ${fn}`, filesChanged: files });
    }
    if (role === "Tester" && ctl.testerSilent?.has(id)) return "the tester crashed before writing a verdict";
    if (role === "Tester") return block({ status: "pass", summary: "criteria covered", testsAdded: [], commandsRun: patchMode ? [] : ["node --test"], failures: [] });
    const criteria = [...(prompt.match(/### Acceptance criteria[^\n]*\n((?:- .*\n?)+)/) ?? [, ""])[1].matchAll(/^- (.+)$/gm)].map((m) => m[1]);
    if (role === "Reviewer") return block({ verdict: "APPROVE", summary: "ok", findings: [] });
    if (role === "Spec Guardian") return block({ verdict: "ACCEPT", summary: "x", criteria: criteria.map((c) => ({ criterion: c, met: true, evidence: "src" })), outOfScope: [], mdDeviations: [] });
    throw new Error(`mock: unknown role ${role}`);
  };
}

/* ------------------------------------------------------------------ harness ------------- */

let seq = 0;
function setupRouted(name, { ctl = {}, orch = {}, disable = [], bigRoadmap = false } = {}) {
  seq++;
  const repo = makeToy(ROOT, `rt-${seq}-${name}`);
  if (bigRoadmap) {
    const f = path.join(repo, "docs", "architecture", "MIGRATION_ROADMAP.md");
    const text = fs.readFileSync(f, "utf8");
    const filler = Array.from({ length: 160 }, (_, i) => `FILLER-UNRELATED-${i}: lorem ipsum dolor sit amet, consectetur adipiscing elit; nothing to do with arithmetic helpers ${"x".repeat(420)}`).join("\n\n");
    fs.writeFileSync(f, text.replace("**Wave 0 exit gate:**", `${filler}\n\n**Wave 0 exit gate:**`));
    git(repo, ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qam", "docs: filler"]);
  }
  process.env.AO_REPO = repo;
  process.env.AO_WORKTREE_ROOT = path.join(ROOT, `wt-${seq}-${name}`);
  wipeRuntime();
  const full = { calls: [], behavior: {}, fn: {}, patchCalls: {}, down: new Set(), ...ctl };
  const base = loadConfig();
  const provs = {
    claude: { enabled: true, transport: "mock" },
    gemini: { enabled: true, transport: "mock", engine: "agy", writeMode: "patch" },
    codex: { enabled: true, transport: "mock" },
  };
  for (const d of disable) delete provs[d];
  const cfg = loadConfig({
    gates: TOY_GATES,
    auth: AUTH,
    orch: {
      providers: provs,
      concurrency: { implementers: 1, verifiers: 1 },
      night: { ...base.orch.night, pollSeconds: 1, maxWallClockHours: 1, stopOnConsecutiveBlocked: 99, stopOnConsecutiveProviderOutages: 1 },
      timeouts: { ...base.orch.timeouts, gracefulStopMinutes: 0 },
      sandbox: { mode: "none", requireSandbox: false },
      ...orch,
    },
  });
  const mock = makeMock(full);
  cfg.mockHandlers = Object.fromEntries(Object.keys(provs).map((p) => [p, mock]));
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

const lead = (cls, reason = "test") => ({ proposed: cls, source: "lead", reason });
/** a provider that is out for an hour (e.g. its quota resets later) — long enough for the governor to let Claude take over */
const longOutage = (p) => writeJsonAtomic(path.join(dirs.state, "provider-health.json"), { [p]: { kind: "rate_limit", detail: "quota exhausted, resets in 1 h", strikes: 3, until: new Date(Date.now() + 60 * 60_000).toISOString(), at: new Date().toISOString() } });
const runAll = (cfg) => startRunner(cfg, { log: process.env.AO_TEST_LOG ? say : quiet }); // AO_TEST_LOG=1 prints the runner log
const task = (id) => loadTask(id);
const by = (ctl, role, id) => ctl.calls.filter((c) => c.role === role && (!id || c.id === id));
const seqOf = (ctl, id) => by(ctl, "Implementer", id).map((c) => c.provider);

async function scenario(name, fn) {
  if (process.env.AO_ONLY && !name.includes(process.env.AO_ONLY)) return; // AO_ONLY=<part of a scenario name> runs just that one
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    emit(name, false, `exception: ${e.message}`.slice(0, 300));
    say(e.stack?.split("\n").slice(0, 4).join(" | "));
  }
  say(`(${name}: ${Math.round((Date.now() - t0) / 1000)}s)`);
}

/* ================================================================== scenarios =============== */

await scenario("routing table + roles (production config)", async () => {
  setupRouted("policy"); // sets AO_REPO etc.
  const cfg = loadConfig(); // the production providers (agy pins, writeMode) — not the mock transports
  const rv = validateRouting(cfg);
  const bad = rv.filter((x) => !x.ok);
  emit("routing policy audit passes (Lead=Claude, Gemini-first planner/reviewer/guardian, Codex never default, escalations)", bad.length === 0, bad.length ? bad.map((x) => x.name).join("; ") : `${rv.length} checks`);
  emit("Lead Engineer = Claude (role config)", cfg.orch.roles.lead.providers.join(",") === "claude" && cfg.orch.roles.lead.mode === "read", `lead → ${cfg.orch.roles.lead.providers.join(", ")}`);
  const g = cfg.orch.providers.gemini;
  emit("Gemini 3.8 model IDs are pinned in config (real agy identifiers, not invented)", g.agy.model === "gemini-3.8-flash-high" && g.agy.models.light === "gemini-3.8-flash-medium" && g.writeMode === "patch", `${g.agy.models.standard} · ${g.agy.models.light}`);
  emit("Codex is not the default implementer (role list starts with Gemini; unclassified default class routes to Gemini)", cfg.orch.roles.implementer.providers[0] === "gemini" && cfg.orch.routing.implementer[cfg.orch.routing.defaultClass][0] === "gemini", `role order ${cfg.orch.roles.implementer.providers.join(" → ")}`);
});

await scenario("LOW implementation policy: Codex stays specialist-only", async () => {
  setupRouted("low-policy");
  const cfg = loadConfig();
  const expected = { LOW: ["gemini", "claude"], MEDIUM: ["gemini", "claude"], HIGH: ["claude"], CRITICAL: ["claude"], CODEX_SPECIALIST: ["codex", "gemini", "claude"] };
  const T = (cls) => ({ title: "Add helper", allowedFiles: ["src/a.js", "test/a.test.js"], acceptanceCriteria: ["returns a value"], classification: lead(cls), executions: [] });
  emit("every implementation class has the exact owner-approved order", Object.entries(expected).every(([cls, want]) => JSON.stringify(routeTask(cfg, T(cls)).order) === JSON.stringify(want)));
  const stale = structuredClone(cfg);
  stale.orch.routing.implementer.LOW = ["gemini", "codex", "claude"];
  emit("routing audit rejects the old LOW Codex fallback", validateRouting(stale).some((r) => !r.ok));
  const defaultCodex = structuredClone(cfg);
  defaultCodex.orch.roles.implementer.providers.push("codex");
  emit("routing audit rejects Codex in the general implementer fallback", validateRouting(defaultCodex).some((r) => !r.ok));
  for (const cls of Object.keys(expected)) {
    let safe = true;
    for (let mask = 0; mask < 8; mask++) {
      const subset = structuredClone(cfg);
      ["gemini", "claude", "codex"].forEach((p, i) => { subset.orch.providers[p].enabled = !!(mask & (1 << i)); });
      const want = expected[cls].filter((p) => subset.orch.providers[p].enabled);
      for (const noPatch of [false, true]) {
        const order = routeTask(subset, T(cls), { noPatch }).order;
        safe &&= noPatch ? order.every((p) => want.includes(p) && p !== "gemini") : JSON.stringify(order) === JSON.stringify(want);
      }
    }
    emit(`${cls}: all provider enablement combinations preserve the class allowlist (including noPatch)`, safe);
  }
  // Budget/Limit Governor: Claude takes LOW/MEDIUM work over only when Gemini is out for a LONG time (here: 60 min);
  // a short rate-limit cooldown is waited out instead (selftest-manager covers that side)
  let s = setupRouted("low-outage", { ctl: { down: new Set(["gemini"]) } });
  longOutage("gemini");
  mk("L1", { classification: lead("LOW") });
  await runAll(s.cfg);
  emit("LOW with Gemini unavailable (long outage) falls back to Claude, never Codex", task("L1").status === "done" && seqOf(s.ctl, "L1").join(",") === "claude", seqOf(s.ctl, "L1").join(","));
  s = setupRouted("low-both-out", { ctl: { down: new Set(["gemini", "claude"]) } });
  mk("L2", { classification: lead("LOW") });
  await runAll(s.cfg);
  emit("LOW with Gemini and Claude unavailable waits without spending an attempt or using Codex", task("L2").status === "ready" && task("L2").attemptCount === 0 && seqOf(s.ctl, "L2").length === 0, `status=${task("L2").status} attempts=${task("L2").attemptCount}`);
});

await scenario("task router: class → implementing provider", async () => {
  const table = [
    ["LOW", "gemini", "LOW task → Gemini"],
    ["MEDIUM", "gemini", "MEDIUM task → Gemini"],
    ["HIGH", "claude", "HIGH task → Claude"],
    ["CRITICAL", "claude", "CRITICAL task → Claude"],
    ["CODEX_SPECIALIST", "codex", "CODEX_SPECIALIST task → Codex (usable as a narrow specialist)"],
  ];
  for (const [cls, want, label] of table) {
    const s = setupRouted(`cls-${cls}`);
    mk("C1", { classification: lead(cls) });
    await runAll(s.cfg);
    const first = by(s.ctl, "Implementer")[0];
    const t = task("C1");
    emit(label, first?.provider === want && t.status === "done", `${cls}: implementer=${first?.provider} · status=${t.status} · attempts=${t.attemptCount}`);
    if (cls === "MEDIUM") {
      const commit = git(s.repo, ["show", "--name-only", "--format=%B", "agents/integration"]).stdout;
      const routing = JSON.parse(fs.readFileSync(path.join(dirs.reports, "C1", "attempt-1", "routing.json"), "utf8"));
      const patchFile = path.join(dirs.reports, "C1", "attempt-1", "implementer-gemini.patch.txt");
      emit("Gemini implements through patch mode: patch applied by the orchestrator, gated, committed", first.patchMode && fs.existsSync(patchFile) && /src\/multiply\.js/.test(commit) && /class=MEDIUM · implementer=gemini/.test(commit) && routing.class === "MEDIUM", `patch audit file + commit trailer "class=MEDIUM · implementer=gemini"`);
    }
  }
  const s = setupRouted("unclassified");
  mk("U1");
  await runAll(s.cfg);
  emit("an unclassified task defaults to Gemini, never to Codex", by(s.ctl, "Implementer")[0]?.provider === "gemini" && task("U1").status === "done", `first implementer = ${by(s.ctl, "Implementer")[0]?.provider}`);
});

await scenario("tester / reviewer / spec guardian routing + self-review protection", async () => {
  const rows = [];
  for (const [cls, impl] of [["MEDIUM", "gemini"], ["HIGH", "claude"], ["CODEX_SPECIALIST", "codex"]]) {
    const s = setupRouted(`ind-${cls}`);
    mk("R1", { classification: lead(cls) });
    await runAll(s.cfg);
    const p = (role) => by(s.ctl, role, "R1")[0]?.provider;
    const ind = JSON.parse(fs.readFileSync(path.join(dirs.reports, "R1", "attempt-1", "independence.json"), "utf8"));
    rows.push({ cls, impl, tester: p("Tester"), reviewer: p("Reviewer"), guardian: p("Spec Guardian"), ind, patchTester: by(s.ctl, "Tester", "R1")[0]?.patchMode });
  }
  const [g, c, x] = rows;
  emit("Gemini implemented → Tester is Claude", g.impl === "gemini" && g.tester === "claude", `${g.tester}`);
  emit("Claude implemented → Tester is Gemini (works without tools: diff in, test patch out)", c.tester === "gemini" && c.patchTester === true, `${c.tester}, patch-mode=${c.patchTester}`);
  emit("Codex implemented → Tester is Claude", x.tester === "claude", `${x.tester}`);
  emit("Reviewer primary is Gemini (whenever Gemini did not write the code)", c.reviewer === "gemini" && x.reviewer === "gemini", `after claude: ${c.reviewer}, after codex: ${x.reviewer}`);
  emit("Spec Guardian primary is Gemini (whenever Gemini did not write the code)", c.guardian === "gemini" && x.guardian === "gemini", `after claude: ${c.guardian}, after codex: ${x.guardian}`);
  emit("self-review exclusion: Gemini implemented → neither reviewer nor guardian is Gemini", g.reviewer !== "gemini" && g.guardian !== "gemini" && g.reviewer === "claude", `reviewer=${g.reviewer}, guardian=${g.guardian}`);
  emit("independence recorded for every combination (no degradation when providers are healthy)", rows.every((r) => r.ind.degraded.length === 0), rows.map((r) => `${r.impl}→${r.tester}/${r.reviewer}/${r.guardian}`).join(" · "));
  // with Claude and Codex unavailable the work still proceeds, flagged DEGRADED: silent self-review is impossible
  const s = setupRouted("degraded", { disable: ["claude", "codex"] });
  mk("R2", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  const ind = JSON.parse(fs.readFileSync(path.join(dirs.reports, "R2", "attempt-1", "independence.json"), "utf8"));
  emit("only Gemini available → self-review is allowed ONLY as flagged DEGRADED (never silent)", task("R2").status === "done" && ind.degraded.length === 3, `degraded roles: ${ind.degraded.join(",")}`);
});

await scenario("failure escalation (Gemini ×2 → Claude, Codex ×2 → Claude, Claude → new approach)", async () => {
  // Gemini fails twice
  let s = setupRouted("esc-gemini", { ctl: { behavior: { E1: (a, p) => (p === "gemini" ? "bad-test" : "good") } } });
  mk("E1", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  let seqE = seqOf(s.ctl, "E1");
  let triage = by(s.ctl, "Lead Engineer", "E1").filter((c) => c.mode === "triage");
  let t = task("E1");
  const third = by(s.ctl, "Implementer", "E1")[2]?.prompt ?? "";
  const second = by(s.ctl, "Implementer", "E1")[1]?.prompt ?? "";
  emit("Gemini fail #1 → Gemini again with the findings (no Lead call, Claude quota untouched)", seqE[1] === "gemini" && /Quality gate "toy-test" FAILED/.test(second) && !/Lead Engineer triage/.test(second), `attempt 2 by ${seqE[1]}`);
  emit("Gemini 2 fails → Lead Engineer triage → Claude escalation", JSON.stringify(seqE) === JSON.stringify(["gemini", "gemini", "claude"]) && triage.length === 1 && triage[0].provider === "claude" && t.status === "done" && /Lead Engineer triage/.test(third) && /TRIAGE-GUIDANCE/.test(third), `implementers ${seqE.join(" → ")}; triage by ${triage[0]?.provider}; status ${t.status}`);
  emit("the escalation is recorded per attempt (executions) and attempts stay within the limit", t.attemptCount === 3 && t.executions.map((e) => `${e.provider}:${e.outcome}`).join(",") === "gemini:failed,gemini:failed,claude:done", t.executions.map((e) => `${e.provider}:${e.outcome}`).join(","));

  // Codex fails twice
  s = setupRouted("esc-codex", { ctl: { behavior: { E2: (a, p) => (p === "codex" ? "bad-test" : "good") } } });
  mk("E2", { classification: lead("CODEX_SPECIALIST") });
  await runAll(s.cfg);
  seqE = seqOf(s.ctl, "E2");
  triage = by(s.ctl, "Lead Engineer", "E2").filter((c) => c.mode === "triage");
  emit("Codex fail #1 → one controlled retry; Codex 2 fails → Lead Engineer → Claude", JSON.stringify(seqE) === JSON.stringify(["codex", "codex", "claude"]) && triage.length === 1 && task("E2").status === "done", `implementers ${seqE.join(" → ")}; triage calls ${triage.length}`);

  // Claude fails: independent findings + triage → a new approach, same Claude
  s = setupRouted("esc-claude", { ctl: { behavior: { E3: (a) => (a === 1 ? "bad-test" : "good") } } });
  mk("E3", { classification: lead("HIGH") });
  await runAll(s.cfg);
  seqE = seqOf(s.ctl, "E3");
  triage = by(s.ctl, "Lead Engineer", "E3").filter((c) => c.mode === "triage");
  const again = by(s.ctl, "Implementer", "E3")[1]?.prompt ?? "";
  emit("Claude fails → findings + Lead triage → Claude tries a NEW approach", JSON.stringify(seqE) === JSON.stringify(["claude", "claude"]) && triage.length === 1 && /TRIAGE-GUIDANCE/.test(again) && /DIFFERENT approach/.test(again) && task("E3").status === "done", `implementers ${seqE.join(" → ")}`);

  // the retry limit does not move
  s = setupRouted("esc-limit", { ctl: { behavior: { default: "bad-test" } } });
  mk("E4", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  emit("total attempt limit unchanged: everything failing still ends BLOCKED after 3 attempts", task("E4").status === "blocked" && task("E4").attemptCount === 3 && seqOf(s.ctl, "E4").length === 3, `status=${task("E4").status} attempts=${task("E4").attemptCount} providers=${seqOf(s.ctl, "E4").join(" → ")}`);

  // the Lead can stop a hopeless task, but only towards BLOCKED (always safe)
  s = setupRouted("esc-lead-block", { ctl: { behavior: { default: "bad-test" }, triage: () => ({ decision: "BLOCK", rootCause: "the specification is contradictory", guidance: "a human must decide" }) } });
  mk("E5", { classification: lead("HIGH") });
  await runAll(s.cfg);
  emit("Lead Engineer BLOCK → task BLOCKED for a human (the only direction a model can move a task besides retry)", task("E5").status === "blocked" && task("E5").blocker?.category === "lead-block", `category=${task("E5").blocker?.category}`);
});

await scenario("provider outage: no attempt burned, no silent downgrade", async () => {
  emit("Claude CLI session-limit response is classified as a rate limit (outage, never an implementation failure)", classifyError("You've hit your session limit · resets 3:50am (Europe/Istanbul)") === "rate_limit", "real Claude CLI limit wording");
  const limitWordings = ["You've hit your weekly limit · resets Oct 9, 4pm", "5-hour limit reached ∙ resets 3am", "Opus weekly limit reached", "Claude AI usage limit reached|1760000000", "429 RESOURCE_EXHAUSTED", "Quota exceeded for model gemini-3.8-flash-high"];
  const realErrors = ["TypeError: x is not a function", "AssertionError: expected 3 to equal 4"];
  emit("weekly / N-hour / usage-limit and RESOURCE_EXHAUSTED wordings are outages; ordinary agent errors are not", limitWordings.every((t) => classifyError(t) === "rate_limit") && realErrors.every((t) => classifyError(t) === "agent_error"), limitWordings.map((t) => `${classifyError(t)}`).join(","));

  let s = setupRouted("out-gemini", { ctl: { down: new Set(["gemini"]) } });
  longOutage("gemini");
  mk("O1", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  emit("Gemini out for a long time → Claude takes the work; no attempt burned, no failure recorded against Gemini", task("O1").status === "done" && task("O1").attemptCount === 1 && task("O1").executions.length === 1 && task("O1").executions[0].provider === "claude", `provider=${task("O1").executions[0]?.provider} attempts=${task("O1").attemptCount}`);

  s = setupRouted("out-claude", { ctl: { down: new Set(["claude"]) } });
  mk("O2", { classification: lead("CRITICAL") });
  const r = await runAll(s.cfg);
  const t = task("O2");
  emit("CRITICAL waits for Claude: outage → task re-queued, attempt refunded, run stops safely (no weaker model)", t.status === "ready" && t.attemptCount === 0 && !!t.notBefore && r.exitReason === "provider-outage" && !by(s.ctl, "Implementer").length, `status=${t.status} attempts=${t.attemptCount} exit=${r.exitReason}`);

  s = setupRouted("out-lead", { ctl: { down: new Set(["claude"]), behavior: { O3: "bad-test" } } });
  mk("O3", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  const t3 = task("O3");
  emit("Lead unavailable at the escalation point → mechanical escalation still applies (Gemini is not used a 3rd time), attempts not burned", t3.status === "ready" && t3.attemptCount === 2 && seqOf(s.ctl, "O3").join(",") === "gemini,gemini", `status=${t3.status} attempts=${t3.attemptCount} providers=${seqOf(s.ctl, "O3").join(",")}`);

  s = setupRouted("out-codex-takeover", { ctl: { down: new Set(["claude"]), behavior: { O4: "bad-test" } } });
  mk("O4", { classification: lead("CODEX_SPECIALIST") });
  await runAll(s.cfg);
  const t4 = task("O4");
  emit("Codex fails twice → Claude takeover is exclusive: a Claude outage waits instead of falling back to Gemini", t4.status === "ready" && t4.attemptCount === 2 && seqOf(s.ctl, "O4").join(",") === "codex,codex", `status=${t4.status} attempts=${t4.attemptCount} providers=${seqOf(s.ctl, "O4").join(",")}`);
});

await scenario("only REAL implementation failures escalate; no silent downgrade when Claude is not configured", async () => {
  // a verifier that cannot answer is not the implementer's failure: the attempt is spent, but Gemini is not escalated
  let s = setupRouted("infra-not-impl", { ctl: { testerSilent: new Set(["N1"]) } });
  mk("N1", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  let t = task("N1");
  const triage = by(s.ctl, "Lead Engineer", "N1").filter((c) => c.mode === "triage");
  emit("a tester that cannot produce a verdict is NOT counted as a Gemini implementation failure (no Claude escalation, no Lead triage)", t.status === "blocked" && t.attemptCount === 3 && seqOf(s.ctl, "N1").join(",") === "gemini,gemini,gemini" && t.executions.every((e) => e.outcome === "infra-error") && triage.length === 0, `providers=${seqOf(s.ctl, "N1").join(",")} executions=${t.executions.map((e) => `${e.provider}:${e.outcome}`).join(",")} triage=${triage.length}`);

  // HIGH/CRITICAL never fall back to Gemini/Codex — not even when Claude is disabled in config
  s = setupRouted("high-no-claude", { disable: ["claude"] });
  mk("N2", { classification: lead("HIGH") });
  await runAll(s.cfg);
  t = task("N2");
  emit("HIGH task with Claude not configured → BLOCKED (no-eligible-provider), never implemented by Gemini/Codex", t.status === "blocked" && t.blocker?.category === "no-eligible-provider" && by(s.ctl, "Implementer", "N2").length === 0, `status=${t.status} category=${t.blocker?.category} implementer calls=${by(s.ctl, "Implementer", "N2").length}`);

  // the Gemini ×2 escalation target missing → BLOCKED instead of a third Gemini attempt
  s = setupRouted("esc-no-claude", { disable: ["claude"], ctl: { behavior: { N3: "bad-test" } } });
  mk("N3", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  t = task("N3");
  emit("Gemini failed twice and Claude is not configured → BLOCKED, Gemini is not given a third attempt", t.status === "blocked" && t.blocker?.category === "no-eligible-provider" && seqOf(s.ctl, "N3").join(",") === "gemini,gemini", `status=${t.status} category=${t.blocker?.category} providers=${seqOf(s.ctl, "N3").join(",")}`);
});

await scenario("deterministic authority: the orchestrator decides, models only advise", async () => {
  const { cfg } = setupRouted("authority");
  const T = (over) => ({ id: "X1", title: "Add helper", acceptanceCriteria: ["returns a value"], allowedFiles: ["src/a.js", "test/a.test.js"], complexity: "standard", executions: [], ...over });
  const floorOf = (over) => minimumClass(cfg, T(over)).level;
  emit("risk floor: auth/security/migration/SQL paths → CRITICAL", ["src/lib/auth/session.ts", "supabase/migrations/001.sql", "src/security/guard.ts", "db/schema.sql"].every((f) => floorOf({ allowedFiles: [f] }) === "CRITICAL"), "paths probed");
  emit("risk floor: RLS / authorization wording in the task → CRITICAL", floorOf({ acceptanceCriteria: ["enforces row level security for the caller"] }) === "CRITICAL" && floorOf({ title: "Authorize the read-api caller" }) === "CRITICAL", "keywords probed");
  emit("risk floor: concurrency/architecture/contract/cross-module/sensitive → HIGH", floorOf({ acceptanceCriteria: ["is idempotent under concurrent calls"] }) === "HIGH" && floorOf({ allowedFiles: ["contracts/a.json"] }) === "HIGH" && floorOf({ allowedFiles: ["src/a/x.ts", "services/b/y.ts", "packages/c/z.ts"] }) === "HIGH" && floorOf({ complexity: "sensitive" }) === "HIGH", "signals probed");
  emit("an ordinary 3-file task (two source files + a test) is NOT mistaken for a cross-module change", floorOf({ allowedFiles: ["src/a.js", "src/b.js", "test/b.test.js"] }) === "LOW" && floorOf({ allowedFiles: ["src/app/a.ts", "src/app/b.ts", "src/app/a.test.ts", "docs/a.md"] }) === "LOW", "module = directory, not file name");
  const lowered = effectiveClass(cfg, T({ allowedFiles: ["src/lib/auth/session.ts"], classification: lead("LOW", "trivial") }));
  emit("the Lead cannot lower a class below the deterministic floor (LOW on an auth file → CRITICAL)", lowered.class === "CRITICAL" && /raised LOW → CRITICAL/.test(lowered.reasons.join(" ")), `${lowered.class}: ${lowered.reasons.at(-1)}`);
  const wide = effectiveClass(cfg, T({ allowedFiles: ["src/**"], classification: lead("CODEX_SPECIALIST") }));
  const risky = effectiveClass(cfg, T({ allowedFiles: ["src/lib/auth/a.ts"], classification: lead("CODEX_SPECIALIST") }));
  emit("CODEX_SPECIALIST is refused for wide scope or risky areas (the scarce quota stays for narrow mechanical work)", wide.class === "MEDIUM" && risky.class === "CRITICAL", `wide → ${wide.class}, risky → ${risky.class}`);
  const auto = effectiveClass(cfg, T({ title: "Fix eslint errors in the helper" }));
  const testsOnly = effectiveClass(cfg, T({ title: "Cover the helper", allowedFiles: ["test/a.test.js"] }));
  emit("deterministic Codex rule: a lint/type fix or a small test-only task routes to Codex without the Lead", auto.class === "CODEX_SPECIALIST" && testsOnly.class === "CODEX_SPECIALIST", `lint fix → ${auto.class}, tests only → ${testsOnly.class}`);

  // end to end: Lead says LOW, the floor says CRITICAL → Claude implements, and the whole pipeline still applies
  const s = setupRouted("floor-e2e", { ctl: { fn: { F1: "session" } } });
  mk("F1", { title: "Add session helper", allowedFiles: ["src/lib/auth/session.js", "test/auth/session.test.js"], acceptanceCriteria: ["session returns its argument"], classification: lead("LOW", "looks trivial") });
  await runAll(s.cfg);
  const routing = JSON.parse(fs.readFileSync(path.join(dirs.reports, "F1", "attempt-1", "routing.json"), "utf8"));
  emit("end to end: Lead said LOW, floor said CRITICAL → Claude implemented, and the reason is recorded", seqOf(s.ctl, "F1")[0] === "claude" && routing.class === "CRITICAL" && routing.floor === "CRITICAL" && task("F1").status === "done", `class=${routing.class} implementer=${seqOf(s.ctl, "F1")[0]}`);

  // a Lead TAKEOVER changes WHO implements — it cannot skip a single gate or reviewer
  const s2 = setupRouted("takeover", { ctl: { behavior: { G1: (a, p) => (p === "gemini" ? "bad-test" : "good") }, triage: () => ({ decision: "TAKEOVER", rootCause: "design problem", guidance: "TRIAGE-GUIDANCE: restructure" }) } });
  mk("G1", { classification: lead("MEDIUM") });
  await runAll(s2.cfg);
  const finalAttempt = task("G1").attemptCount;
  const gateLog = fs.existsSync(path.join(dirs.reports, "G1", `attempt-${finalAttempt}`, "gates", "gate-toy-test.log"));
  const lastImpl = s2.ctl.calls.map((c, i) => (c.role === "Implementer" && c.id === "G1" ? i : -1)).reduce((m, i) => Math.max(m, i), -1);
  const afterTakeover = s2.ctl.calls.slice(lastImpl + 1).filter((c) => c.id === "G1");
  const ranAll = ["Tester", "Reviewer", "Spec Guardian"].every((r) => afterTakeover.some((c) => c.role === r));
  emit("a Lead TAKEOVER cannot bypass gates, tester, reviewer or spec guardian (they still ran on the final attempt)", task("G1").status === "done" && !!task("G1").takeover && gateLog && ranAll && seqOf(s2.ctl, "G1").at(-1) === "claude", `takeover=${task("G1").takeover?.to} gates=${gateLog} independent checks=${ranAll}`);
});

await scenario("Gemini patch mode cannot bypass scope, gates or the guardian", async () => {
  // out-of-scope file in the patch: rejected as a whole, nothing applied, the provider is asked again
  let s = setupRouted("patch-scope", { ctl: { behavior: { P1: "out-of-scope-patch" } } });
  mk("P1", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  const tried = by(s.ctl, "Implementer", "P1").filter((c) => c.provider === "gemini");
  const readme = fs.existsSync(path.join(s.repo, "README.md")) && !/sneaky/.test(git(s.repo, ["show", "agents/integration:README.md"]).stdout);
  emit("a patch touching a file outside allowedFiles is rejected as a whole; the provider corrects it; nothing leaks", tried.length === 2 && /REMINDER/.test(tried[1].prompt) && /outside the task's allowedFiles/.test(tried[1].prompt) && task("P1").status === "done" && task("P1").attemptCount === 1 && readme, `gemini calls=${tried.length}, attempts=${task("P1").attemptCount}`);

  // no patch at all, three times: that is Gemini's failed attempt (it is NOT silently handed to Claude inside the attempt)
  s = setupRouted("patch-garbage", { ctl: { behavior: { P2: (a, p) => (p === "gemini" ? "garbage-patch" : "good") } } });
  mk("P2", { classification: lead("MEDIUM") });
  await runAll(s.cfg);
  const gem = by(s.ctl, "Implementer", "P2").filter((c) => c.provider === "gemini");
  emit("no usable patch after 3 tries = a FAILED Gemini attempt (counts towards the Claude escalation, no silent hand-over)", gem.length === 6 && task("P2").executions[0].provider === "gemini" && task("P2").executions[0].outcome === "failed" && seqOf(s.ctl, "P2").slice(-1)[0] === "claude", `gemini calls=${gem.length} (3 per attempt × 2), final=${seqOf(s.ctl, "P2").slice(-1)[0]}, status=${task("P2").status}`);

  // a failing test in a Gemini patch is stopped by the gate before any reviewer sees it
  s = setupRouted("patch-gate", { ctl: { behavior: { default: "bad-test" } } });
  mk("P3", { classification: lead("LOW") });
  await runAll(s.cfg);
  emit("quality gates run on Gemini patches (a failing test never reaches tester/reviewer/guardian)", task("P3").status === "blocked" && by(s.ctl, "Reviewer", "P3").length === 0 && by(s.ctl, "Spec Guardian", "P3").length === 0, `status=${task("P3").status}; reviewer calls=${by(s.ctl, "Reviewer", "P3").length}`);

  // unauthorized wave / invented plan paths / roadmap changes stay refused
  s = setupRouted("plan-guards", { ctl: { classes: { "W0-A-T01": "LOW" } } });
  s.cfg.auth = { ...AUTH, authorized: [] };
  let msg = "";
  try {
    await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  } catch (e) {
    msg = e.message;
  }
  emit("Wave/authorization gate still applies in front of Gemini+Lead planning", /not authorized/.test(msg) && by(s.ctl, "Planner").length === 0, msg.slice(0, 90));
});

await scenario("planner (Gemini) + Lead Engineer (Claude): plan review and classification", async () => {
  let s = setupRouted("plan-ok", { ctl: { classes: { "W0-A-T01": "LOW" } } });
  const r = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  const rec = JSON.parse(fs.readFileSync(path.join(dirs.queue, "proposed", `${r.planId}.json`), "utf8"));
  const plannerPrompt = by(s.ctl, "Planner")[0]?.prompt ?? "";
  emit("Planner uses Gemini (3.8); the Lead Engineer that reviews the plan is Claude", by(s.ctl, "Planner")[0]?.provider === "gemini" && by(s.ctl, "Lead Engineer")[0]?.provider === "claude" && rec.planner === "gemini" && rec.lead.provider === "claude", `planner=${rec.planner} lead=${rec.lead.provider}`);
  emit("Gemini planner is explicitly tool-free and must answer from the bounded repository map", /MUST NOT call any tool, command, shell, browser, resource, subagent or file operation/.test(plannerPrompt), "tool-free planner policy present");
  emit("the Lead's classification is stored on the task and previewed with the provider order", rec.proposal.tasks[0].classification?.proposed === "LOW" && rec.proposal.tasks[0].routingPreview.order[0] === "gemini" && /LOW/.test(fs.readFileSync(path.join(dirs.queue, "proposed", `${r.planId}.md`), "utf8")), JSON.stringify(rec.proposal.tasks[0].routingPreview));
  approvePlan(s.cfg, r.planId, { log: quiet });
  emit("approval carries the classification into the queue", task("W0-A-T01").classification?.proposed === "LOW", `task class ${task("W0-A-T01").classification?.proposed}`);

  s = setupRouted("plan-revise", { ctl: { leadPlan: (n) => (n === 1 ? { verdict: "REVISE", issues: ["criterion about TypeError is not covered by any task"] } : {}) } });
  const r2 = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  const planners = by(s.ctl, "Planner");
  emit("Lead REVISE → the planner runs once more with the Lead's issues, then the Lead re-reviews", planners.length === 2 && /Revision requested by the Lead Engineer/.test(planners[1].prompt) && /TypeError is not covered/.test(planners[1].prompt) && r2.lead.verdict === "OK", `planner runs=${planners.length}, final Lead verdict=${r2.lead.verdict}`);

  s = setupRouted("plan-revise-stuck", { ctl: { leadPlan: () => ({ verdict: "REVISE", issues: ["still wrong"] }) } });
  const r3 = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  let refused = "";
  try {
    approvePlan(s.cfg, r3.planId, { log: quiet });
  } catch (e) {
    refused = e.message;
  }
  let accepted = null;
  try {
    accepted = approvePlan(s.cfg, r3.planId, { log: quiet, acceptLeadIssues: true });
  } catch (e) {
    accepted = e.message;
  }
  emit("an unresolved Lead REVISE blocks approval unless a human accepts the issues explicitly", /asked for a revision/.test(refused) && accepted?.added === 1, `refused: ${refused.split("\n")[0].slice(0, 70)}`);

  s = setupRouted("plan-lead-down", { ctl: { down: new Set(["claude"]) } });
  const r4 = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  let refused4 = "";
  try {
    approvePlan(s.cfg, r4.planId, { log: quiet });
  } catch (e) {
    refused4 = e.message;
  }
  emit("Lead unavailable at planning time → plan is proposed but not approvable without --accept-lead-issues", r4.lead.skipped === true && /has not reviewed this plan/.test(refused4), refused4.slice(0, 80));

  s = setupRouted("plan-invented", { ctl: { plan: () => ({ ...DEFAULT_PLAN, tasks: [{ ...DEFAULT_PLAN.tasks[0], allowedFiles: ["services/ghost/api/v1/handler.ts", "src/math.js"] }] }) } });
  const r5 = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  let refused5 = "";
  try {
    approvePlan(s.cfg, r5.planId, { log: quiet });
  } catch (e) {
    refused5 = e.message;
  }
  emit("final authority is deterministic: a plan with an invented path is refused even though the Lead said OK", r5.lead.verdict === "OK" && r5.problems.some((p) => /invented path/.test(p)) && /plan has problems/.test(refused5), r5.problems[0]?.slice(0, 100));
});

await scenario("context budget: nothing gets the whole repo or the whole roadmap", async () => {
  const s = setupRouted("ctx", { bigRoadmap: true, orch: { limits: { ...loadConfig().orch.limits, contextFileChars: 60000 } } });
  mk("K1", { classification: lead("MEDIUM"), allowedFiles: ["src/math.js", "src/multiply.js", "test/multiply.test.js"] });
  await runAll(s.cfg);
  const roadmap = fs.readFileSync(path.join(s.repo, "docs", "architecture", "MIGRATION_ROADMAP.md"), "utf8");
  const maxPrompt = Math.max(...s.ctl.calls.filter((c) => c.id === "K1").map((c) => c.prompt.length));
  const leak = s.ctl.calls.filter((c) => c.id === "K1").map((c) => (c.prompt.match(/FILLER-UNRELATED-/g) ?? []).length);
  emit("the unrelated bulk of a large roadmap never reaches any model (roadmap is " + Math.round(roadmap.length / 1000) + " KB)", task("K1").status === "done" && Math.max(...leak) <= 6 && maxPrompt < 40_000, `largest prompt ${Math.round(maxPrompt / 1000)} KB; filler paragraphs in prompts: max ${Math.max(...leak)} of 160`);
  const gemImpl = by(s.ctl, "Implementer", "K1").find((c) => c.provider === "gemini");
  const gp = gemImpl?.prompt ?? "";
  const shows = /export function add/.test(gp);
  const readme = /seeded/.test(gp);
  const marked = /you may edit this file/.test(gp);
  emit("a model without tools gets exactly the files it may edit (and no other repository file)", !!gemImpl && shows && !readme && marked, `gemini implementer call=${!!gemImpl}; shows src/math.js=${shows}; README content leaked=${readme}; edit marker=${marked}`);
  const guard = by(s.ctl, "Spec Guardian", "K1")[0];
  const rev = by(s.ctl, "Reviewer", "K1")[0];
  emit("the spec guardian gets the largest spec slice, the reviewer a small one, both only the relevant part", guard.prompt.length > rev.prompt.length && /W0-A/.test(guard.prompt), `guardian prompt ${Math.round(guard.prompt.length / 1000)} KB, reviewer prompt ${Math.round(rev.prompt.length / 1000)} KB`);

  // excerpt selection itself
  const blocks = Array.from({ length: 40 }, (_, i) => `### Slice W7-${String.fromCharCode(65 + (i % 8))} part ${i}\n\nDetails about slice W7-${String.fromCharCode(65 + (i % 8))} number ${i}: ${"filler ".repeat(120)}`);
  const text = `## M20. Wave 7\n\nIntro of the wave.\n\n${blocks.join("\n\n")}\n\n**Wave 7 exit gate:** everything green.`;
  const ex = excerptFor({ title: "Do the W7-C thing", slice: "W7-C", acceptanceCriteria: ["slice w7-c is complete"] }, text, 6000);
  const countC = (ex.match(/Slice W7-C/g) ?? []).length;
  const countA = (ex.match(/Slice W7-A/g) ?? []).length;
  emit("excerpt: respects the budget, keeps the intro, prefers the task's own slice over the others", ex.length <= 6200 && /Intro of the wave/.test(ex) && countC > countA && /omitted/.test(ex), `${ex.length} of ${text.length} chars; W7-C blocks ${countC} vs W7-A blocks ${countA}`);

  // too large to show a provider without tools → it goes to a tool-using one
  const s2 = setupRouted("ctx-large", { orch: { limits: { ...loadConfig().orch.limits, contextFileChars: 20 } } });
  mk("K2", { classification: lead("MEDIUM"), allowedFiles: ["src/math.js", "src/multiply.js", "test/multiply.test.js"] });
  await runAll(s2.cfg);
  emit("a file too large to show a provider without tools sends the task to a tool-using provider (Claude)", seqOf(s2.ctl, "K2")[0] === "claude" && task("K2").status === "done", `first implementer=${seqOf(s2.ctl, "K2")[0]}`);
});

await scenario("patch engine: exact, all-or-nothing, confined", async () => {
  const dir = path.join(ROOT, "patch-slot");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "a.js"), "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n");
  fs.writeFileSync(path.join(dir, "src", "crlf.js"), "one\r\ntwo\r\nthree\r\n");
  fs.writeFileSync(path.join(dir, "src", "dup.js"), "x\nx\n");
  const A = ["src/**", "test/**"];
  const run = (text, opts = {}) => {
    const px = extractPatch(text);
    return px.ok ? applyPatch(dir, px.ops, { allowed: A, ...opts }) : { ok: false, errors: [px.error] };
  };
  const wrap = (body) => `blah\nAO_PATCH_BEGIN\n${body}\nAO_PATCH_END\nmore`;
  let r = run(wrap("FILE src/a.js\n<<<<<<< SEARCH\nexport const b = 2;\n=======\nexport const b = 20;\n>>>>>>> REPLACE\nNEWFILE src/n.js\n<<<<<<< CONTENT\nexport const n = 1;\n>>>>>>> END\nDELETE src/dup.js"));
  emit("search/replace, new file and delete are applied", r.ok && fs.readFileSync(path.join(dir, "src", "a.js"), "utf8").includes("b = 20") && fs.existsSync(path.join(dir, "src", "n.js")) && !fs.existsSync(path.join(dir, "src", "dup.js")), JSON.stringify(r.applied?.map((x) => x.action)));
  fs.writeFileSync(path.join(dir, "src", "dup.js"), "x\nx\n");
  r = run(wrap("FILE src/a.js\n<<<<<<< SEARCH\nexport const c = 3;\n=======\nexport const c = 30;\n>>>>>>> REPLACE\nFILE src/dup.js\n<<<<<<< SEARCH\nx\n=======\ny\n>>>>>>> REPLACE"));
  emit("all-or-nothing: one invalid block (ambiguous search) → NOTHING is written, not even the valid block", !r.ok && /more than once/.test(r.errors.join()) && fs.readFileSync(path.join(dir, "src", "a.js"), "utf8").includes("c = 3;") && !fs.readFileSync(path.join(dir, "src", "a.js"), "utf8").includes("c = 30"), r.errors?.[0]?.slice(0, 90));
  r = run(wrap("FILE src/a.js\n<<<<<<< SEARCH\nexport const zzz = 9;\n=======\nx\n>>>>>>> REPLACE"));
  emit("a SEARCH text that is not in the file is rejected", !r.ok && /not found/.test(r.errors.join()), r.errors?.[0]?.slice(0, 80));
  r = run(wrap("FILE src/a.js\n<<<<<<< SEARCH\nexport const a = 1;   \n=======\nexport const a = 10;\n>>>>>>> REPLACE"));
  emit("trailing-whitespace differences are tolerated (unique line match)", r.ok && fs.readFileSync(path.join(dir, "src", "a.js"), "utf8").includes("a = 10"), "fuzzy line match");
  r = run(wrap("FILE src/crlf.js\n<<<<<<< SEARCH\ntwo\n=======\nTWO\n>>>>>>> REPLACE"));
  emit("a CRLF file keeps its line endings", r.ok && fs.readFileSync(path.join(dir, "src", "crlf.js"), "utf8") === "one\r\nTWO\r\nthree\r\n", "CRLF preserved");
  const evil = [["../escape.js", "path traversal"], ["/etc/passwd", "absolute"], ["src/../../x.js", "traversal"], [".git/config", ".git"], ["src/.git/hooks/x", ".git segment"], ["C:/x.js", "drive letter"], ["README.md", "outside allowedFiles"], [".env", "outside allowedFiles"], ["package.json", "outside allowedFiles"]];
  const results = evil.map(([p]) => run(wrap(`NEWFILE ${p}\n<<<<<<< CONTENT\nx\n>>>>>>> END`)));
  emit("paths: traversal, absolute, drive letters, .git, .env, package.json and anything outside allowedFiles are rejected", results.every((x) => !x.ok) && !fs.existsSync(path.join(ROOT, "escape.js")), `${results.filter((x) => !x.ok).length}/${evil.length} rejected`);
  r = run(wrap("NEWFILE src/mod.js\n<<<<<<< CONTENT\nx\n>>>>>>> END"), { accept: (p) => /\.test\./.test(p) });
  emit("role confinement: a tester patch may only create test files", !r.ok && /not permitted for this role/.test(r.errors.join()), r.errors?.[0]?.slice(0, 80));
  const px = extractPatch("```\nAO_PATCH_BEGIN\n```text\nFILE src/a.js\n<<<<<<< SEARCH\nexport const a = 10;\n=======\nexport const a = 11;\n>>>>>>> REPLACE\n```\nAO_PATCH_END\n```");
  emit("a code fence around the patch contents is tolerated; an unterminated block is a clear error", px.ok && px.ops.length === 1 && !extractPatch("AO_PATCH_BEGIN\nFILE x\n<<<<<<< SEARCH\na\nAO_PATCH_END").ok, "fence stripped");
});

await scenario("usage accounting + forecast", async () => {
  const s = setupRouted("usage", { ctl: { classes: {} } });
  mk("Q1", { classification: lead("MEDIUM") });
  mk("Q2", { title: "Add session helper", classification: lead("HIGH"), allowedFiles: ["src/lib/auth/session.js", "test/auth/session.test.js"], acceptanceCriteria: ["session returns its argument"], dependencies: ["Q1"] });
  s.ctl.fn.Q2 = "session"; // its own feature, so the second task really changes something
  const u0 = readUsage();
  await runAll(s.cfg);
  const u = readUsage();
  emit("every provider call is accounted per provider and role (provider.call events)", u0.total === 0 && u.total >= 8 && u.byProvider.gemini?.ok > 0 && u.byProvider.claude?.ok > 0, `ok calls: ${Object.entries(u.byProvider).map(([k, v]) => `${k} ${v.ok}`).join(", ")}`);
  const f = forecastUsage(s.cfg, DEFAULT_MIX);
  const h = forecastUsage(s.cfg, SECURITY_HEAVY_MIX);
  emit("usage forecast: Codex stays a minority specialist; Gemini and Claude carry the work", f.codex <= 15 && h.codex <= 15 && f.claude + f.gemini + f.codex >= 98, `balanced mix: claude ${f.claude}% / gemini ${f.gemini}% / codex ${f.codex}% · security-heavy: claude ${h.claude}% / gemini ${h.gemini}% / codex ${h.codex}%`);
  const order = providerOrder(s.cfg, "reviewer", { avoid: "gemini" });
  emit("reviewer order when Gemini implemented: Claude, then Codex, Gemini itself only as the DEGRADED last resort", order.join(",") === "claude,codex,gemini", order.join(" → "));
});

/* ------------------------------------------------------------------ sandbox authority ----- */

await scenario("sandbox authority: no push path from an agent slot", async () => {
  const dk = await import("./lib/docker.mjs");
  const wl = await import("./lib/worktrees.mjs");
  const { remoteSync } = await import("./lib/proc.mjs");
  if (!dk.dockerAvailable()) return emit("sandbox available for the authority checks", false, "docker daemon not reachable");
  seq++;
  const repo = makeToy(ROOT, `rt-${seq}-authority`);
  process.env.AO_REPO = repo;
  wipeRuntime();
  const base = loadConfig();
  const cfg = loadConfig({ gates: TOY_GATES, auth: AUTH, orch: { sandbox: { ...base.orch.sandbox, mode: "docker", requireSandbox: true }, target: { ...base.orch.target, slotPrefix: "selftest-auth-" } } });
  dk.configureRemote(cfg);
  wl.resolveBase(cfg);
  wl.ensureIntegration(cfg);
  const slot = wl.ensureSlot(cfg, 1, { log: quiet });
  wl.prepareSlot(cfg, slot, { id: "authority" });
  const remotes = remoteSync(slot, ["git", "remote", "-v"]).stdout.toString().trim();
  const push = remoteSync(slot, ["git", "push", "origin", "HEAD"]);
  const pushUrl = remoteSync(slot, ["git", "push", "https://127.0.0.1:9/nowhere.git", "HEAD"]);
  emit("an agent slot has no remote; `git push` (named remote or URL) cannot succeed — inside the sandbox it has nowhere to go", remotes === "" && push.status !== 0 && pushUrl.status !== 0, `remotes: "${remotes || "none"}"; push exit ${push.status}/${pushUrl.status}`);
  const env = remoteSync(slot, ["sh", "-c", "env | grep -iE 'token|secret|api[_-]?key|password|supabase|database_url' | head -3"]).stdout.toString().trim();
  emit("no credential-looking variable exists in the agent's environment", env === "", env || "clean");
  wl.releaseSlot(cfg, slot);
  remoteSync("/slots", ["rm", "-rf", slot]);
  dk.configureRemote(base);
});

/* ------------------------------------------------------------------ real providers --------- */

if (REAL) {
  await scenario("REAL Gemini 3.8 patch mode inside a sandbox slot", async () => {
    const dk = await import("./lib/docker.mjs");
    const wl = await import("./lib/worktrees.mjs");
    const { runRole } = await import("./lib/dispatch.mjs");
    const { runGates } = await import("./lib/gates.mjs");
    const { buildFileContext } = await import("./lib/context.mjs");
    const { buildPrompt, taskVars } = await import("./lib/roles.mjs");
    const { PATCH_FORMAT_HELP } = await import("./lib/patch.mjs");
    const { pinnedModel } = await import("./lib/providers.mjs");
    seq++;
    const repo = makeToy(ROOT, `rt-${seq}-realpatch`);
    process.env.AO_REPO = repo;
    wipeRuntime();
    const base = loadConfig();
    const cfg = loadConfig({ gates: TOY_GATES, auth: AUTH, orch: { sandbox: { ...base.orch.sandbox, mode: "docker", requireSandbox: true }, target: { ...base.orch.target, slotPrefix: "selftest-real-" } } });
    dk.configureRemote(cfg);
    wl.resolveBase(cfg);
    wl.ensureIntegration(cfg);
    const slot = wl.ensureSlot(cfg, 1, { log: quiet });
    const t = addTask({
      id: "RG1",
      wave: 0,
      slice: "W0-A",
      title: "Add multiply helper",
      description: "Add multiply(a, b) to src/math.js: it returns the product of two numbers and throws a TypeError when either argument is not a finite number. Add unit tests in test/math.test.js.",
      dependencies: [],
      allowedFiles: ["src/math.js", "test/math.test.js"],
      acceptanceCriteria: ["multiply returns the product of two numbers", "multiply throws a TypeError for non-numbers", "unit tests cover both"],
    });
    const prep = wl.prepareSlot(cfg, slot, t);
    const ctxFiles = buildFileContext(cfg, slot, t);
    const res = await runRole(cfg, "implementer", {
      cwd: slot,
      prompt: (p, { patchMode }) => buildPrompt(patchMode ? "implementer-patch" : "implementer", taskVars(t, { maxAttempts: 3, specExcerpt: "W0-A adds multiply(a, b) to src/math.js; nothing else.", feedback: "", fileContext: ctxFiles.text, patchFormat: PATCH_FORMAT_HELP, previousPatch: "", contextHints: "" })),
      mode: "write",
      timeoutMs: 15 * 60_000,
      logDir: path.join(ROOT, "real-patch"),
      tag: { task: t.id },
      order: ["gemini"],
      modelHint: "standard",
      stickyProvider: true,
      patch: { allowed: t.allowedFiles },
      resultSchema: { type: "object", required: ["status"], properties: { status: { enum: ["done", "blocked"] } } },
    });
    const applied = res.patch?.applied?.map((x) => `${x.action} ${x.path}`) ?? [];
    emit(`REAL ${pinnedModel(cfg, "gemini", "standard")} answers in patch mode; the orchestrator applies it inside the sandbox slot`, res.ok && res.provider === "gemini" && applied.length >= 1, `${res.provider}: ${applied.join(", ") || res.error?.slice(0, 120)}`);
    if (res.ok) {
      const gates = await runGates(cfg, { cwd: slot, ids: ["toy-test"], changed: applied.map((a) => a.split(" ")[1]), baseSha: prep.base, logDir: path.join(ROOT, "real-patch-gates") });
      const src = git(slot, ["diff", prep.base, "--", "src/math.js"]).stdout;
      emit("REAL patch-mode result is correct: multiply added to src/math.js and the toy suite passes inside the sandbox", gates.ok && /multiply/.test(src), gates.ok ? "npm test PASS in the container" : gates.failed?.tail?.slice(0, 160));
    }
    wl.releaseSlot(cfg, slot);
    dk.configureRemote(base);
  });
}

say("routing scenarios finished");
