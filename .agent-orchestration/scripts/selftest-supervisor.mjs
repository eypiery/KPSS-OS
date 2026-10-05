// Third isolated self-test child: the continuous autonomous supervisor. Runs INSIDE the throw-away environment of
// `agents:selftest` (AO_RUNTIME_DIR / AO_SELFTEST_ROOT / AO_WORKTREE_ROOT point at a temp directory) against a toy
// repository. The real orchestrator pipeline (plan → approve → runner → gates → commit) runs with mock providers; time
// (back-off) is virtual. `--real` adds one real-provider discovery dry run (Gemini proposer + Claude Lead) on the toy repo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./lib/config.mjs";
import { dirs } from "./lib/paths.mjs";
import { git } from "./lib/proc.mjs";
import { writeJsonAtomic, readJson } from "./lib/store.mjs";
import { addTask, listTasks, loadTask, transition, taskLock } from "./lib/tasks.mjs";
import { planWave, approvePlan, findAuthorization } from "./lib/plan.mjs";
import { analyze, assertWaveTransition, nextCanonicalWave } from "./lib/waves.mjs";
import { integrationTip, integrationRef, resolveBase, ensureIntegration } from "./lib/worktrees.mjs";
import { agentEnv } from "./lib/env.mjs";
import { autopilotStatus, renderAutopilotStatus } from "./lib/report.mjs";
import { disposeConversations } from "./lib/providers.mjs";
import * as C from "./lib/continuous.mjs";
import * as D from "./lib/discovery.mjs";
import { runSupervisor } from "./lib/supervisor.mjs";
import { startRunner } from "./lib/runner.mjs";
import { makeToy, TOY_GATES } from "./selftest.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.AO_SELFTEST_ROOT;
const REAL = process.argv.includes("--real");
const emit = (name, pass, detail = "") => console.log(`@@RESULT ${JSON.stringify({ name: `[supervisor] ${name}`, pass: !!pass, detail: String(detail).slice(0, 300) })}`);
const say = (m) => console.log(m);
const quiet = () => {};
const LOG = process.env.AO_TEST_LOG ? say : quiet;

const POLICY = { enabled: true, grantedBy: "project-owner", maxSlicesPerSession: 5, maxTasksPerSlice: 4, allowWaveTransition: true, maxWaveTransitionsPerSession: 1 };
const AUTH = { version: 1, mode: "explicit", authorized: [], continuous: POLICY };

const ROADMAP = `# Toy roadmap

## M7. Target Dependency Graph

\`\`\`mermaid
flowchart TD
    W0["Wave 0 — Toy baseline"] --> W1["Wave 1 — Toy follow-up"]
    W1 --> W2["Wave 2 — Toy later"]
\`\`\`

## M8. Migration State Machine

n/a

## M10. Wave 0 — Toy baseline

- W0-A adds \`multiply(a, b)\` to \`src/math.js\`: it returns the product of two numbers.
- W0-B adds \`subtract(a, b)\` in \`src/subtract.js\`: it returns the difference of two numbers.
- Every new function must have unit tests in \`test/\`.

**Wave 0 exit gate:** all W0 tasks done and the test suite green.

## M11. Wave 1 — Toy follow-up

- W1-A adds \`divide(a, b)\` in \`src/divide.js\`: it returns the quotient of two numbers.

## M12. Wave 2 — Toy later

- W2-A adds \`negate(a)\` in \`src/negate.js\`.
`;

const Q_B = "W0-B adds subtract(a, b) in src/subtract.js: it returns the difference of two numbers.";
const Q_W1 = "W1-A adds divide(a, b) in src/divide.js: it returns the quotient of two numbers.";
const FEATURES = {
  "W0-B": { fn: "subtract", src: "src/subtract.js", test: "test/subtract.test.js", code: "export function subtract(a, b) {\n  return a - b;\n}\n", body: "assert.equal(subtract(5, 3), 2);" },
  "W1-A": { fn: "divide", src: "src/divide.js", test: "test/divide.test.js", code: "export function divide(a, b) {\n  return a / b;\n}\n", body: "assert.equal(divide(6, 3), 2);" },
};

const gitc = (repo, ...a) => git(repo, ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a]);

/** A toy repo whose W0-A evidence is REAL (multiply + its test committed) — a real Lead checks the code, not just the subject. */
function supToy(name) {
  const repo = makeToy(ROOT, name);
  fs.writeFileSync(path.join(repo, "docs", "architecture", "MIGRATION_ROADMAP.md"), ROADMAP);
  gitc(repo, "commit", "-qam", "docs: supervisor toy roadmap");
  fs.writeFileSync(path.join(repo, "src", "math.js"), "export function add(a, b) {\n  return a + b;\n}\n\nexport function multiply(a, b) {\n  return a * b;\n}\n");
  fs.writeFileSync(path.join(repo, "test", "math.test.js"), 'import test from "node:test";\nimport assert from "node:assert/strict";\nimport { add, multiply } from "../src/math.js";\ntest("add", () => assert.equal(add(2, 3), 5));\ntest("multiply", () => assert.equal(multiply(3, 4), 12));\n');
  gitc(repo, "commit", "-qam", "feat(toy): W0-A multiply(a, b) in src/math.js with a unit test");
  return repo;
}

function wipeRuntime() {
  for (const d of [dirs.state, dirs.queue, dirs.reports, dirs.logs, dirs.locks]) {
    fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(d, { recursive: true });
  }
}

const block = (o) => `done.\nAO_RESULT_BEGIN\n${JSON.stringify(o)}\nAO_RESULT_END`;

const sliceOf = (prompt) => (prompt.match(/Slice: (W\d+-[A-Z])/) ?? [])[1] ?? (prompt.match(/MUST be \*\*(W\d+-[A-Z])\*\*/) ?? [])[1];

export function proposal(id, wave, over = {}) {
  return {
    verdict: "PROPOSE",
    summary: `next is ${id}`,
    coverage: [{ requirement: "W0-A multiply", status: "COMPLETE", evidence: "W0-A seed" }],
    slice: {
      id,
      wave,
      title: `${FEATURES[id]?.fn ?? "feature"} helper`,
      scope: `Add the ${FEATURES[id]?.fn ?? "feature"} helper exactly as the roadmap line states, with unit tests; nothing else.`,
      rationale: "first missing piece",
      acceptanceCriteria: [`${FEATURES[id]?.fn ?? "feature"} is exported and unit-tested`],
      excluded: ["any other function", "README / tooling changes"],
      roadmapEvidence: [id === "W1-A" ? Q_W1 : Q_B],
      sourceDocs: ["docs/architecture/MIGRATION_ROADMAP.md"],
      maxTasks: 2,
      requires: { productionDeploy: false, productionDatabase: false, productionCredential: false, externalCertification: false, secret: false, humanDecision: false },
      ...over,
    },
  };
}

