// Isolated self-test child: Claude Manager + Budget/Limit Governor. Runs INSIDE the throw-away environment of
// `agents:selftest` (AO_RUNTIME_DIR / AO_SELFTEST_ROOT / AO_WORKTREE_ROOT point at a temp directory), against the
// PRODUCTION routing table, role lists and governor policy (config/orchestration.json) with mock transports for
// claude / gemini / codex. What is asserted here is what really runs unattended.
//
//   AO_ONLY=<part of a scenario name>   runs just that scenario;   AO_TEST_LOG=1 prints the runner log
import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { dirs } from "./lib/paths.mjs";
import { readJson, writeJsonAtomic } from "./lib/store.mjs";
import { addTask, listTasks, loadTask, saveTask } from "./lib/tasks.mjs";
import { startRunner } from "./lib/runner.mjs";
import { planWave, approvePlan } from "./lib/plan.mjs";
import { effectiveClass, routeTask } from "./lib/router.mjs";
import { validate } from "./lib/validate.mjs";
import { profileFor, cliArgs, policyWorkspace } from "./lib/providers.mjs";
import * as G from "./lib/governor.mjs";
import { buildHandoff } from "./lib/handoff.mjs";
import { AUTH, FILES, setupWorld, toyPlan, commitsOn } from "./manager-fixtures.mjs";

const ROOT = process.env.AO_SELFTEST_ROOT;
const emit = (name, pass, detail = "") => console.log(`@@RESULT ${JSON.stringify({ name, pass: !!pass, detail: String(detail).slice(0, 400) })}`);
const say = (m) => console.log(m);
const quiet = () => {};
const H = 3_600_000;

let seq = 0;
const world = (name, opts = {}) => setupWorld({ root: ROOT, name, seq: ++seq, loadConfig, dirs, ...opts });

const mk = (id, over = {}) =>
  addTask({
    id,
    wave: 0,
    slice: "W0-A",
    title: over.title ?? `Add ${over.fnName ?? "multiply"} helper`,
    description: "Add the helper function with unit tests as described in the roadmap slice.",
    dependencies: [],
    allowedFiles: over.allowedFiles ?? [FILES[over.fnName ?? "multiply"].src, FILES[over.fnName ?? "multiply"].test],
    acceptanceCriteria: over.acceptanceCriteria ?? [`${over.fnName ?? "multiply"} returns the expected result`, `${over.fnName ?? "multiply"} has a unit test`],
    ...over,
    fnName: undefined,
  });
