// OFFLINE DRY RUN of the Claude Manager + Budget/Limit Governor on one realistic slice.
//
//   npm run agents:manager:dryrun            (or: node .agent-orchestration/scripts/manager-dryrun.mjs)
//
// No real provider is called and the real queue / state / slots / developer checkout are never touched: the run happens
// in a throw-away toy repository with its own runtime directory, with mock claude / gemini / codex transports, against
// the PRODUCTION routing table, roles and governor policy. It prints what the Manager decided, what the governor
// accepted / clamped / refused, how the workers ran (in parallel where allowed), every handoff, and the budget after.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

if (!process.env.AO_DRYRUN_CHILD) {
  // parent: build an isolated runtime and re-run this file as a child that can only see it
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const root = path.resolve(process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : path.join(os.tmpdir(), `ao-manager-dryrun-${stamp}`));
  fs.mkdirSync(root, { recursive: true });
  const env = { ...process.env, AO_DRYRUN_CHILD: "1", AO_RUNTIME_DIR: path.join(root, "runtime"), AO_SELFTEST_ROOT: path.join(root, "repo"), AO_WORKTREE_ROOT: path.join(root, "slots"), AO_HOME: path.join(root, "home") };
  delete env.AO_STATE_DIR;
  fs.mkdirSync(env.AO_SELFTEST_ROOT, { recursive: true });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env, stdio: "inherit" });
  child.on("close", (code) => {
    console.log(`\n(throw-away workspace: ${root})`);
    process.exit(code ?? 1);
  });
} else {
  await main();
}