/** Mock transport for every provider: discovery, Lead slice review, planner, Lead plan review/triage, implementer, tester, reviewer, guardian. */
function makeMock(ctl) {
  return async ({ prompt, cwd, provider }) => {
    if (ctl.down.has(provider)) throw Object.assign(new Error("429 rate limit exceeded"), { kind: "rate_limit" });
    const role = (prompt.match(/^# Role: (.+)$/m) ?? [])[1] ?? "?";
    const id = (prompt.match(/[Tt]ask `([^`]+)`/) ?? [])[1];
    const mode = /Mode: NEXT-SLICE DISCOVERY/.test(prompt) ? "discovery" : /Mode: NEXT-SLICE REVIEW/.test(prompt) ? "slice-review" : /Mode: PLAN REVIEW/.test(prompt) ? "plan-review" : role === "Lead Engineer" ? "triage" : null;
    ctl.calls.push({ role, id, provider, mode, prompt });
    if (mode === "discovery") {
      const n = ctl.calls.filter((c) => c.mode === "discovery").length;
      return block(ctl.discovery ? ctl.discovery(n, prompt) : proposal(sliceOf(prompt), Number((prompt.match(/its wave \*\*(\d+)\*\*/) ?? [])[1] ?? 0)));
    }
    if (mode === "slice-review") {
      const n = ctl.calls.filter((c) => c.mode === "slice-review").length;
      return block(ctl.leadSlice ? ctl.leadSlice(n, prompt) : { verdict: "ACCEPT", summary: "right next step", issues: [] });
    }
    if (mode === "plan-review") {
      const ids = [...prompt.matchAll(/"id":\s*"([^"]+)"/g)].map((m) => m[1]);
      return block({ verdict: "OK", summary: "sound", issues: [], tasks: ids.map((x) => ({ id: x, class: "HIGH", reason: "mock" })) });
    }
    if (mode === "triage") return block({ rootCause: "x", decision: "RETRY_SAME", guidance: "retry", approach: "same" });
    if (role === "Planner") {
      const slice = sliceOf(prompt);
      const f = FEATURES[slice];
      const wave = Number(slice.match(/^W(\d+)/)[1]);
      const tasks = [{ id: `${slice}-T01`, title: `Add ${f.fn}`, description: `Add ${f.fn} with a unit test.`, dependencies: [], complexity: "standard", gateProfile: "code", allowedFiles: [f.src, f.test], acceptanceCriteria: [`${f.fn} works`] }];
      if (ctl.twoTasks) tasks.push({ id: `${slice}-T02`, title: `Document ${f.fn}`, description: "second independent task", dependencies: [], complexity: "standard", gateProfile: "code", allowedFiles: [`docs/${f.fn}.md`], acceptanceCriteria: ["documented"] });
      return block({ wave, slice, summary: "mock plan", openQuestions: [], tasks });
    }
    if (role === "Implementer") {
      ctl.onImplement?.(id);
      const slice = id.replace(/-T\d+$/, "");
      const f = FEATURES[slice];
      if (/-T02$/.test(id)) {
        fs.mkdirSync(path.join(cwd, "docs"), { recursive: true });
        fs.writeFileSync(path.join(cwd, "docs", `${f.fn}.md`), `# ${f.fn}\n`);
        return block({ status: "done", summary: "documented", filesChanged: [`docs/${f.fn}.md`] });
      }
      for (const rel of [f.src, f.test]) fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, f.src), f.code);
      fs.writeFileSync(path.join(cwd, f.test), `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { ${f.fn} } from "../${f.src}";\ntest("${f.fn}", () => { ${f.body} });\n`);
      return block({ status: "done", summary: `implemented ${f.fn}`, filesChanged: [f.src, f.test] });
    }
    if (role === "Tester") return block({ status: "pass", summary: "criteria covered", testsAdded: [], commandsRun: ["node --test"], failures: [] });
    if (role === "Reviewer") return block({ verdict: "APPROVE", summary: "ok", findings: [] });
    if (role === "Spec Guardian") {
      const criteria = [...(prompt.match(/### Acceptance criteria[^\n]*\n((?:- .*\n?)+)/) ?? [, ""])[1].matchAll(/^- (.+)$/gm)].map((m) => m[1]);
      return block({ verdict: "ACCEPT", summary: "x", criteria: criteria.map((c) => ({ criterion: c, met: true, evidence: "src" })), outOfScope: [], mdDeviations: [] });
    }
    throw new Error(`mock: unknown role ${role} / mode ${mode}`);
  };
}

let seq = 0;
function setup(name, { ctl = {}, cont = {}, policy = {}, orch = {} } = {}) {
  seq++;
  const repo = supToy(`sup-${seq}-${name}`);
  process.env.AO_REPO = repo;
  process.env.AO_WORKTREE_ROOT = path.join(ROOT, `wt-sup-${seq}`);
  wipeRuntime();
  const full = { calls: [], down: new Set(), ...ctl };
  const base = loadConfig();
  const cfg = loadConfig({
    gates: TOY_GATES,
    auth: { ...AUTH, continuous: { ...POLICY, ...policy } },
    orch: {
      providers: { claude: { enabled: true, transport: "mock" }, codex: { enabled: true, transport: "mock" } },
      concurrency: { implementers: 1, verifiers: 1 },
      night: { ...base.orch.night, pollSeconds: 1, maxWallClockHours: 1, stopOnConsecutiveBlocked: 99, stopOnConsecutiveProviderOutages: 1 },
      timeouts: { ...base.orch.timeouts, gracefulStopMinutes: 1 },
      sandbox: { mode: "none", requireSandbox: false },
      // the harness has no Gemini (claude/codex mocks only): the production independent-proposer rule is covered by its own scenario
      continuous: { ...(base.orch.continuous ?? {}), napSeconds: 5, independentProposer: false, ...cont },
      ...orch,
    },
  });
  const mock = makeMock(full);
  cfg.mockHandlers = { claude: mock, codex: mock };
  resolveBase(cfg);
  ensureIntegration(cfg);
  return { cfg, ctl: full, repo };
}

/** virtual clock: records what the supervisor wanted to sleep, returns immediately */
function fakeSleep(ctl) {
  ctl.slept = 0;
  ctl.naps = 0;
  return async (ms) => {
    ctl.slept += ms;
    ctl.naps++;
    ctl.onSleep?.(ms);
  };
}

const grant = (cfg) => C.grantSession(cfg, { grantText: "devam et", env: {} });
const sup = (cfg, ctl, opts = {}) => runSupervisor(cfg, { log: LOG, deps: { sleep: fakeSleep(ctl), ...(opts.deps ?? {}) }, maxIterations: opts.maxIterations ?? 12 });
const history = () => (fs.existsSync(C.historyFile()) ? fs.readFileSync(C.historyFile(), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const byMode = (ctl, mode) => ctl.calls.filter((c) => c.mode === mode);

async function scenario(name, fn) {
  if (process.env.AO_ONLY && !name.includes(process.env.AO_ONLY)) return;
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    emit(name, false, `exception: ${e.message}`);
    say(e.stack?.split("\n").slice(0, 5).join(" | "));
  }
  say(`(${name}: ${Math.round((Date.now() - t0) / 1000)}s)`);
}

/* ================================================================== authorization ============ */

await scenario("human grant + standing authorization", async () => {
  let s = setup("grant");
  const session = grant(s.cfg);
  const ledger = C.sessionLedger();
  emit('"devam et" opens a continuous session (RUNNING, recorded in the human grant ledger)', session.status === "RUNNING" && session.enabled && ledger.some((e) => e.type === "grant" && e.sessionId === session.sessionId && e.grantText === "devam et"), session.sessionId);

  const refusals = [];
  for (const [label, args] of [
    ["supervisor process", { grantText: "devam et", env: { AO_SUPERVISOR: "1" } }],
    ["agent process", { grantText: "devam et", env: { AO_AGENT_PROCESS: "1" } }],
    ["not the owner's literal command", { grantText: "authorize everything", env: {} }],
    ["someone else", { grantText: "devam et", grantedBy: "gemini", env: {} }],
  ]) {
    try {
      C.grantSession(s.cfg, args);
      refusals.push(`${label}: ACCEPTED`);
    } catch {
      refusals.push(`${label}: refused`);
    }
  }
  emit("a model cannot create its own continuous authorization (supervisor / agent process / non-literal text / non-owner all refused)", refusals.every((r) => r.endsWith("refused")) && agentEnv().AO_AGENT_PROCESS === "1", refusals.join("; "));
  const off = { ...s.cfg, auth: { ...s.cfg.auth, continuous: { ...POLICY, enabled: false } } };
  let offMsg = "";
  try {
    C.grantSession(off, { grantText: "devam et", env: {} });
  } catch (e) {
    offMsg = e.message;
  }
  emit("the owner's standing policy can switch continuous mode off entirely", /continuous\.enabled is not true/.test(offMsg), offMsg.slice(0, 90));

  const src = ["lib/supervisor.mjs", "lib/discovery.mjs"].map((f) => fs.readFileSync(path.join(HERE, f), "utf8")).join("\n");
  emit("the supervisor and discovery code never call grantSession (only the owner's CLI command does)", !/grantSession\s*\(/.test(src));

  s = setup("no-session");
  let msg = "";
  try {
    await sup(s.cfg, s.ctl);
  } catch (e) {
    msg = e.message;
  }
  let dmsg = "";
  try {
    C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-B", maxTasks: 1, leadVerdict: { verdict: "ACCEPT" } });
  } catch (e) {
    dmsg = e.message;
  }
  emit("without a human-granted session nothing can be auto-authorized (supervisor refuses to start; derivation refused)", /no active human-granted/.test(msg) && /no active human-granted/.test(dmsg), `${msg.slice(0, 60)} | ${dmsg.slice(0, 60)}`);

  s = setup("paused-derived");
  grant(s.cfg);
  const d = C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-B", title: "x", scope: "x", maxTasks: 1, sourceDocs: [], acceptanceCriteria: ["x"], roadmapEvidence: [Q_B], leadVerdict: { verdict: "ACCEPT" }, derivedBy: { proposer: "gemini", leadEngineer: "claude" } });
  const visibleWhileRunning = !!findAuthorization(s.cfg, 0, "W0-B");
  C.pauseSession("test");
  const visibleWhilePaused = !!findAuthorization(s.cfg, 0, "W0-B");
  emit("a derived slice authorization is bound to its parent human session and stops authorizing when the session is paused", d.parentContinuousSessionId === C.readSession().sessionId && /^continuous-session:/.test(d.approvedBy) && visibleWhileRunning && !visibleWhilePaused, `parent=${d.parentContinuousSessionId} running=${visibleWhileRunning} paused=${visibleWhilePaused}`);
  grant(s.cfg);
  let dup = "";
  try {
    C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-B", maxTasks: 1, leadVerdict: { verdict: "ACCEPT" } });
  } catch (e) {
    dup = e.message;
  }
  let big = "";
  try {
    C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-C", maxTasks: 99, leadVerdict: { verdict: "ACCEPT" } });
  } catch (e) {
    big = e.message;
  }
  emit("the deterministic orchestrator has the final say: duplicate slice and over-policy size are refused even with a Lead ACCEPT", /duplicate slice/.test(dup) && /outside the standing policy/.test(big), `${dup.slice(0, 50)} | ${big.slice(0, 50)}`);
});

/* ================================================================== discovery rules ========== */

await scenario("next-slice discovery rules (deterministic)", async () => {
  const s = setup("rules");
  const tip = integrationTip(s.cfg);
  const analysis = analyze(s.cfg, tip);
  const ev = D.gatherEvidence(s.cfg, tip, 0);
  const id = D.expectedNextSliceId(0, ev, []);
  emit("the next slice id is computed from commit evidence (W0-A done → W0-B), never chosen by a model", ev.map((x) => x.slice).join(",") === "W0-A" && id === "W0-B", `evidence=${ev.map((x) => x.slice)} next=${id}`);
  emit("commit evidence + existing authorizations prevent a duplicate id", D.expectedNextSliceId(0, ev, [{ wave: 0, slice: "W0-B" }]) === "W0-C");
  const sec = analysis.sections.find((x) => x.wave === 0).text;
  const v = (p) => D.validateProposal(s.cfg, { proposal: p, wave: 0, expectedId: "W0-B", sectionText: sec, ref: tip, policy: POLICY });
  emit("a valid proposal grounded in the roadmap passes the mechanical check", v(proposal("W0-B", 0)).problems.length === 0 && !v(proposal("W0-B", 0)).hardBlock);
  const invented = v(proposal("W0-B", 0, { roadmapEvidence: ["W0-B adds a blockchain ledger with AI-generated tokens."] }));
  const wrongId = v(proposal("W0-Z", 0));
  const wrongWave = v({ ...proposal("W0-B", 0), slice: { ...proposal("W0-B", 0).slice, wave: 2 } });
  const missingDoc = v(proposal("W0-B", 0, { sourceDocs: ["docs/architecture/MIGRATION_ROADMAP.md", "docs/does-not-exist.md"] }));
  emit("an unsupported slice cannot be produced (invented roadmap quote / wrong id / skipped wave / missing source doc)", invented.problems.some((p) => /unsupported slice/.test(p)) && wrongId.problems.some((p) => /must be W0-B/.test(p)) && wrongWave.problems.some((p) => /never skipped/.test(p)) && missingDoc.problems.some((p) => /does not exist/.test(p)));
  const prod = v(proposal("W0-B", 0, { scope: "Deploy the subtract helper to production and migrate the production database afterwards." }));
  const negated = D.hardBlockScan(["Add subtract locally; no production deploy, no production database, without any production credential.", "Excluded: deploying the read model to production."]);
  const spaced = D.hardBlockScan(["Deploy the subtract helper to production right after adding it."]);
  const flagged = v(proposal("W0-B", 0, { requires: { productionCredential: true } }));
  emit("a production action is a HARD BLOCK (positive request or declared requirement), a negated mention is not", prod.hardBlock?.category === "production-action" && spaced?.category === "production-action" && negated === null && flagged.hardBlock?.category === "production-credential", `${prod.hardBlock?.reason?.slice(0, 60)}`);
  const premature = D.validateProposal(s.cfg, { proposal: { verdict: "WAVE_COMPLETE", summary: "x", coverage: [{ requirement: "W0-B", status: "NOT_STARTED" }] }, wave: 0, expectedId: "W0-B", sectionText: sec, ref: tip, policy: POLICY });
  emit("a WAVE_COMPLETE claim that contradicts its own coverage is rejected mechanically", premature.problems.some((p) => /contradicts its own coverage/.test(p)));
  emit("waves: canonical successor only (0→1, 1→2, last → none)", nextCanonicalWave(analysis, 0) === 1 && nextCanonicalWave(analysis, 1) === 2 && nextCanonicalWave(analysis, 2) === null);
  const skip = (() => {
    try {
      assertWaveTransition(analysis, { from: 0, to: 2, verifiedAt: "x", leadVerdict: "ACCEPT", gateOk: true });
      return "allowed";
    } catch (e) {
      return e.message;
    }
  })();
  const unverified = (() => {
    try {
      assertWaveTransition(analysis, { from: 0, to: 1 });
      return "allowed";
    } catch (e) {
      return e.message;
    }
  })();
  emit("wave skipping and unverified transitions are refused", /skipping is not allowed/.test(skip) && /not been verified/.test(unverified), `${skip.slice(0, 50)} | ${unverified.slice(0, 50)}`);
});

/* ================================================================== full loop ================ */

await scenario("full loop: queue first → slice done → next-slice discovery → wave exit → canonical next wave", async () => {
  const s = setup("loop");
  s.ctl.discovery = (n, prompt) => {
    const expected = sliceOf(prompt);
    if (expected === "W0-B") return proposal("W0-B", 0);
    if (expected === "W0-C") return { verdict: "WAVE_COMPLETE", summary: "all of wave 0 done", coverage: [{ requirement: "W0-A", status: "COMPLETE", evidence: "W0-A" }, { requirement: "W0-B", status: "COMPLETE", evidence: "W0-B" }] };
    if (expected === "W1-A") return proposal("W1-A", 1);
    return { verdict: "BLOCK", summary: "nothing left", coverage: [], blocker: { category: "other", reason: "test end" } };
  };
  // pre-existing queued work (a W0-A follow-up the owner approved earlier) must run BEFORE any discovery
  grant(s.cfg);
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "owner-authorized", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p.planId, { log: quiet });
  s.cfg.auth = { ...s.cfg.auth, authorized: [] };
  const r = await sup(s.cfg, s.ctl, { maxIterations: 6 });
  const firstDiscovery = s.ctl.calls.findIndex((c) => c.mode === "discovery");
  const lastImpl = s.ctl.calls.map((c, i) => (c.role === "Implementer" && c.id === "W0-B-T01" ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
  emit("the supervisor finishes the existing queue before it discovers anything new", lastImpl >= 0 && firstDiscovery > lastImpl && loadTask("W0-B-T01").status === "done", `impl@${lastImpl} discovery@${firstDiscovery}`);
  const session = C.readSession();
  emit("a completed slice is recorded and discovery runs again at the new integration tip", session.completedSlices.includes("W0-B") && byMode(s.ctl, "discovery").some((c) => /MUST be \*\*W0-C\*\*/.test(c.prompt)), `completed=${session.completedSlices}`);
  const tr = session.waveTransitions?.[0];
  const gate = readJson(path.join(dirs.state, "wave-0-gate.json"), null);
  emit("wave 0 → wave 1 only after the wave gates passed at the integration tip AND the Lead accepted the WAVE_COMPLETE claim", tr?.from === 0 && tr?.to === 1 && tr.gateOk && gate?.ok && tr.leadVerdict === "ACCEPT", JSON.stringify(tr ?? {}).slice(0, 120));
  const w1 = C.derivedAuthorizations().find((a) => a.slice === "W1-A");
  const w1task = listTasks().find((t) => t.slice === "W1-A");
  emit("the first slice of the canonical next wave is derived, planned (transition-checked) and run", !!w1 && w1.waveTransition?.to === 1 && w1.parentContinuousSessionId === session.sessionId && w1task?.status === "done", `W1-A task: ${w1task?.status} · result ${r.exit}`);
  const plans = fs.readdirSync(path.join(dirs.queue, "proposed")).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(dirs.queue, "proposed", f)));
  emit("every automatic plan carries its derived authorization lineage (parent human session id)", plans.filter((x) => x.slice === "W1-A").every((x) => x.parentContinuousSessionId === session.sessionId && /^continuous-session:/.test(x.approvedBy)));
  let replan = "";
  try {
    // even with a valid (owner) authorization in hand, finished work cannot be planned a second time
    s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 1, slice: "W1-A", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2, waveTransition: C.readSession().waveTransitions[0] }] };
    await planWave(s.cfg, { wave: 1, slice: "W1-A", ref: integrationTip(s.cfg), log: quiet });
  } catch (e) {
    replan = e.message;
  }
  emit("a completed slice is never planned again (commit evidence at the integration tip)", /already has commit evidence/.test(replan), replan.slice(0, 90));
  emit("the run ends at a real hard blocker (Lead-confirmed) — never by inventing work", r.exit === "blocked" && C.readSession().status === "BLOCKED", `${r.exit}: ${r.blocker?.reason?.slice(0, 80)}`);
  const commits = git(s.repo, ["log", "--format=%an %s", `${resolveBase(s.cfg).sha}..agents/integration`]).stdout.split("\n").filter(Boolean);
  emit("everything landed as local orchestrator commits on the integration branch only (developer branch untouched)", commits.length >= 2 && commits.every((c) => c.startsWith("agent-orchestration")) && git(s.repo, ["rev-parse", "toybase"]).stdout === resolveBase(s.cfg).sha, commits.join(" | ").slice(0, 160));
});