const cls = (c) => ({ proposed: c, source: "lead", reason: "test" });
const runAll = (cfg) => startRunner(cfg, { log: process.env.AO_TEST_LOG ? say : quiet });
const task = (id) => loadTask(id);
const by = (ctl, role, id) => ctl.calls.filter((c) => c.role === role && (!id || c.id === id));
const events = () => (fs.existsSync(path.join(dirs.state, "events.jsonl")) ? fs.readFileSync(path.join(dirs.state, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const preload = (provider, n, { role = "implementer", agoMs = H } = {}) => {
  for (let i = 0; i < n; i++) G.recordCall({ provider, role, ok: true, at: new Date(Date.now() - agoMs + i * 1000).toISOString() });
};
/** small, easy-to-reach budget: claude 10 calls / 5 h, 2 of them reserved for the Manager, conserve from 50 % */
const SMALL = { budget: { claude: { callsPerWindow: 10, managerReserve: 2, conserveAtPercent: 50 } }, idleWaitMinutes: 0 };

async function scenario(name, fn) {
  if (process.env.AO_ONLY && !name.includes(process.env.AO_ONLY)) return;
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    emit(name, false, `exception: ${e.message}`.slice(0, 300));
    say(e.stack?.split("\n").slice(0, 5).join(" | "));
  }
  say(`(${name}: ${Math.round((Date.now() - t0) / 1000)}s)`);
}

/* ================================================================== governor (pure) ========== */

await scenario("governor policy + budget ledger", async () => {
  let s = world("policy");
  const v = G.validateGovernor(s.cfg);
  emit("production governor policy is valid (Claude Manager read-only, worker caps, reserve below the cap, depth tables)", v.length > 0 && v.every((x) => x.ok), v.filter((x) => !x.ok).map((x) => `${x.name}: ${x.detail}`).join("; ") || `${v.length} checks`);
  const set = G.governorSettings(s.cfg);
  emit("Claude is protected by default: one Claude worker at a time, a measured call budget with a Manager reserve", set.workers.claude === 1 && set.budget.claude?.callsPerWindow > 0 && set.budget.claude.managerReserve > 0 && set.budget.claude.managerReserve < set.budget.claude.callsPerWindow && set.workers.gemini >= 2, JSON.stringify({ workers: set.workers, claude: set.budget.claude }));

  const cb = G.budgetOf(s.cfg, "claude");
  const line = G.renderBudgetLine(G.governorSnapshot(s.cfg));
  emit("budget numbers are labelled INTERNAL conservative limits, never presented as the subscription quota", cb.limitKind === "internal-conservative" && G.budgetOf(s.cfg, "gemini").limitKind === null && /internal limits, not subscription quotas/.test(line) && !/remaining quota|quota left/i.test(line), line.slice(0, 120));

  s = world("ledger", { governor: SMALL });
  G.recordCall({ provider: "claude", role: "implementer", ok: true });
  G.recordCall({ provider: "claude", role: "reviewer", ok: false, errorKind: "agent_error" });
  G.recordCall({ provider: "claude", role: "tester", ok: false, errorKind: "timeout" });
  for (const k of ["rate_limit", "auth", "unavailable", "unsupported"]) G.recordCall({ provider: "claude", role: "implementer", ok: false, errorKind: k });
  G.recordCall({ provider: "claude", role: "lead", ok: true });
  const b = G.budgetOf(s.cfg, "claude");
  emit("ledger: calls that reached the provider count (ok / agent error / timeout); rate-limit, auth and outage replies do not", b.used === 4 && b.managerUsed === 1 && b.workerUsed === 3, `used ${b.used} (manager ${b.managerUsed}, worker ${b.workerUsed})`);

  s = world("levels", { governor: SMALL });
  const lv = [];
  for (let i = 1; i <= 10; i++) {
    preload("claude", 1, { agoMs: H - i * 1000 });
    lv.push(G.budgetOf(s.cfg, "claude").level);
  }
  const later = G.budgetOf(s.cfg, "claude", Date.now() + 5 * H);
  emit("budget levels: OK → CONSERVE (50 %) → MANAGER_ONLY (cap − reserve) → EXHAUSTED; calls roll out of the 5 h window", lv[3] === "OK" && lv[4] === "CONSERVE" && lv[7] === "MANAGER_ONLY" && lv[9] === "EXHAUSTED" && later.level === "OK" && later.used === 0, `${lv.join(",")} · +5h: ${later.level}`);

  s = world("reserve", { governor: SMALL });
  preload("claude", 8);
  const w = G.admitCall(s.cfg, "claude", "implementer");
  const m = G.admitCall(s.cfg, "claude", "lead");
  const r = G.admitCall(s.cfg, "claude", "reviewer");
  preload("claude", 2, { role: "lead" });
  const m2 = G.admitCall(s.cfg, "claude", "lead");
  emit("Manager reserve: worker calls are refused at cap − reserve while the Claude Manager may still decide; nobody past the cap", !w.ok && w.retryAfterMs > 0 && !r.ok && m.ok && !m2.ok, `worker: ${w.reason} · manager: ${m.ok} · at cap: ${m2.reason}`);
  emit("a provider without a configured budget is never refused by the governor", G.admitCall(s.cfg, "gemini", "implementer").ok && G.budgetOf(s.cfg, "gemini").limited === false, "gemini unlimited");
});

await scenario("governor routing, verifiers and depth", async () => {
  const s = world("route", { governor: SMALL });
  const t = (c, over = {}) => ({ id: "X", wave: 0, slice: "W0-A", title: "Add multiply helper", allowedFiles: ["src/multiply.js"], acceptanceCriteria: ["a"], classification: cls(c), executions: [], takeover: null, ...over });
  const before = G.governRoute(s.cfg, t("LOW"), routeTask(s.cfg, t("LOW")));
  preload("claude", 6);
  const low = G.governRoute(s.cfg, t("LOW"), routeTask(s.cfg, t("LOW")));
  const med = G.governRoute(s.cfg, t("MEDIUM", { dispatch: { worker: "claude" } }), routeTask(s.cfg, t("MEDIUM", { dispatch: { worker: "claude" } })));
  const crit = G.governRoute(s.cfg, t("CRITICAL"), routeTask(s.cfg, t("CRITICAL")));
  const take = G.governRoute(s.cfg, t("LOW", { takeover: { to: "claude", reason: "x" } }), routeTask(s.cfg, t("LOW", { takeover: { to: "claude", reason: "x" } })));
  emit("Claude conserving: LOW/MEDIUM never fall back to (or get assigned) Claude; HIGH/CRITICAL and takeovers keep Claude", before.order.join(",") === "gemini,claude" && low.order.join(",") === "gemini" && med.order.join(",") === "gemini" && crit.order.join(",") === "claude" && take.order.join(",") === "claude", `fresh ${before.order} · LOW ${low.order} · MEDIUM(manager→claude) ${med.order} · CRITICAL ${crit.order} · takeover ${take.order}`);
  const vNow = ["tester", "reviewer", "specGuardian"].map((r) => G.verifierOrder(s.cfg, r, "gemini", "LOW"));
  const conserving = G.depthFor(s.cfg, t("CRITICAL", { dispatch: { depth: "deep" } }), "claude", { role: "implementer", cls: "CRITICAL" }).depth;
  const s2 = world("route-fresh", { governor: SMALL }); // a fresh world wipes the shared runtime (and so the ledger above)
  const vFresh = G.verifierOrder(s2.cfg, "tester", "gemini", "LOW");
  emit("verifiers prefer Codex over Claude while Claude is conserving (never the implementer's own provider first)", vNow.every((o) => o[0] === "codex" && o.indexOf("claude") > 0 && o.at(-1) === "gemini") && vFresh[0] === "claude", `conserving: ${vNow.map((o) => o.join("→")).join(" | ")} · fresh tester: ${vFresh.join("→")}`);

  const d = (c, depth, provider, role = "implementer", cfg = s2.cfg) => G.depthFor(cfg, t(c, depth ? { dispatch: { depth } } : {}), provider, { role, cls: c }).depth;
  const table = [d("LOW", null, "gemini"), d("MEDIUM", null, "gemini"), d("HIGH", null, "claude"), d("CRITICAL", "deep", "claude"), d("LOW", "deep", "gemini"), d("HIGH", "light", "claude"), d("LOW", null, "claude", "tester"), d("HIGH", null, "gemini", "reviewer")];
  emit("depth: class defaults; the Manager's choice is clamped (deep only for HIGH/CRITICAL, never light for HIGH/CRITICAL); LOW work is verified light; Claude capped while conserving", table.join(",") === "light,standard,standard,deep,standard,standard,light,standard" && conserving === "standard", `${table.join(",")} · conserving CRITICAL deep → ${conserving}`);

  const p = (n, depth) => profileFor(s2.cfg, n, depth);
  emit("profiles: depth → model + reasoning per provider (Gemini by model id, Claude/Codex by effort)", p("gemini", "light").model === "gemini-3.8-flash-medium" && p("gemini", "standard").model === "gemini-3.8-flash-high" && p("gemini", "deep").model === "gemini-3.8-flash-high" && p("claude", "light").effort === "low" && p("claude", "standard").effort === null && p("codex", "deep").effort === "high" && p("codex", "deep").model === "gpt-6.1-sol", JSON.stringify({ gl: p("gemini", "light"), cl: p("claude", "light"), xd: p("codex", "deep") }));
  const caps = { claude: { effort: true }, codex: { reasoningEffort: true } };
  const a1 = cliArgs(s2.cfg, "claude", { read: true, depth: "light", caps });
  const a2 = cliArgs(s2.cfg, "claude", { read: false, depth: "standard", caps });
  const a3 = cliArgs(s2.cfg, "claude", { read: true, depth: "light", caps: {} });
  const a4 = cliArgs(s2.cfg, "codex", { read: false, depth: "deep", cwd: "/slots/slot-1", outFile: "/tmp/x", container: true, caps });
  const a5 = cliArgs(s2.cfg, "codex", { read: false, depth: "deep", cwd: "/slots/slot-1", outFile: "/tmp/x", container: true, caps: {} });
  const has = (a, ...x) => a.join("\u0000").includes(x.join("\u0000"));
  emit("CLI arguments: claude --effort / codex model_reasoning_effort only when the installed CLI supports them; the model pin is always explicit", has(a1, "--effort", "low") && has(a1, "--permission-mode", "plan") && has(a1, "--model", "claude-sonnet-5-5") && !a2.includes("--effort") && has(a2, "--permission-mode", "bypassPermissions") && !a3.includes("--effort") && has(a4, "-c", 'model_reasoning_effort="high"') && has(a4, "-m", "gpt-6.1-sol") && !a5.includes("-c"), `claude light: ${a1.join(" ")} · codex deep: ${a4.join(" ")}`);
  const w1 = policyWorkspace("gemini#1");
  fs.writeFileSync(path.join(w1, "left-over.txt"), "x");
  const w1b = policyWorkspace("gemini#1");
  const w2 = policyWorkspace("gemini#2");
  emit("separate context: each Gemini worker gets its own EMPTY workspace (nothing carries over between calls or workers)", w1 !== w2 && w1 === w1b && !fs.existsSync(path.join(w1b, "left-over.txt")) && fs.readdirSync(w2).length === 0, `${path.basename(w1)} · ${path.basename(w2)}`);
});

await scenario("worker pool + admission", async () => {
  const s = world("pool", { governor: { workers: { claude: 1, gemini: 2, codex: 1 } } });
  const e = (id, files = [`src/${id}.js`]) => ({ id, allowedFiles: files });
  const pool = new G.WorkerPool(s.cfg, 3);
  const r1 = pool.reserve(e("a"), "gemini");
  const r2 = pool.reserve(e("b"), "gemini");
  const r3 = pool.reserve(e("c"), "gemini");
  const r4 = pool.reserve(e("c"), "claude");
  const r5 = pool.reserve(e("d"), "codex");
  pool.release("a");
  const r6 = pool.reserve(e("d"), "codex");
  const sw1 = pool.switch("b", "claude");
  pool.release("c");
  const sw2 = pool.switch("b", "claude");
  const r7 = pool.reserve(e("e"), "gemini");
  emit("worker pool: per-provider caps (Gemini ×2, Claude ×1, Codex ×1) + total cap; ids reuse the lowest free number; a fallback switch respects the caps", r1.workerId === "gemini#1" && r2.workerId === "gemini#2" && !r3.ok && r4.ok && !r5.ok && r6.ok && !sw1 && sw2 && pool.count("gemini") === 1 && r7.workerId === "gemini#1" && pool.count("claude") === 1, `r3: ${r3.reason} · r5: ${r5.reason} · after switch: gemini ${pool.count("gemini")} claude ${pool.count("claude")}`);
  const p2 = new G.WorkerPool(s.cfg, 3);
  p2.reserve(e("a"), "gemini");
  const ex1 = p2.reserve(e("x"), "gemini", { exclusive: true });
  p2.release("a");
  const ex2 = p2.reserve(e("x"), "gemini", { exclusive: true });
  const ex3 = p2.reserve(e("y"), "codex");
  emit("parallel:false (Manager) = exclusive: starts only on an empty floor and nothing joins it", !ex1.ok && ex2.ok && !ex3.ok, `${ex1.reason} · ${ex3.reason}`);

  const p3 = new G.WorkerPool(s.cfg, 2);
  const cand = (id, c, files, over = {}) => ({ id, wave: 0, slice: "W0-A", title: "Add multiply helper", allowedFiles: files, acceptanceCriteria: ["a"], classification: cls(c), executions: [], takeover: null, dependencies: [], ...over });
  p3.reserve({ id: "T1", allowedFiles: ["src/multiply.js", "test/multiply.test.js"] }, "gemini");
  const ov = G.admitTask(s.cfg, cand("T2", "LOW", ["src/multiply.js", "test/m2.test.js"]), { pool: p3 });
  const exc = G.admitTask(s.cfg, cand("T3", "LOW", ["src/divide.js"], { dispatch: { parallel: false } }), { pool: p3 });
  const ok = G.admitTask(s.cfg, cand("T4", "LOW", ["src/divide.js"]), { pool: p3 });
  writeJsonAtomic(path.join(dirs.state, "provider-health.json"), { claude: { kind: "rate_limit", until: new Date(Date.now() + 30 * 60_000).toISOString(), strikes: 1 } });
  const cool = G.admitTask(s.cfg, cand("T5", "CRITICAL", ["src/lib/auth/session.js"]), { pool: p3 });
  p3.reserve({ id: "T6", allowedFiles: ["src/power.js"] }, "gemini");
  const p4 = new G.WorkerPool(s.cfg, 3);
  p4.reserve({ id: "G1", allowedFiles: ["src/a.js"] }, "gemini");
  p4.reserve({ id: "G2", allowedFiles: ["src/b.js"] }, "gemini");
  fs.rmSync(path.join(dirs.state, "provider-health.json"), { force: true });
  const full = G.admitTask(s.cfg, cand("T7", "LOW", ["src/c.js"]), { pool: p4 });
  emit("admission (before any slot or agent is opened): overlapping files, an exclusive task, a cooling-down provider and a full worker cap all WAIT", !ov.ok && ov.kind === "independence" && !exc.ok && exc.kind === "exclusive" && ok.ok && ok.provider === "gemini" && !cool.ok && cool.kind === "availability" && cool.retryAfterMs > 0 && !full.ok && full.kind === "cap", `${ov.kind} · ${exc.kind} · ok→${ok.provider} · ${cool.kind} ${Math.round((cool.retryAfterMs ?? 0) / 60000)}min · ${full.kind}: ${full.reason}`);
  emit("a full Gemini worker cap never spills LOW work onto Claude (the Claude fallback is for outages only)", full.kind === "cap" && full.provider == null, full.reason);
});

/* ================================================================== Manager decisions ========= */

await scenario("Claude Manager dispatch review (deterministic clamps)", async () => {
  const s = world("dispatch");
  const proposal = toyPlan(["multiply", "divide", "session"]);
  const mgr = {
    ok: true,
    provider: "claude",
    verdict: "OK",
    tasks: new Map([
      ["W0-A-T01", { class: "LOW", worker: "claude", depth: "deep", parallel: true }],
      ["W0-A-T02", { class: "MEDIUM", worker: "codex", depth: "light", parallel: false }],
      ["W0-A-T03", { class: "LOW", worker: "gemini", depth: "light" }],
      ["GHOST", { class: "LOW", worker: "gemini" }],
    ]),
    workers: { gemini: 9, claude: 3, codex: 0 },
    splits: [],
  };
  const r = G.reviewDispatch(s.cfg, proposal, mgr, AUTH.authorized[0], { baseSha: null });
  const byId = Object.fromEntries(r.proposal.tasks.map((t) => [t.id, t.dispatch]));
  emit("Manager may pick the worker only inside the class allowlist (Codex refused for MEDIUM, Gemini refused for a CRITICAL-floored task)", byId["W0-A-T01"].worker === "claude" && byId["W0-A-T02"].worker === null && byId["W0-A-T03"].worker === null && r.report.rejected.some((x) => /codex/.test(x)) && r.report.rejected.some((x) => /W0-A-T03.*gemini.*CRITICAL/.test(x)), r.report.rejected.join(" | "));
  emit("Manager depth is clamped by class (deep LOW → standard, light CRITICAL → standard) and its worker request by the human caps", byId["W0-A-T01"].depth === "standard" && byId["W0-A-T03"].depth === "standard" && byId["W0-A-T02"].depth === "light" && byId["W0-A-T02"].parallel === false && r.report.workers.gemini === 2 && r.report.workers.claude === 1 && r.report.clamped.length >= 3, `clamped: ${r.report.clamped.join(" | ")}`);
  emit("unknown task ids in the Manager's answer are ignored (recorded), never created", !r.proposal.tasks.some((t) => t.id === "GHOST") && r.report.rejected.some((x) => /GHOST/.test(x)), "GHOST ignored");
});

await scenario("Claude Manager decomposition (scope-preserving splits)", async () => {
  const s = world("split");
  const auth = { ...AUTH.authorized[0], maxTasks: 6 };
  const base = toyPlan(["multiply", "divide"], { deps: { "W0-A-T02": ["W0-A-T01"] } });
  const parts = (over = {}) => [
    { suffix: "a", title: "implementation", description: "Implement multiply in src/multiply.js only.", allowedFiles: ["src/multiply.js"], acceptanceCriteria: ["multiply returns the expected result"], after: [], ...over.a },
    { suffix: "b", title: "unit test", description: "Write the multiply unit test only.", allowedFiles: ["test/multiply.test.js"], acceptanceCriteria: ["multiply has a unit test"], after: ["a"], ...over.b },
  ];
  const mgr = (splits, extra = {}) => ({ ok: true, provider: "claude", verdict: "OK", tasks: new Map(), workers: null, splits, ...extra });
  const good = G.reviewDispatch(s.cfg, base, mgr([{ task: "W0-A-T01", parts: parts() }]), auth, { baseSha: null });
  const ids = good.proposal.tasks.map((t) => t.id);
  const a = good.proposal.tasks.find((t) => t.id === "W0-A-T01a");
  const b = good.proposal.tasks.find((t) => t.id === "W0-A-T01b");
  const t2 = good.proposal.tasks.find((t) => t.id === "W0-A-T02");
  emit("a valid split replaces the task by parts: files ⊆ parent, criteria verbatim and complete, part order kept, dependents rewired", ids.join(",") === "W0-A-T01a,W0-A-T01b,W0-A-T02" && b.dependencies.includes("W0-A-T01a") && t2.dependencies.join(",") === "W0-A-T01a,W0-A-T01b" && a.splitFrom === "W0-A-T01" && good.report.splits.applied.length === 1, `${ids.join(",")} · T02 deps ${t2.dependencies.join(",")}`);
  emit("split parts keep the parent's title (so its risk words still raise the floor) and its description as context", a.title.startsWith("Add multiply helper") && /Implement multiply/.test(a.description) && /toy math module/.test(a.description), a.title);

  const bad = [
    ["adds a file the parent may not touch", parts({ a: { allowedFiles: ["src/multiply.js", "src/evil.js"] } })],
    ["invents a criterion", parts({ a: { acceptanceCriteria: ["multiply returns the expected result", "multiply also logs to the console"] } })],
    ["drops a criterion", parts({ b: { acceptanceCriteria: [] } })],
    ["forms a cycle", parts({ a: { after: ["b"] } })],
  ];
  const refused = bad.map(([why, p]) => {
    const r = G.reviewDispatch(s.cfg, base, mgr([{ task: "W0-A-T01", parts: p }]), auth, { baseSha: null });
    return { why, ok: r.proposal.tasks.map((t) => t.id).join(",") === "W0-A-T01,W0-A-T02" && r.report.splits.rejected.length === 1, reason: r.report.splits.rejected[0]?.reason ?? "-" };
  });
  const tight = G.reviewDispatch(s.cfg, base, mgr([{ task: "W0-A-T01", parts: parts() }]), { ...auth, maxTasks: 2 }, { baseSha: null });
  refused.push({ why: "exceeds the authorized maxTasks", ok: tight.proposal.tasks.length === 2 && tight.report.splits.rejected.length === 1, reason: tight.report.splits.rejected[0]?.reason ?? "-" });
  emit("a split that adds scope, invents/drops a criterion, forms a cycle or exceeds maxTasks is refused (the planner's task stays)", refused.every((x) => x.ok), refused.map((x) => `${x.why}: ${x.ok ? "refused" : "ACCEPTED"} (${String(x.reason).slice(0, 60)})`).join(" | "));

  const rls = toyPlan(["session"], { extra: { "W0-A-T01": { title: "Add RLS session helper" } } });
  const sp = G.reviewDispatch(s.cfg, rls, mgr([{ task: "W0-A-T01", parts: [
    { suffix: "a", title: "code", description: "Implement the session helper.", allowedFiles: ["src/lib/auth/session.js"], acceptanceCriteria: ["session returns the expected result"], after: [] },
    { suffix: "b", title: "test", description: "Write the session unit test.", allowedFiles: ["test/auth/session.test.js"], acceptanceCriteria: ["session has a unit test"], after: ["a"] },
  ] }], { tasks: new Map([["W0-A-T01a", { class: "LOW" }], ["W0-A-T01b", { class: "LOW" }]]) }), auth, { baseSha: null });
  const eff = sp.proposal.tasks.map((t) => effectiveClass(s.cfg, t).class);
  emit("splitting cannot lower risk: an auth file part and a test part of an RLS task stay CRITICAL although the Manager said LOW", sp.proposal.tasks.length === 2 && eff.every((c) => c === "CRITICAL"), eff.join(","));
});

/* ================================================================== planning (integration) ==== */

await scenario("planning: Claude Manager decomposes + assigns, Governor applies", async () => {
  const s = world("plan", {
    ctl: {
      plan: () => toyPlan(["multiply", "divide"], { deps: { "W0-A-T02": ["W0-A-T01"] } }),
      manager: () => ({
        verdict: "OK",
        summary: "split T01 so the test can be written independently",
        tasks: [
          { id: "W0-A-T01a", class: "LOW", worker: "gemini", depth: "light", parallel: true, reason: "tiny helper" },
          { id: "W0-A-T01b", class: "LOW", worker: "gemini", depth: "light", reason: "test only" },
          { id: "W0-A-T02", class: "MEDIUM", worker: "claude", depth: "deep", parallel: false, reason: "needs care" },
        ],
        workers: { gemini: 4 },
        splits: [{ task: "W0-A-T01", parts: [
          { suffix: "a", title: "implementation", description: "Implement multiply in src/multiply.js only.", allowedFiles: ["src/multiply.js"], acceptanceCriteria: ["multiply returns the expected result"], after: [] },
          { suffix: "b", title: "unit test", description: "Write the multiply unit test only.", allowedFiles: ["test/multiply.test.js"], acceptanceCriteria: ["multiply has a unit test"], after: ["a"] },
        ] }],
      }),
    },
  });
  const r = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  const rec = readJson(path.join(dirs.queue, "proposed", `${r.planId}.json`));
  const md = fs.readFileSync(path.join(dirs.queue, "proposed", `${r.planId}.md`), "utf8");
  const ids = rec.proposal.tasks.map((t) => t.id);
  const mgrCalls = by(s.ctl, "Lead Engineer").filter((c) => c.leadMode === "plan");
  emit("one Claude Manager call per plan decides decomposition + worker + depth + parallelism (Claude quota: 1 call)", mgrCalls.length === 1 && mgrCalls[0].provider === "claude" && ids.join(",") === "W0-A-T01a,W0-A-T01b,W0-A-T02" && rec.manager?.decidedBy === "claude", `${mgrCalls.length} manager call(s) · tasks ${ids.join(",")}`);
  const d = Object.fromEntries(rec.proposal.tasks.map((t) => [t.id, t.dispatch]));
  emit("Governor applied the Manager's decisions with clamps (MEDIUM deep → standard; worker request clamped to the human cap) and recorded them", d["W0-A-T01a"].worker === "gemini" && d["W0-A-T01a"].depth === "light" && d["W0-A-T02"].worker === "claude" && d["W0-A-T02"].depth === "standard" && d["W0-A-T02"].parallel === false && rec.manager.governor.workers.gemini === 2 && rec.manager.governor.clamped.length >= 2, JSON.stringify(rec.manager.governor.clamped));
  emit("the plan shows the Manager's dispatch for the human (worker, depth, parallel, split origin)", /Claude Manager/.test(md) && /worker gemini · depth light/.test(md) && /split from W0-A-T01/.test(md) && /runs alone/.test(md), md.split("\n").find((l) => /worker gemini/.test(l)) ?? "-");
  approvePlan(s.cfg, r.planId, { log: quiet });
  emit("approval carries the dispatch into the queue", task("W0-A-T01a").dispatch?.depth === "light" && task("W0-A-T02").dispatch?.parallel === false && task("W0-A-T01b").splitFrom === "W0-A-T01", `T02 ${JSON.stringify(task("W0-A-T02").dispatch)}`);

  const s2 = world("plan-ro", { ctl: { managerWrites: true } });
  const r2 = await planWave(s2.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: quiet });
  const viol = events().filter((e) => e.type === "readonly.violation" && e.role === "lead");
  const rec2 = readJson(path.join(dirs.queue, "proposed", `${r2.planId}.json`));
  const mgr2 = by(s2.ctl, "Lead Engineer");
  emit("the Claude Manager never writes code: it runs read-only, and an edit in its workspace is reverted and recorded", mgr2.length >= 1 && mgr2.every((c) => c.mode === "read") && viol.length === 1 && viol[0].files.includes("src/manager-was-here.js") && rec2.manager?.readOnlyViolation?.length === 1, `${viol.length} violation event(s): ${viol[0]?.files?.join(",")}`);
});

/* ================================================================== runtime (integration) ===== */

await scenario("parallel workers: same provider ×2, Claude ×1, independent work only", async () => {
  let s = world("par-gemini", { ctl: { implDelayMs: 1500, fn: { T1: "multiply", T2: "divide" } } });
  mk("T1", { fnName: "multiply", classification: cls("LOW") });
  mk("T2", { fnName: "divide", classification: cls("LOW") });
  let r = await runAll(s.cfg);
  const impl = by(s.ctl, "Implementer");
  const workers = new Set(impl.map((c) => c.worker));
  const cwds = new Set(impl.map((c) => c.cwd));
  emit("two independent LOW tasks → two Gemini workers at the same time (same provider, separate slots + worker ids)", s.ctl.maxActive.gemini === 2 && workers.has("gemini#1") && workers.has("gemini#2") && cwds.size === 2 && listTasks().every((t) => t.status === "done") && commitsOn(s.repo).length === 2, `max gemini ${s.ctl.maxActive.gemini} · workers ${[...workers].join(",")} · exit ${r.exitReason}`);
  const prompts = impl.map((c) => c.prompt);
  emit("separate contexts: each worker's prompt carries only its own task (no other task's files or criteria)", prompts.length === 2 && prompts.some((p) => p.includes("src/multiply.js") && !p.includes("src/divide.js")) && prompts.some((p) => p.includes("src/divide.js") && !p.includes("src/multiply.js")), "prompts are task-scoped");
  const managerAtRun = by(s.ctl, "Lead Engineer").length;
  const perTask = ["T1", "T2"].map((id) => ["Implementer", "Tester", "Reviewer", "Spec Guardian"].map((r) => by(s.ctl, r, id).length).join("/"));
  emit("no unnecessary agents: exactly one implementer + tester + reviewer + guardian per task, no Manager call when nothing failed", managerAtRun === 0 && perTask.every((x) => x === "1/1/1/1"), `per task ${perTask.join(" · ")} · manager calls ${managerAtRun}`);

  s = world("par-claude", { ctl: { implDelayMs: 1200, fn: { C1: "session", C2: "token" } } });
  mk("C1", { fnName: "session", classification: cls("CRITICAL") });
  mk("C2", { fnName: "token", classification: cls("CRITICAL") });
  r = await runAll(s.cfg);
  emit("Claude worker cap 1: two CRITICAL tasks run one after the other on Claude (never two Claude workers)", s.ctl.maxActive.claude === 1 && listTasks().every((t) => t.status === "done") && by(s.ctl, "Implementer").every((c) => c.provider === "claude"), `max claude ${s.ctl.maxActive.claude} · ${listTasks().map((t) => `${t.id}:${t.status}`).join(",")}`);

  s = world("par-overlap", { ctl: { implDelayMs: 800, fn: { O1: "multiply", O2: "divide" } } });
  mk("O1", { fnName: "multiply", classification: cls("LOW") });
  mk("O2", { fnName: "divide", classification: cls("LOW"), allowedFiles: ["src/divide.js", "test/divide.test.js", "src/multiply.js"] });
  await runAll(s.cfg);
  const overlapMax = s.ctl.maxActive.all;
  s = world("par-exclusive", { ctl: { implDelayMs: 800, fn: { X1: "multiply", X2: "divide" } } });
  mk("X1", { fnName: "multiply", classification: cls("LOW"), dispatch: { parallel: false } });
  mk("X2", { fnName: "divide", classification: cls("LOW") });
  await runAll(s.cfg);
  emit("parallelism only for independent work: overlapping files and a Manager parallel:false task run alone", overlapMax === 1 && s.ctl.maxActive.all === 1 && listTasks().every((t) => t.status === "done"), `overlap max ${overlapMax} · exclusive max ${s.ctl.maxActive.all}`);
});

await scenario("budget + cooldown never burn attempts", async () => {
  let s = world("conserve-wait", { governor: SMALL, ctl: { down: new Set(["gemini"]) } });
  preload("claude", 6);
  mk("L1", { fnName: "multiply", classification: cls("LOW") });
  let r = await runAll(s.cfg);
  let t = task("L1");
  emit("Claude conserving + Gemini rate-limited: the LOW task WAITS for Gemini (no Claude worker, attempt refunded, nothing recorded as failed)", t.status === "ready" && t.attemptCount === 0 && (t.executions ?? []).length === 0 && !by(s.ctl, "Implementer").some((c) => c.provider === "claude") && r.exitReason === "provider-outage", `status ${t.status} attempts ${t.attemptCount} implementers ${by(s.ctl, "Implementer").map((c) => c.provider).join(",")} exit ${r.exitReason}`);
  const n = s.ctl.calls.length;
  r = await runAll(s.cfg);
  emit("while the only eligible worker cools down, no slot and no agent is opened at all", s.ctl.calls.length === n && task("L1").attemptCount === 0 && r.exitReason === "provider-outage" && r.retryAfterMs > 0, `${s.ctl.calls.length - n} new call(s) · retry in ${Math.round((r.retryAfterMs ?? 0) / 1000)}s`);

  s = world("short-cooldown", { governor: { idleWaitMinutes: 0 }, ctl: { down: new Set(["gemini"]) } });
  mk("S1", { fnName: "multiply", classification: cls("MEDIUM") });
  r = await runAll(s.cfg);
  t = task("S1");
  const shortImpl = by(s.ctl, "Implementer").map((c) => c.provider);
  emit("Gemini briefly rate-limited (minutes): MEDIUM work WAITS for Gemini — no Claude worker, no attempt spent (Claude is not burned on a short cooldown)", t.status === "ready" && t.attemptCount === 0 && (t.executions ?? []).length === 0 && shortImpl.join(",") === "gemini" && r.exitReason === "provider-outage", `implementers ${shortImpl.join(",")} · status ${t.status} attempts ${t.attemptCount}`);
  writeJsonAtomic(path.join(dirs.state, "provider-health.json"), { gemini: { kind: "rate_limit", strikes: 3, until: new Date(Date.now() + 90 * 60_000).toISOString(), at: new Date().toISOString() } });
  saveTask({ ...task("S1"), notBefore: null }); // the short back-off has passed; Gemini is now out for 90 min
  r = await runAll(s.cfg);
  t = task("S1");
  emit("Gemini out for a long time (90 min, e.g. quota reset): the same work moves to a Claude worker — still no attempt spent on the outage", t.status === "done" && t.attemptCount === 1 && t.executions.map((e) => e.provider).join(",") === "claude", `executions ${t.executions.map((e) => `${e.provider}:${e.outcome}`).join(",")}`);

  s = world("conserve-verify", { governor: SMALL });
  preload("claude", 6);
  mk("V1", { fnName: "multiply", classification: cls("LOW") });
  await runAll(s.cfg);
  const ver = ["Tester", "Reviewer", "Spec Guardian"].map((x) => by(s.ctl, x, "V1")[0]?.provider);
  emit("Claude conserving: a Gemini-implemented task is verified by Codex (independent), not by Claude", task("V1").status === "done" && ver.every((p) => p === "codex") && !s.ctl.calls.some((c) => c.provider === "claude"), `tester/reviewer/guardian = ${ver.join("/")}`);

  s = world("exhausted", { governor: SMALL });
  preload("claude", 8);
  mk("K1", { fnName: "session", classification: cls("CRITICAL") });
  r = await runAll(s.cfg);
  t = task("K1");
  emit("Claude worker budget used up: a CRITICAL task waits (no attempt, no execution, never a weaker model) and the run reports when Claude frees up", t.status === "ready" && t.attemptCount === 0 && (t.executions ?? []).length === 0 && !s.ctl.calls.length && r.exitReason === "provider-outage" && r.retryAfterMs > 3 * H && G.admitCall(s.cfg, "claude", "lead").ok, `exit ${r.exitReason} · retry in ${Math.round((r.retryAfterMs ?? 0) / 60000)} min · manager still admitted: ${G.admitCall(s.cfg, "claude", "lead").ok}`);

  // every verifier other than the implementer's own provider down AND the implementer's provider too: with only the
  // implementer left, the existing policy would verify DEGRADED; with nobody left the attempt must be refunded
  s = world("verify-outage", { ctl: { downRole: { claude: "Tester", codex: "Tester", gemini: "Tester" } } });
  mk("R1", { fnName: "multiply", classification: cls("LOW") });
  r = await runAll(s.cfg);
  t = task("R1");
  const ledger = G.budgetOf(s.cfg, "claude");
  emit("rate limit during verification: the attempt is refunded, no failure is recorded, and the rate-limited calls are not counted", t.status === "ready" && t.attemptCount === 0 && (t.executions ?? []).length === 0 && by(s.ctl, "Implementer", "R1").length === 1 && ledger.used === 0, `status ${t.status} attempts ${t.attemptCount} · claude ledger ${ledger.used}`);
});

await scenario("structured handoff between workers", async () => {
  const s = world("handoff", { ctl: { behavior: { H1: (attempt) => (attempt === 1 ? "bad-test" : "good") }, fn: { H1: "multiply", H2: "divide" } }, implementers: 1 });
  mk("H1", { fnName: "multiply", classification: cls("LOW") });
  mk("H2", { fnName: "divide", classification: cls("LOW"), dependencies: ["H1"] });
  await runAll(s.cfg);
  const f1 = path.join(dirs.reports, "H1", "attempt-1", "handoff.json");
  const f2 = path.join(dirs.reports, "H1", "attempt-2", "handoff.json");
  const h1 = readJson(f1, null);
  const h2 = readJson(f2, null);
  const schema = readJson(path.join(dirs.schemas, "handoff.schema.json"));
  const errs = [h1, h2].filter(Boolean).flatMap((h) => validate(schema, h));
  emit("every finished attempt leaves a short, schema-valid handoff (≤ 4 KB)", h1 && h2 && errs.length === 0 && fs.statSync(f1).size < 4096 && fs.statSync(f2).size < 4096, errs.slice(0, 2).join("; ") || `${fs.statSync(f1).size} B / ${fs.statSync(f2).size} B`);
  emit("failed attempt handoff: who worked, what failed, and who takes over next", h1.status === "failed" && h1.provider === "gemini" && h1.worker.id === "gemini#1" && h1.worker.depth === "light" && /toy-test/.test(h1.failure ?? "") && h1.next.action === "retry" && h1.next.to === "gemini" && h1.decisions.some((d) => /NOTE-H1-1/.test(d)), `next ${JSON.stringify(h1.next)} · failure ${h1.failure}`);
  emit("done handoff: commit, changed files, checks, reviewer risks and the task that is unlocked next", h2.status === "done" && /^[0-9a-f]{7,}/.test(h2.commit ?? "") && h2.changedFiles.includes("src/multiply.js") && h2.tests.some((x) => x.name === "toy-test" && x.status === "pass") && h2.tests.some((x) => /independent tester/.test(x.name)) && h2.risks.some((x) => /doc comment/.test(x)) && h2.nextDependency === "H2", `commit ${h2.commit} · next ${h2.nextDependency}`);
  const second = by(s.ctl, "Implementer", "H1")[1]?.prompt ?? "";
  emit("the next worker gets the previous handoff instead of raw logs (context diet)", /Handoff from the previous worker/.test(second) && /NOTE-H1-1/.test(second) && second.length < 60_000, `${second.length} chars`);
  const ev = events().filter((e) => e.type === "handoff.created");
  emit("handoff.created events carry the canonical handoff (Agent Office compatible: taskId/provider/role/status/tests/…)", ev.length === 3 && ev.every((e) => e.handoff?.taskId && e.handoff?.role === "IMPLEMENTER" && Array.isArray(e.handoff?.tests) && "nextDependency" in e.handoff) && ev[0].to === "gemini", ev.map((e) => `${e.handoff?.taskId}#${e.handoff?.attempt}→${e.to ?? "-"}`).join(", "));
  const u = buildHandoff({ id: "Z1", attemptCount: 1, dependencies: [] }, { status: "failed", provider: "claude", worker: { id: "claude#1", depth: "standard" }, failure: "x".repeat(5000), decisions: Array.from({ length: 50 }, (_, i) => `d${i} ${"y".repeat(400)}`), changedFiles: [], tests: [] });
  emit("handoffs stay short whatever a model wrote (lines clipped, lists bounded)", u.failure.length <= 200 && u.decisions.length <= 8 && u.decisions.every((d) => d.length <= 200), `failure ${u.failure.length} chars · ${u.decisions.length} decisions`);
});

await scenario("depth and model reach the worker; the ledger records every worker", async () => {
  const s = world("depth", { ctl: { fn: { D1: "multiply", D2: "session", D3: "divide" } }, implementers: 1 });
  mk("D1", { fnName: "multiply", classification: cls("LOW") });
  mk("D2", { fnName: "session", classification: cls("CRITICAL"), dispatch: { depth: "deep" } });
  mk("D3", { fnName: "divide", classification: cls("LOW"), dispatch: { depth: "deep" } });
  await runAll(s.cfg);
  const i = (id) => by(s.ctl, "Implementer", id)[0] ?? {};
  const tester1 = by(s.ctl, "Tester", "D1")[0] ?? {};
  emit("LOW → Gemini light model; CRITICAL + Manager 'deep' → Claude high effort; Manager 'deep' on LOW is clamped to standard", i("D1").model === "gemini-3.8-flash-medium" && i("D1").depth === "light" && i("D2").provider === "claude" && i("D2").depth === "deep" && i("D2").effort === "high" && i("D3").depth === "standard" && i("D3").model === "gemini-3.8-flash-high", `D1 ${i("D1").model} · D2 ${i("D2").provider}/${i("D2").effort} · D3 ${i("D3").depth}`);
  emit("verifiers of LOW work run light (Claude tester at low effort)", tester1.provider === "claude" && tester1.depth === "light" && tester1.effort === "low", `${tester1.provider} ${tester1.depth} ${tester1.effort}`);
  const lines = fs.readFileSync(path.join(dirs.state, "budget", "calls.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const implLines = lines.filter((l) => l.role === "implementer");
  emit("the budget ledger records every consumed call with provider, role, worker and task", lines.length === s.ctl.calls.length && implLines.length === 3 && implLines.every((l) => /^(gemini|claude)#1$/.test(l.worker) && l.task && l.kind === "worker"), `${lines.length} ledger lines for ${s.ctl.calls.length} calls`);
  const exe = listTasks().flatMap((t) => t.executions ?? []);
  emit("executions record the worker id and depth (audit)", exe.length === 3 && exe.every((e) => e.worker && e.depth), JSON.stringify(exe.map((e) => `${e.worker}/${e.depth}`)));
});

say("manager scenarios finished");