async function main() {
  const { loadConfig } = await import("./lib/config.mjs");
  const { dirs } = await import("./lib/paths.mjs");
  const { readJson } = await import("./lib/store.mjs");
  const { listTasks, addTask, loadTask } = await import("./lib/tasks.mjs");
  const { startRunner } = await import("./lib/runner.mjs");
  const { planWave, approvePlan } = await import("./lib/plan.mjs");
  const { effectiveClass } = await import("./lib/router.mjs");
  const G = await import("./lib/governor.mjs");
  const { setupWorld, toyPlan, FILES, commitsOn } = await import("./manager-fixtures.mjs");

  const out = [];
  const say = (m = "") => {
    out.push(m);
    console.log(m);
  };
  const checks = [];
  const check = (name, ok, detail = "") => {
    checks.push({ name, ok: !!ok, detail });
  };
  const events = () => (fs.existsSync(path.join(dirs.state, "events.jsonl")) ? fs.readFileSync(path.join(dirs.state, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const t0 = Date.now();
  const clock = (at) => `+${String(Math.round((Date.parse(at) - t0) / 100) / 10).padStart(5)}s`;

  say("CLAUDE MANAGER + BUDGET/LIMIT GOVERNOR — OFFLINE DRY RUN");
  say("========================================================");
  say("Mock providers only · throw-away repo/runtime · production routing, roles and governor policy\n");

  /* ---- the slice: four planner tasks; the Manager splits the auth task so only its risky half goes to Claude ---- */
  const plan = toyPlan(["multiply", "divide", "session", "power"], {
    deps: { "W0-A-T04": ["W0-A-T01"] },
    extra: {
      "W0-A-T03": {
        title: "Add session helper with its documentation",
        allowedFiles: [FILES.session.src, FILES.session.test, FILES.sessiondoc.src],
        acceptanceCriteria: ["session returns the expected result", "session has a unit test", "docs/session.md documents session()"],
      },
      "W0-A-T04": { title: "Add power helper next to multiply", gateProfile: "code" },
    },
  });
  const managerAnswer = () => ({
    verdict: "OK",
    summary: "Sound plan. The auth helper is the only risky part: split it so Claude implements the code and Gemini writes the docs.",
    issues: [],
    workers: { gemini: 2, claude: 1 },
    splits: [
      {
        task: "W0-A-T03",
        parts: [
          { suffix: "a", title: "auth code and test", description: "Implement session() in src/lib/auth/session.js with its unit test.", allowedFiles: [FILES.session.src, FILES.session.test], acceptanceCriteria: ["session returns the expected result", "session has a unit test"], after: [] },
          { suffix: "b", title: "documentation", description: "Write docs/session.md describing session().", allowedFiles: [FILES.sessiondoc.src], acceptanceCriteria: ["docs/session.md documents session()"], after: ["a"] },
        ],
      },
    ],
    tasks: [
      { id: "W0-A-T01", class: "LOW", worker: "gemini", depth: "light", reason: "tiny helper" },
      { id: "W0-A-T02", class: "LOW", worker: "gemini", depth: "light", reason: "tiny helper" },
      { id: "W0-A-T03a", class: "LOW", worker: "gemini", depth: "deep", reason: "Manager under-classified on purpose: the risk floor must raise it" },
      { id: "W0-A-T03b", class: "LOW", worker: "gemini", depth: "light", reason: "docs only" },
      { id: "W0-A-T04", class: "MEDIUM", worker: "codex", depth: "standard", reason: "Codex is not allowed for MEDIUM: the governor must refuse" },
    ],
  });
  const s = setupWorld({
    root: process.env.AO_SELFTEST_ROOT,
    name: "dryrun",
    seq: 1,
    loadConfig,
    dirs,
    implementers: 3,
    governor: { idleWaitMinutes: 1 },
    // production night guards (a single 429 must not end the run), short simulated back-off so the dry run stays fast
    orch: { retry: { maxAttempts: 3, providerBackoffMinutes: [0.05, 0.1] }, night: { ...loadConfig().orch.night, pollSeconds: 1, maxWallClockHours: 1 } },
    ctl: {
      plan: () => plan,
      manager: managerAnswer,
      implDelayMs: 900,
      fn: { "W0-A-T01": "multiply", "W0-A-T02": "divide", "W0-A-T03a": "session", "W0-A-T03b": "sessiondoc", "W0-A-T04": "power" },
      behavior: { "W0-A-T04": (attempt) => (attempt === 1 ? "bad-test" : "good") },
      limitOnce: { "W0-A-T04": "gemini" },
    },
  });

  /* ---- 1. plan: Gemini planner → Claude Manager → governor ---- */
  say("1. PLAN  (planner: Gemini · Manager: Claude · one Manager call)");
  const r = await planWave(s.cfg, { wave: 0, slice: "W0-A", allowReplan: true, log: () => {} });
  const rec = readJson(path.join(dirs.queue, "proposed", `${r.planId}.json`));
  const g = rec.manager.governor;
  say(`   planner proposed ${plan.tasks.length} task(s); Manager verdict ${rec.lead.verdict} (${rec.lead.provider})`);
  for (const x of g.splits.applied) say(`   split   ${x.task} → ${x.parts.join(", ")}  (scope-preserving: files ⊆ parent, criteria verbatim)`);
  for (const x of g.splits.rejected) say(`   split REFUSED ${x.task}: ${x.reason}`);
  for (const x of g.clamped) say(`   clamped ${x}`);
  for (const x of g.rejected) say(`   refused ${x}`);
  say("   final dispatch:");
  for (const t of rec.proposal.tasks) {
    const eff = effectiveClass(s.cfg, t);
    say(`     ${t.id.padEnd(10)} class ${eff.class.padEnd(8)} (Manager ${t.classification?.proposed ?? "-"}, floor ${eff.floor})  worker ${t.dispatch?.worker ?? "by class"} · depth ${t.dispatch?.depth ?? "by class"} · ${t.dispatch?.parallel === false ? "alone" : "parallel ok"}`);
  }
  approvePlan(s.cfg, r.planId, { log: () => {} });
  const mgrCalls = s.ctl.calls.filter((c) => c.role === "Lead Engineer").length;
  check("one Claude Manager call planned + dispatched the slice", mgrCalls === 1, `${mgrCalls} call(s)`);
  check("the Manager could not lower the auth part's class (risk floor)", effectiveClass(s.cfg, loadTask("W0-A-T03a")).class === "CRITICAL", effectiveClass(s.cfg, loadTask("W0-A-T03a")).class);
  check("the Manager could not give MEDIUM work to Codex", loadTask("W0-A-T04").dispatch?.worker === null && g.rejected.some((x) => /codex/.test(x)), g.rejected.find((x) => /codex/.test(x)) ?? "-");

  /* ---- 2. run ---- */
  say("\n2. RUN  (3 slots · caps: claude 1, gemini 2, codex 1)");
  const run = await startRunner(s.cfg, { log: () => {} });
  const ev = events();
  for (const e of ev) {
    if (e.type === "provider.call" && e.role === "implementer") say(`   ${clock(e.at)}  ${String(e.task).padEnd(10)} implementer ${e.provider}${e.worker ? ` ${e.worker}` : ""}${e.depth ? ` (${e.depth})` : ""} → ${e.ok ? "ok" : e.errorKind}`);
    else if (e.type === "provider.outage") say(`   ${clock(e.at)}  ${e.provider} rate-limited → cooldown ${Math.round(e.waitMinutes * 60)}s (no attempt spent)`);
    else if (e.type === "handoff.created") say(`   ${clock(e.at)}  ${String(e.id).padEnd(10)} handoff #${e.attempt}: ${e.handoff.status}${e.to ? ` → next worker ${e.to}` : ""}${e.handoff.nextDependency ? ` · unlocks ${e.handoff.nextDependency}` : ""}`);
    else if (e.type === "governor.wait") say(`   ${clock(e.at)}  ${String(e.id).padEnd(10)} waits (${e.kind}): ${e.reason}`);
    else if (e.type === "task.done") say(`   ${clock(e.at)}  ${String(e.id).padEnd(10)} DONE ${String(e.commit).slice(0, 7)} by ${e.provider}`);
  }
  const tasks = listTasks();
  const impl = s.ctl.calls.filter((c) => c.role === "Implementer");
  say(`   runner exit: ${run.exitReason} · max parallel implementers: gemini ${s.ctl.maxActive.gemini ?? 0}, claude ${s.ctl.maxActive.claude ?? 0}, codex ${s.ctl.maxActive.codex ?? 0}, all ${s.ctl.maxActive.all ?? 0}`);
  check("every task done with one local commit each", tasks.every((t) => t.status === "done") && commitsOn(s.repo).length === tasks.length, `${tasks.filter((t) => t.status === "done").length}/${tasks.length} done, ${commitsOn(s.repo).length} commits`);
  check("two Gemini workers ran at the same time (independent tasks)", (s.ctl.maxActive.gemini ?? 0) === 2, `max gemini ${s.ctl.maxActive.gemini}`);
  check("never more than one Claude worker", (s.ctl.maxActive.claude ?? 0) <= 1, `max claude ${s.ctl.maxActive.claude ?? 0}`);
  check("Claude implemented only the CRITICAL part", impl.filter((c) => c.provider === "claude").every((c) => c.id === "W0-A-T03a") && impl.some((c) => c.id === "W0-A-T03a" && c.provider === "claude"), impl.filter((c) => c.provider === "claude").map((c) => c.id).join(",") || "-");
  const t04 = loadTask("W0-A-T04");
  const t04calls = impl.filter((c) => c.id === "W0-A-T04");
  check("the simulated 429 on W0-A-T04 spent no attempt (3 implementer calls, 2 attempts: 429 → fail → pass)", t04.status === "done" && t04calls.length === 3 && t04.attemptCount === 2 && (t04.executions ?? []).map((e) => e.outcome).join(",") === "failed,done", `calls ${t04calls.length}, attempts ${t04.attemptCount}, executions ${(t04.executions ?? []).map((e) => `${e.provider}:${e.outcome}`).join(",")}`);
  const second = t04calls.at(-1)?.prompt ?? "";
  check("W0-A-T04 failed once, the next worker got the structured handoff, then passed", /Handoff from the previous worker/.test(second), `attempts ${t04.attemptCount}`);
  const deep = impl.find((c) => c.id === "W0-A-T03a");
  check("the Manager's depth reached the worker (CRITICAL deep → Claude high effort)", deep?.depth === "deep" && deep?.effort === "high", `${deep?.provider} ${deep?.depth} ${deep?.effort}`);

  /* ---- 3. handoffs ---- */
  say("\n3. HANDOFFS  (reports/<task>/attempt-<n>/handoff.json)");
  for (const t of tasks) {
    for (let a = 1; a <= t.attemptCount; a++) {
      const h = readJson(path.join(dirs.reports, t.id, `attempt-${a}`, "handoff.json"), null);
      if (!h) continue;
      say(`   ${t.id} #${a} ${h.status.padEnd(6)} ${h.provider}/${h.worker.id ?? "-"} (${h.worker.depth ?? "-"}, ${h.worker.model ?? "-"}) · files ${h.changedFiles.length} · checks ${h.tests.map((x) => `${x.name}=${x.status}`).join(", ")}${h.failure ? ` · failed on: ${h.failure}` : ""}${h.next.to ? ` · next ${h.next.action} → ${h.next.to}` : ""}`);
    }
  }

  /* ---- 4. budget: the Claude reserve and an exhausted window ---- */
  say("\n4. BUDGET");
  let snap = G.governorSnapshot(s.cfg);
  say(`   after the slice: ${G.renderBudgetLine(snap)}`);
  const cap = G.governorSettings(s.cfg).budget.claude;
  const need = cap.callsPerWindow - cap.managerReserve - snap.providers.claude.used;
  for (let i = 0; i < need; i++) G.recordCall({ provider: "claude", role: "implementer", ok: true });
  addTask({ id: "W0-A-T09", wave: 0, slice: "W0-A", title: "Add token helper", description: "Add the token helper with a unit test (auth area).", allowedFiles: [FILES.token.src, FILES.token.test], acceptanceCriteria: ["token returns the expected result"], classification: { proposed: "CRITICAL", source: "lead", reason: "auth" } });
  const before = s.ctl.calls.length;
  const run2 = await startRunner(s.cfg, { log: () => {} });
  snap = G.governorSnapshot(s.cfg);
  const t09 = loadTask("W0-A-T09");
  say(`   Claude worker calls used up (${snap.providers.claude.used}/${snap.providers.claude.cap}, level ${snap.providers.claude.level}, ${cap.managerReserve} kept for the Manager)`);
  say(`   CRITICAL W0-A-T09 → ${t09.status}, attempts ${t09.attemptCount}; runner ${run2.exitReason}, retry in ${Math.round((run2.retryAfterMs ?? 0) / 60000)} min; Manager still admitted: ${G.admitCall(s.cfg, "claude", "lead").ok}`);
  check("a CRITICAL task waits when Claude's worker budget is used up (no attempt, no weaker model, no agent opened)", t09.status === "ready" && t09.attemptCount === 0 && s.ctl.calls.length === before && run2.exitReason === "provider-outage", `${s.ctl.calls.length - before} new call(s)`);
  check("the Claude Manager keeps its reserve", G.admitCall(s.cfg, "claude", "lead").ok && !G.admitCall(s.cfg, "claude", "implementer").ok);

  /* ---- verdict ---- */
  say("\nCHECKS");
  for (const c of checks) say(`   ${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
  const passed = checks.filter((c) => c.ok).length;
  say(`\nDRY RUN: ${passed}/${checks.length} PASS · real providers called: 0 · real queue touched: no`);
  fs.writeFileSync(path.join(path.dirname(process.env.AO_RUNTIME_DIR), "dryrun.txt"), out.join("\n") + "\n");
  fs.writeFileSync(path.join(path.dirname(process.env.AO_RUNTIME_DIR), "dryrun.json"), JSON.stringify({ at: new Date().toISOString(), passed, total: checks.length, checks, plan: { manager: rec.manager, tasks: rec.proposal.tasks.map((t) => ({ id: t.id, dispatch: t.dispatch, splitFrom: t.splitFrom ?? null })) }, budget: snap }, null, 2));
  process.exitCode = passed === checks.length ? 0 : 1;
}