await scenario("wave exit gate missing → no next wave", async () => {
  const s = setup("no-gate", { ctl: { discovery: () => ({ verdict: "WAVE_COMPLETE", summary: "done", coverage: [{ requirement: "W0-A", status: "COMPLETE", evidence: "W0-A" }] }) } });
  grant(s.cfg);
  const r = await sup(s.cfg, s.ctl, { maxIterations: 3 });
  emit("without a passing wave gate at the integration tip the next wave never starts (BLOCKED wave-exit-unverified)", r.exit === "blocked" && r.blocker?.category === "wave-exit-unverified" && !(C.readSession().waveTransitions ?? []).length, r.blocker?.reason?.slice(0, 100));
});

/* ================================================================== Lead authority =========== */

await scenario("Lead Engineer ACCEPT / REVISE / BLOCK + deterministic final authority", async () => {
  let s = setup("lead-revise", { ctl: { leadSlice: () => ({ verdict: "REVISE", summary: "not atomic", issues: ["LEAD-ISSUE-42: split it"] }) } });
  grant(s.cfg);
  let r = await sup(s.cfg, s.ctl, { maxIterations: 3 });
  const props = byMode(s.ctl, "discovery");
  emit("Lead REVISE → bounded re-proposal with the Lead's issues, then a HARD BLOCK (no endless proposals)", props.length === 3 && /LEAD-ISSUE-42/.test(props[1].prompt) && r.exit === "blocked" && r.blocker?.category === "proposal-revisions-exhausted", `proposals=${props.length} exit=${r.exit}`);

  s = setup("lead-block", { ctl: { leadSlice: () => ({ verdict: "BLOCK", summary: "order unclear", blocker: { category: "dependency-order", reason: "no safe order", humanDecision: "pick one" } }) } });
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 3 });
  emit("Lead BLOCK → the continuous session is BLOCKED (no authorization, no plan)", r.exit === "blocked" && r.blocker?.category === "dependency-order" && C.derivedAuthorizations().length === 0 && listTasks().length === 0);

  s = setup("lead-accept");
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 1 });
  const d = C.derivedAuthorizations()[0];
  emit("Lead ACCEPT → derived authorization with full audit trail → plan → queue", d?.slice === "W0-B" && d.leadVerdict?.verdict === "ACCEPT" && d.derivedBy?.leadEngineer === "claude" && d.roadmapEvidence?.length && d.acceptanceCriteria?.length && d.createdAt && listTasks().some((t) => t.slice === "W0-B"), JSON.stringify({ slice: d?.slice, derivedBy: d?.derivedBy }));

  s = setup("mech-first", { ctl: { discovery: (n) => (n === 1 ? proposal("W0-Q", 0) : proposal("W0-B", 0)) } });
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 1 });
  emit("the mechanical check runs BEFORE the Lead: an inadmissible proposal never even reaches the Lead", byMode(s.ctl, "slice-review").length === 1 && /must be W0-B/.test(byMode(s.ctl, "discovery")[1].prompt) && C.derivedAuthorizations()[0]?.slice === "W0-B", `lead reviews=${byMode(s.ctl, "slice-review").length}`);

  s = setup("plan-lint");
  grant(s.cfg);
  let approved = 0;
  r = await sup(s.cfg, s.ctl, { maxIterations: 2, deps: { plan: async () => ({ planId: "p-x", problems: ["W0-B-T01: allowedFiles pattern \"**\" is too broad"], lead: { verdict: "OK" } }), approve: () => (approved++, { added: 1 }) } });
  emit("a plan with mechanical lint problems is never approved, even when the Lead says OK (bounded, then BLOCK)", approved === 0 && r.exit === "blocked" && r.blocker?.category === "plan-not-approvable", r.blocker?.reason?.slice(0, 90));
});

/* ================================================================== hard blockers ============ */

await scenario("hard blockers", async () => {
  let s = setup("ambiguous", { ctl: { discovery: () => ({ verdict: "BLOCK", summary: "spec is ambiguous", coverage: [], blocker: { category: "ambiguous-spec", reason: "two contradictory requirements", humanDecision: "choose A or B" } }) } });
  grant(s.cfg);
  let r = await sup(s.cfg, s.ctl, { maxIterations: 2 });
  emit("ambiguity (Lead-confirmed) → BLOCKED with the human decision", r.exit === "blocked" && r.blocker?.category === "ambiguous-spec" && /choose A or B/.test(r.blocker?.humanDecision ?? ""));

  s = setup("prod", { ctl: { discovery: () => proposal("W0-B", 0, { scope: "Deploy the subtract helper to production right after adding it locally with tests." }) } });
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 2 });
  emit("a production-action requirement → BLOCKED before any Lead call, authorization or plan", r.exit === "blocked" && r.blocker?.category === "production-action" && byMode(s.ctl, "slice-review").length === 0 && C.derivedAuthorizations().length === 0);

  s = setup("task-blocked");
  grant(s.cfg);
  const t = addTask({ id: "W0-B-T01", wave: 0, slice: "W0-B", title: "Add subtract", description: "Add the subtract helper with tests.", allowedFiles: ["src/subtract.js"], acceptanceCriteria: ["subtract works"] });
  transition(t, "blocked", { blocker: { reason: "needs a product decision", recommendedHumanDecision: "decide" } }, "test");
  let ran = 0;
  r = await sup(s.cfg, s.ctl, { deps: { runQueue: async () => (ran++, { started: true, exitReason: "queue-drained" }) } });
  emit("a task BLOCKED after the controlled retries stops the continuous supervisor", r.exit === "blocked" && r.blocker?.category === "task-blocked" && ran === 0 && C.readSession().status === "BLOCKED");

  const src = ["lib/supervisor.mjs", "lib/discovery.mjs", "lib/continuous.mjs"].map((f) => fs.readFileSync(path.join(HERE, f), "utf8")).join("\n");
  const code = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const paths = [/["']push["']/, /\bgit\s+push\b/, /["']merge["'](?!-base)/, /reset\s*["'],\s*["']--hard/, /vercel|netlify|flyctl|kubectl|terraform apply/i, /\bdeploy\w*\s*\(\s*[\w{"'`]/];
  emit("no push / merge / reset --hard / deploy code path exists in the supervisor layer", paths.every((re) => !re.test(code)) && s.cfg.orch.git.push !== true, paths.filter((re) => re.test(code)).map(String).join(", ") || "clean");
});

/* ================================================================== stop / status / recovery ==== */

await scenario('"dur" (graceful stop) and "durum" (status)', async () => {
  let s = setup("status");
  grant(s.cfg);
  const st = await autopilotStatus(s.cfg);
  const txt = renderAutopilotStatus(st);
  const after = C.readSession();
  emit('"durum" reports without stopping anything (session still RUNNING, no stop flag, no STOP marker)', /AUTOPILOT STATUS/.test(txt) && /Next expected action/.test(txt) && after.status === "RUNNING" && !after.stopRequested && !fs.existsSync(path.join(dirs.state, "STOP")));

  s = setup("stop-before-claim");
  grant(s.cfg);
  s.ctl.twoTasks = true;
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p.planId, { log: quiet });
  C.requestSessionStop("test dur");
  let r = await sup(s.cfg, s.ctl);
  emit('"dur" before work starts: no task is claimed, the session is PAUSED and the queue is preserved', r.exit === "paused" && listTasks().every((t) => t.status === "ready" || t.status === "pending") && listTasks().every((t) => t.attemptCount === 0) && C.readSession().status === "PAUSED", `exit=${r.exit} tasks=${listTasks().map((t) => t.status)}`);

  s = setup("stop-mid-task");
  grant(s.cfg);
  s.ctl.twoTasks = true;
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p2 = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p2.planId, { log: quiet });
  s.ctl.onImplement = (id) => {
    if (id === "W0-B-T01") C.requestSessionStop("dur during a task");
  };
  r = await sup(s.cfg, s.ctl);
  const t1 = loadTask("W0-B-T01");
  const t2 = loadTask("W0-B-T02");
  const leases = fs.readdirSync(dirs.locks).filter((f) => {
    const l = readJson(path.join(dirs.locks, f), null);
    return l && Date.parse(l.expiresAt) > Date.now();
  });
  emit('"dur" during a task: the atomic task finishes (or is re-queued with its attempt refunded), nothing new is claimed, no lease is left', ["done", "ready"].includes(t1.status) && t2.status === "ready" && t2.attemptCount === 0 && leases.length === 0 && C.readSession().status === "PAUSED" && r.exit === "paused", `T01=${t1.status} T02=${t2.status} leases=${leases.join(",") || "none"}`);

  // resume: a new "devam et" continues from the saved state without redoing finished work
  const commitsBefore = git(s.repo, ["rev-list", "--count", "agents/integration"]).stdout;
  s.ctl.onImplement = null;
  s.ctl.discovery = () => ({ verdict: "BLOCK", summary: "end", coverage: [], blocker: { category: "other", reason: "test end" } });
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 3 });
  const implT01 = s.ctl.calls.filter((c) => c.role === "Implementer" && c.id === "W0-B-T01").length;
  emit('"devam et" after "dur" resumes from the saved state: finished work is not redone, the rest completes', loadTask("W0-B-T02").status === "done" && (t1.status !== "done" || implT01 === 1) && Number(git(s.repo, ["rev-list", "--count", "agents/integration"]).stdout) > Number(commitsBefore), `T01 impl calls=${implT01}`);
});

await scenario("crash / restart recovery", async () => {
  let s = setup("crash");
  grant(s.cfg);
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p.planId, { log: quiet });
  // simulate a crash: a supervisor lease that expired, a task left "running" with an expired lease
  writeJsonAtomic(C.supervisorLockFile(), { owner: "supervisor-dead-1", pid: 999999, acquiredAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-01T00:01:00Z" });
  const t = loadTask("W0-B-T01");
  transition(t, "ready", {}, "test");
  transition(t, "running", { attemptCount: 1 }, "crashed mid-run");
  writeJsonAtomic(taskLock("W0-B-T01", "x").file, { owner: "runner-dead", expiresAt: "2026-01-01T00:01:00Z" });
  const r = await sup(s.cfg, s.ctl, { maxIterations: 1 });
  emit("restart after a crash: the expired supervisor lease is taken over and the orphaned task is recovered and finished", loadTask("W0-B-T01").status === "done" && r.started === true, `task=${loadTask("W0-B-T01").status} exit=${r.exit}`);

  s = setup("resume-authorized");
  grant(s.cfg);
  C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-B", title: "subtract", scope: "Add subtract with tests exactly as the roadmap says; nothing else.", maxTasks: 2, sourceDocs: ["docs/architecture/MIGRATION_ROADMAP.md"], acceptanceCriteria: ["subtract works"], roadmapEvidence: [Q_B], leadVerdict: { verdict: "ACCEPT" }, derivedBy: { proposer: "gemini", leadEngineer: "claude" }, evidenceRef: integrationTip(s.cfg) });
  await sup(s.cfg, s.ctl, { maxIterations: 1 });
  emit("restart between authorization and planning: the authorized slice is resumed (planned), never proposed or authorized twice", byMode(s.ctl, "discovery").length === 0 && C.derivedAuthorizations().length === 1 && listTasks().some((x) => x.slice === "W0-B"), `proposals=${byMode(s.ctl, "discovery").length} authorizations=${C.derivedAuthorizations().length}`);
  let again = "";
  const planId = fs.readdirSync(path.join(dirs.queue, "proposed")).find((f) => f.endsWith(".json")).replace(/\.json$/, "");
  try {
    approvePlan(s.cfg, planId, { log: quiet });
  } catch (e) {
    again = e.message;
  }
  emit("duplicate task prevention: an approved plan cannot be imported twice", /already approved/.test(again), again.slice(0, 60));
});

await scenario("provider outages: back-off without spending attempts, no busy loop", async () => {
  let s = setup("outage-run");
  grant(s.cfg);
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p.planId, { log: quiet });
  s.cfg.auth = { ...s.cfg.auth, authorized: [] };
  s.ctl.down = new Set(["claude"]);
  s.ctl.onSleep = () => {
    s.ctl.down.clear(); // the limit resets while we back off …
    fs.rmSync(path.join(dirs.state, "provider-health.json"), { force: true }); // … and its cooldown has expired
    for (const x of listTasks()) if (x.notBefore) writeJsonAtomic(path.join(dirs.queue, "tasks", `${x.id}.json`), { ...x, notBefore: null });
  };
  s.ctl.discovery = () => ({ verdict: "BLOCK", summary: "end", coverage: [], blocker: { category: "other", reason: "test end" } });
  await sup(s.cfg, s.ctl, { maxIterations: 3 });
  const t = loadTask("W0-B-T01");
  emit("a provider rate limit does not burn a task attempt; the supervisor backs off and the task completes afterwards", t.status === "done" && t.attemptCount === 1 && s.ctl.slept >= 60_000, `status=${t.status} attempts=${t.attemptCount} slept=${Math.round(s.ctl.slept / 1000)}s`);

  s = setup("outage-loop", { cont: { maxOutageHours: 0.05 } });
  grant(s.cfg);
  let proposals = 0;
  const r = await sup(s.cfg, s.ctl, { maxIterations: 50, deps: { propose: async () => (proposals++, { ok: false, outage: true, retryAfterMs: 60_000 }) } });
  emit("during a provider cooldown there is no busy loop: every retry waits ≥ 60 s (virtual), naps are bounded", proposals >= 2 && s.ctl.slept >= (proposals - 1) * 60_000 && s.ctl.naps <= (s.ctl.slept / 5000) + proposals, `proposals=${proposals} slept=${Math.round(s.ctl.slept / 1000)}s naps=${s.ctl.naps}`);
  emit("a long outage PAUSES the session (not BLOCKED, not a hard blocker)", r.exit === "paused" && /providers unavailable/.test(r.reason ?? "") && C.readSession().status === "PAUSED", r.reason?.slice(0, 80));
});

await scenario("cloud review fixes: plan-review failure, stuck queue, owner kill switch, independent proposer", async () => {
  // (1) the Lead could not review a plan for a reason that is NOT an outage → a spent plan attempt, never an endless re-plan/back-off loop
  let s = setup("lead-plan-fail");
  grant(s.cfg);
  let plans = 0;
  let approved = 0;
  let r = await sup(s.cfg, s.ctl, { maxIterations: 3, deps: { plan: async () => (plans++, { planId: "p-x", problems: [], lead: { skipped: true, outage: false, reason: "the Lead returned no valid AO_RESULT" } }), approve: () => (approved++, { added: 1 }) } });
  emit("a Lead plan review that failed (not an outage) spends a bounded plan attempt → BLOCK, no back-off loop, nothing approved", r.exit === "blocked" && r.blocker?.category === "plan-not-approvable" && plans === 2 && approved === 0 && s.ctl.slept === 0, `plans=${plans} slept=${s.ctl.slept} exit=${r.exit}`);
  s = setup("lead-plan-outage", { cont: { maxOutageHours: 0.05 } });
  grant(s.cfg);
  plans = 0;
  r = await sup(s.cfg, s.ctl, { maxIterations: 3, deps: { plan: async () => (plans++, { planId: "p-y", problems: [], lead: { skipped: true, outage: true, reason: "the Lead Engineer provider is unavailable right now" } }), approve: () => ({ added: 1 }) } });
  emit("a Lead plan review lost to an OUTAGE only backs off (no plan attempt spent) and pauses after the outage budget", r.exit === "paused" && plans >= 2 && s.ctl.slept >= 60_000, `plans=${plans} slept=${Math.round(s.ctl.slept / 1000)}s exit=${r.exit}`);

  // (2) open tasks the runner cannot progress (missing dependency) → hard blocker, never an immediate re-start loop
  s = setup("queue-stuck");
  grant(s.cfg);
  addTask({ id: "W0-B-T01", wave: 0, slice: "W0-B", title: "Add subtract", description: "Add the subtract helper with tests.", dependencies: ["W0-B-T99"], allowedFiles: ["src/subtract.js", "test/subtract.test.js"], acceptanceCriteria: ["subtract works"] });
  let runs = 0;
  r = await sup(s.cfg, s.ctl, { maxIterations: 8, deps: { runQueue: (o) => (runs++, startRunner(s.cfg, o)) } });
  emit("a queue the runner cannot progress (dependency that does not exist) → BLOCKED queue-stuck after ONE runner pass (no busy loop)", r.exit === "blocked" && r.blocker?.category === "queue-stuck" && runs === 1 && byMode(s.ctl, "discovery").length === 0, `runner passes=${runs} exit=${r.exit} category=${r.blocker?.category}`);

  // (3) the owner's kill switch (authorization.json › continuous.enabled=false) is honoured by a RUNNING supervisor
  s = setup("kill-switch");
  const authFile = path.join(ROOT, `auth-${seq}.json`);
  fs.writeFileSync(authFile, JSON.stringify(s.cfg.auth));
  s.cfg.authFile = authFile; // as if loaded from disk
  grant(s.cfg);
  s.cfg.auth = { ...s.cfg.auth, authorized: [{ wave: 0, slice: "W0-B", scope: "x", approvedBy: "project-owner", approvedAt: "2026-10-05T00:00:00Z", maxTasks: 2 }] };
  const p = await planWave(s.cfg, { wave: 0, slice: "W0-B", log: quiet });
  approvePlan(s.cfg, p.planId, { log: quiet });
  s.cfg.auth = { ...s.cfg.auth, authorized: [] };
  s.ctl.onImplement = () => fs.writeFileSync(authFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(authFile, "utf8")), continuous: { ...POLICY, enabled: false } }));
  r = await sup(s.cfg, s.ctl, { maxIterations: 4 });
  let derive = "";
  try {
    grant(s.cfg); // even under a live human grant, a disabled policy on disk authorizes nothing
    C.deriveAuthorization(s.cfg, { wave: 0, slice: "W0-C", maxTasks: 1, leadVerdict: { verdict: "ACCEPT" } });
  } catch (e) {
    derive = e.message;
  }
  emit("continuous.enabled=false on disk stops a RUNNING supervisor at its next safe point: the queued task finishes, nothing new is discovered or authorized", r.exit === "paused" && /switched off by the owner/.test(r.reason ?? "") && loadTask("W0-B-T01").status === "done" && byMode(s.ctl, "discovery").length === 0 && C.derivedAuthorizations().length === 0 && /disabled by the owner/.test(derive), `exit=${r.exit} discovery=${byMode(s.ctl, "discovery").length} derive="${derive.slice(0, 50)}"`);

  // (5) commit evidence lists each commit once, even when its subject names the slice twice (orchestrator subjects do)
  s = setup("evidence-dedupe");
  gitc(s.repo, "commit", "-q", "--allow-empty", "-m", "feat(wave-0): W0-A follow-up for the W0-A helper [W0-A-T01]");
  const evA = D.gatherEvidence(s.cfg, git(s.repo, ["rev-parse", "HEAD"]).stdout, 0).find((x) => x.slice === "W0-A");
  const hashes = evA?.commits.map((c) => c.hash) ?? [];
  emit("commit evidence lists every commit once even when its subject names the slice several times", hashes.length === git(s.repo, ["log", "--format=%H", "--grep=W0-A", "HEAD"]).stdout.split("\n").filter(Boolean).length && new Set(hashes).size === hashes.length, `W0-A commits: ${hashes.join(", ")}`);

  // (4) provider independence: in continuous mode the proposer/planner is never the Lead's provider
  const withGemini = { providers: { claude: { enabled: true, transport: "mock" }, gemini: { enabled: true, transport: "mock" }, codex: { enabled: true, transport: "mock" } } };
  s = setup("indep-ok", { cont: { independentProposer: true }, orch: withGemini });
  s.cfg.mockHandlers.gemini = s.cfg.mockHandlers.claude;
  grant(s.cfg);
  await sup(s.cfg, s.ctl, { maxIterations: 1 });
  const da = C.derivedAuthorizations()[0];
  const planRec = fs.readdirSync(path.join(dirs.queue, "proposed")).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(dirs.queue, "proposed", f)))[0];
  emit("independent proposer: Gemini proposes and plans, Claude (Lead) reviews — recorded in the authorization and the plan", da?.derivedBy?.proposer === "gemini" && da?.derivedBy?.leadEngineer === "claude" && byMode(s.ctl, "discovery").every((c) => c.provider === "gemini") && planRec?.planner === "gemini" && planRec?.lead?.provider === "claude", `proposer=${da?.derivedBy?.proposer} planner=${planRec?.planner} lead=${planRec?.lead?.provider}`);
  s = setup("indep-down", { cont: { independentProposer: true, maxOutageHours: 0.05 }, orch: withGemini, ctl: { down: new Set(["gemini"]) } });
  s.cfg.mockHandlers.gemini = s.cfg.mockHandlers.claude;
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 20 });
  emit("Gemini unavailable → the supervisor backs off; Claude never proposes a slice it would then review itself", r.exit === "paused" && byMode(s.ctl, "discovery").length === 0 && byMode(s.ctl, "slice-review").length === 0 && C.derivedAuthorizations().length === 0 && s.ctl.slept >= 60_000, `exit=${r.exit} proposals=${byMode(s.ctl, "discovery").length} slept=${Math.round(s.ctl.slept / 1000)}s`);
  s = setup("indep-none", { cont: { independentProposer: true } });
  grant(s.cfg);
  r = await sup(s.cfg, s.ctl, { maxIterations: 2 });
  emit("no planner provider other than the Lead configured → BLOCKED no-independent-proposer (never silent self-review)", r.exit === "blocked" && r.blocker?.category === "no-independent-proposer" && byMode(s.ctl, "discovery").length === 0, r.blocker?.reason?.slice(0, 90));
});

await scenario("roadmap change forces re-analysis", async () => {
  const s = setup("roadmap-change", { ctl: { discovery: () => ({ verdict: "BLOCK", summary: "end", coverage: [], blocker: { category: "other", reason: "test end" } }) } });
  grant(s.cfg);
  C.updateSession({ roadmapSha256: "0".repeat(64) });
  await sup(s.cfg, s.ctl, { maxIterations: 1 });
  const ev = history().find((e) => e.type === "roadmap.changed");
  emit("a roadmap different from the last analysis is detected and fully re-analysed (new hash recorded)", !!ev && C.readSession().roadmapSha256 === analyze(s.cfg, integrationTip(s.cfg)).roadmapSha256, ev ? `${ev.from.slice(0, 8)} → ${ev.to.slice(0, 8)}` : "no event");
});

/* ================================================================== real providers ========== */

if (REAL) {
  await scenario("REAL discovery dry run (Gemini proposer + Claude Lead) on the toy repo", async () => {
    seq++;
    const repo = supToy(`sup-${seq}-real`);
    process.env.AO_REPO = repo;
    process.env.AO_WORKTREE_ROOT = path.join(ROOT, `wt-sup-${seq}-real`);
    wipeRuntime();
    const base = loadConfig();
    const cfg = loadConfig({ gates: TOY_GATES, auth: AUTH, orch: { target: { ...base.orch.target, slotPrefix: "selftest-sup-" }, timeouts: { ...base.orch.timeouts, plannerMinutes: 10, leadMinutes: 10 } } });
    const t0 = Date.now();
    const r = await runSupervisor(cfg, { log: say, dryRun: true });
    await disposeConversations();
    const rep = r.report ?? {};
    emit("REAL dry run: the proposer (Gemini) finds W0-B from the roadmap + evidence and the Lead (Claude) accepts it", rep.outcome === "WOULD AUTHORIZE" && rep.proposedSlice?.id === "W0-B" && rep.lead?.verdict === "ACCEPT", `${rep.outcome} ${rep.proposedSlice?.id ?? rep.proposerVerdict} · Lead ${rep.lead?.verdict} · ${Math.round((Date.now() - t0) / 1000)}s`);
    emit("REAL dry run authorized, planned and started nothing", C.derivedAuthorizations().length === 0 && listTasks().length === 0 && !C.readSession(), "no session, no authorization, no task");
  });
}

say("supervisor scenarios finished");
