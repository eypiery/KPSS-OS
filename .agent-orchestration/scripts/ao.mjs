#!/usr/bin/env node
// agent-orchestration CLI  —  npm run agents:<command>  (see docs/AGENT_ORCHESTRATION.md)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadConfig } from "./lib/config.mjs";
import { dirs } from "./lib/paths.mjs";
import { readJson, writeJsonAtomic, nowIso } from "./lib/store.mjs";
import { preflight } from "./lib/preflight.mjs";
import { startRunner, requestStop, readRunner, stopFile } from "./lib/runner.mjs";
import { statusSnapshot, taskTable, autopilotStatus, renderAutopilotStatus } from "./lib/report.mjs";
import { analyze } from "./lib/waves.mjs";
import { resolveBase } from "./lib/worktrees.mjs";
import { planWave, approvePlan } from "./lib/plan.mjs";
import { addTask, listTasks, loadTask, transition, summarize } from "./lib/tasks.mjs";
import { healthReport, runRole } from "./lib/dispatch.mjs";
import { disposeConversations } from "./lib/providers.mjs";
import { aoHome } from "./lib/env.mjs";
import * as canvas from "./canvas/canvas.mjs";
import * as dk from "./lib/docker.mjs";
import { readUsage, forecastUsage, DEFAULT_MIX, SECURITY_HEAVY_MIX } from "./lib/usage.mjs";
import { routeTask, validateRouting } from "./lib/router.mjs";
import { fileURLToPath } from "node:url";

const [, , cmd = "help", ...rest] = process.argv;

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { flags, pos };
}
const { flags, pos } = parseArgs(rest);
const log = (m = "") => console.log(m);
const json = (o) => log(JSON.stringify(o, null, 2));

const HELP = `
agent orchestration — control plane for Claude / Codex / Gemini over Agent Canvas

  agents:preflight            check every precondition (git safety, Canvas, providers, gates, disk)
  agents:status               active wave, running tasks, queue counts, provider health
  agents:start [--dry-run]    preflight → load queue → dispatch (night mode); local commits only
  agents:stop  [--now]        graceful shutdown (finish safe point, re-queue the rest); also pauses a continuous session
  agents:continue [--dry-run|--foreground]   "devam et": open/resume the HUMAN-granted continuous session and start the
                              supervisor in the background (it plans, runs and continues slice after slice until "dur"
                              or a hard blocker). --dry-run: show what it would do next, authorize/start nothing
  agents:report               latest run report
  agents:waves                wave graph + progress evidence parsed from the roadmap
  agents:plan -- --wave N [--slice W4-G]    planner role → proposal (needs authorization.json entry)
  agents:approve -- <planId>  import an approved proposal into the queue
  agents:unblock -- <taskId>  human decision taken: put a blocked task back in the queue
  agents:route [-- <taskId>]  routing policy audit, or how one task would be routed (class, floor, provider order)
  agents:usage                provider usage so far + the expected Claude/Gemini/Codex balance
  agents:budget [-- --json]   Budget/Limit Governor: calls per provider in the rolling window, levels, Manager reserve,
                              worker caps, cooldowns (read-only)
  agents:dispatch [-- <planId>]   what the Claude Manager decided (plan) or what the governor would do with each open
                              task right now: class, worker, depth, start / wait reason (read-only, no model call)
  agents:manager:dryrun       OFFLINE dry run of Manager + Governor + parallel workers + handoffs on a throw-away toy repo
                              (mock providers; the real queue/state/slots are never touched)
  agents:tasks                list queue
  agents:enqueue -- --file task.json        add one hand-written task
  agents:providers [-- --test]              provider availability (+ "return exactly X_OK" smoke tests)
  agents:canvas:<install|init|start|stop|status|verify>   Agent Canvas lifecycle (127.0.0.1 only)
  agents:selftest             full safe end-to-end test on a throw-away repository
  agents:uninstall [--yes]    stop Canvas, remove slots; with --yes also delete ${aoHome()}
`;

async function main() {
  switch (cmd) {
    case "help":
    case "--help":
      return log(HELP);

    case "preflight": {
      const cfg = loadConfig();
      log("PREFLIGHT");
      const r = await preflight(cfg, { log, offline: !!flags.offline });
      log(r.ok ? "\nRESULT: OK" : "\nRESULT: FAILED");
      process.exitCode = r.ok ? 0 : 1;
      return;
    }

    case "status": {
      const cfg = loadConfig();
      const s = statusSnapshot(cfg);
      if (flags.json) return json({ ...s, autopilot: await autopilotStatus(cfg) });
      const base = (() => { try { return resolveBase(cfg); } catch { return null; } })();
      const analysis = base ? analyze(cfg, base.sha) : null;
      log(`ACTIVE WAVE : ${analysis ? `${analysis.active} — ${analysis.waves.find((w) => w.wave === analysis.active)?.title}` : "?"}`);
      log(`RUNNER      : ${s.runner ? `running (pid ${s.runner.pid}, up since ${s.runner.startedAt}, heartbeat ${s.runner.heartbeatAt})${s.runner.stopping ? " · STOPPING" : ""}` : "not running"}`);
      if (s.runner?.active?.length) for (const a of s.runner.active) log(`  ▶ ${a.id}  step=${a.step}  slot-${a.slot}`);
      const m = s.summary;
      log(`QUEUE       : ${m.total} total · done ${m.done} · running ${m.running + m.testing + m.review} · ready ${m.ready} · pending ${m.pending} · failed ${m.failed} · BLOCKED ${m.blocked}`);
      log(`PLANS       : ${s.plans.length ? s.plans.map((p) => `${p.planId} (${p.tasks} tasks)`).join(", ") : "none approved"}`);
      const h = healthReport(cfg);
      for (const [k, v] of Object.entries(h)) log(`PROVIDER    : ${k.padEnd(7)} ${v.available ? "available" : "UNAVAILABLE — " + v.reason}${v.cooldown ? ` · cooldown until ${v.cooldown.until} (${v.cooldown.kind})` : ""}`);
      const st = await canvas.status();
      log(`CANVAS      : ${st.healthy ? `healthy ${st.url} (v${st.version})` : "not running"}`);
      if (m.total) log("\n" + taskTable(s.tasks));
      log("\n" + renderAutopilotStatus(await autopilotStatus(cfg)));
      return;
    }

    case "continue": {
      const cfg = loadConfig();
      const C = await import("./lib/continuous.mjs");
      const { runSupervisor } = await import("./lib/supervisor.mjs");
      if (flags["dry-run"]) {
        // nothing is granted, authorized, planned or started: analysis + proposal + Lead review only
        const r = await runSupervisor(cfg, { log, dryRun: true });
        await disposeConversations();
        const rep = r.report;
        if (!rep) return json(r);
        log("\nCONTINUOUS SUPERVISOR DRY RUN");
        log("============================\n");
        log(`Current Wave: ${rep.currentWave} (active by evidence: ${rep.activeWave})`);
        log(`Last completed slice: ${rep.lastCompletedSlice ?? "-"}  (all: ${rep.completedSlices.join(", ") || "-"})`);
        log("Detected remaining requirements:");
        for (const c of rep.coverage.filter((x) => x.status !== "COMPLETE")) log(`  - [${c.status}] ${c.requirement}${c.evidence ? ` — ${c.evidence}` : ""}`);
        log(`Proposed next slice: ${rep.proposedSlice ? `${rep.proposedSlice.id} — ${rep.proposedSlice.title}\n  scope: ${rep.proposedSlice.scope}\n  maxTasks: ${rep.proposedSlice.maxTasks}` : rep.proposerVerdict}`);
        log(`Lead Engineer: ${rep.lead ? `${rep.lead.verdict} — ${rep.lead.summary}` : "-"}`);
        log(`Would authorize: ${rep.outcome}${rep.halt ? ` (${rep.halt.category ?? rep.halt.kind}: ${rep.halt.reason})` : ""}`);
        log("Would continue after completion: yes — re-analyse the evidence at the new integration tip and propose the next slice");
        const reportFile = path.join(dirs.reports, "continuous", "dry-run.json");
        fs.mkdirSync(path.dirname(reportFile), { recursive: true });
        fs.writeFileSync(reportFile, JSON.stringify({ at: nowIso(), ...rep }, null, 2));
        log(`\n(full report: ${reportFile})`);
        return;
      }
      const live = C.liveSupervisor();
      if (live) {
        log(`a supervisor is already running (pid ${live.pid}) — nothing to start; status:\n`);
        return log(renderAutopilotStatus(await autopilotStatus(cfg)));
      }
      // the CLI invocation IS the owner's command ("devam et"); supervisor / agent processes are refused inside grantSession
      const session = C.grantSession(cfg, { grantText: String(flags.grant ?? "devam et"), grantedBy: String(flags.by ?? "project-owner"), channel: String(flags.channel ?? "cli") });
      log(`continuous session ${session.sessionId} granted by ${session.grantedBy} ("${session.grantText}")`);
      if (flags.foreground) {
        process.env.AO_SUPERVISOR = "1";
        const r = await runSupervisor(cfg, { log });
        return json(r);
      }
      const logDir = path.join(dirs.reports, "continuous");
      fs.mkdirSync(logDir, { recursive: true });
      const logFile = path.join(logDir, `${session.sessionId}.log`);
      const out = fs.openSync(logFile, "a");
      const { spawn } = await import("node:child_process");
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "supervise"], { detached: true, windowsHide: true, stdio: ["ignore", out, out], env: { ...process.env, AO_SUPERVISOR: "1" } });
      child.unref();
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && !C.liveSupervisor()) await new Promise((r) => setTimeout(r, 500));
      const sup = C.liveSupervisor();
      log(sup ? `supervisor running in the background (pid ${sup.pid}); log: ${logFile}` : `supervisor did not report in 30 s — check ${logFile}`);
      log('say "durum" (agents:status) to watch it, "dur" (agents:stop) to stop it gracefully.');
      process.exitCode = sup ? 0 : 1;
      return;
    }

    case "supervise": {
      // internal: the detached background process started by `agents:continue` (never grants anything itself)
      if (process.env.AO_SUPERVISOR !== "1") throw new Error("internal command — use agents:continue");
      const cfg = loadConfig();
      const { runSupervisor } = await import("./lib/supervisor.mjs");
      log(`[${nowIso()}] supervisor pid ${process.pid} starting`);
      const r = await runSupervisor(cfg, { log: (m) => log(`[${nowIso()}] ${m}`) });
      log(`[${nowIso()}] supervisor finished: ${JSON.stringify(r)}`);
      return;
    }

    case "start": {
      const cfg = loadConfig();
      const r = await startRunner(cfg, { dryRun: !!flags["dry-run"], log });
      if (!r.started) process.exitCode = r.reason === "dry-run" ? 0 : 1;
      if (r.reason === "dry-run") log("dry-run: preflight passed, nothing dispatched");
      return;
    }

    case "stop": {
      const C = await import("./lib/continuous.mjs");
      const session = C.readSession();
      const supervising = !!C.liveSupervisor();
      if (session && (session.status === "RUNNING" || supervising)) C.requestSessionStop('stop requested by the owner ("dur")');
      requestStop({ now: !!flags.now });
      log(`stop marker written (${stopFile()})${flags.now ? " — immediate" : " — graceful"}${session ? ` · continuous session ${session.sessionId} asked to pause` : ""}`);
      if (flags.wait !== false) {
        const runnerAlive = () => {
          const r = readRunner();
          return !!r?.pid && !(r.heartbeatAt && Date.now() - Date.parse(r.heartbeatAt) > 90_000);
        };
        const deadline = Date.now() + 15 * 60_000;
        while (Date.now() < deadline && (runnerAlive() || C.liveSupervisor())) await new Promise((res) => setTimeout(res, 3000));
        if (runnerAlive() || C.liveSupervisor()) {
          log("still winding down (an atomic step is finishing); check `agents:status`");
          return;
        }
        // nobody is running any more: a session left RUNNING (crashed supervisor) is paused here
        const s = C.readSession();
        if (s && s.status === "RUNNING") C.pauseSession('stopped by the owner ("dur")');
        if (s) C.updateSession({ stopRequested: false });
        fs.rmSync(stopFile(), { force: true });
        log(takeoverReport(C));
      }
      return;
    }

    case "report": {
      const f = path.join(dirs.reports, "latest.md");
      if (!fs.existsSync(f)) return log("no run report yet. Queue summary:\n" + JSON.stringify(summarize(), null, 2));
      return log(fs.readFileSync(f, "utf8"));
    }

    case "waves": {
      const cfg = loadConfig();
      const base = resolveBase(cfg);
      const a = analyze(cfg, base.sha);
      if (flags.json) return json({ active: a.active, waves: a.waves.map(({ exitGate, ...w }) => w), deps: a.deps });
      log(`roadmap ${cfg.orch.sourceOfTruth.roadmap} @ ${base.sha.slice(0, 7)} · sha256 ${a.roadmapSha256.slice(0, 12)}… · active wave ${a.active}`);
      for (const w of a.waves) {
        log(`W${String(w.wave).padStart(2)}  ${w.state.padEnd(52)} ${w.title}`);
        if (w.slices.length) log(`      slices seen in git: ${w.slices.map((s) => s.slice.split("-")[1]).join(" ")}   hard prereqs: ${w.hardPrereqs.map((p) => "W" + p).join(",") || "-"}`);
      }
      return;
    }

    case "plan": {
      const cfg = loadConfig();
      const wave = Number(flags.wave);
      if (!Number.isInteger(wave)) throw new Error("usage: agents:plan -- --wave <n> [--slice W4-G]");
      const r = await planWave(cfg, { wave, slice: flags.slice ?? null, log });
      json(r);
      await disposeConversations();
      return;
    }

    case "approve": {
      const cfg = loadConfig();
      if (!pos[0]) throw new Error("usage: agents:approve -- <planId>");
      return json(approvePlan(cfg, pos[0], { log, acceptLeadIssues: !!flags["accept-lead-issues"] }));
    }

    case "unblock": {
      loadConfig();
      const t = loadTask(pos[0]);
      if (t.status !== "blocked") throw new Error(`${t.id} is ${t.status}, not blocked`);
      transition(t, "ready", { attemptCount: 0, blocker: null, notBefore: null }, `unblocked by human at ${nowIso()}`);
      return log(`${t.id} is back in the queue (attempt counter reset)`);
    }

    case "tasks":
      loadConfig();
      return log(taskTable(listTasks()));

    case "enqueue": {
      loadConfig();
      const input = JSON.parse(fs.readFileSync(path.resolve(String(flags.file)), "utf8"));
      return json(addTask(input));
    }

    case "providers": {
      const cfg = loadConfig();
      const h = healthReport(cfg);
      json(h);
      if (flags.test) {
        const targets = pos.length ? pos : ["claude", "codex", "gemini"];
        const results = [];
        for (const name of targets) {
          const token = `${name.toUpperCase()}_OK`;
          const scratch = path.join(aoHome(), "scratch", "acp-smoke");
          fs.mkdirSync(scratch, { recursive: true });
          const one = { ...cfg, orch: { ...cfg.orch, roles: { ...cfg.orch.roles, smoke: { providers: [name], mode: "read" } } } };
          const t0 = Date.now();
          const r = await runRole(one, "smoke", { cwd: scratch, prompt: `Return exactly ${token} and nothing else. Do not use any tools.`, timeoutMs: 180_000, tag: { smoke: name } });
          const clean = (r.text ?? "").replace(/Warning:[^\n]*\n*/g, "").trim();
          const pass = r.ok && clean.includes(token);
          results.push({ provider: name, pass, transport: r.transport, seconds: Math.round((Date.now() - t0) / 1000), answer: clean.slice(0, 80), error: r.ok ? undefined : (r.error ?? "outage")?.slice(0, 200) });
        }
        await disposeConversations();
        log("\nSMOKE TESTS");
        for (const r of results) log(`  ${r.pass ? "PASS" : "FAIL"}  ${r.provider.padEnd(7)} via ${r.transport ?? "-"} in ${r.seconds}s ${r.pass ? "" : "— " + (r.error ?? r.answer)}`);
        process.exitCode = results.every((r) => r.pass) ? 0 : 1;
      }
      return;
    }

    case "canvas": {
      const sub = pos[0] ?? "status";
      if (sub === "install") return installCanvas();
      if (sub === "init") return log(`created: ${canvas.init().join(", ") || "(already present)"}`);
      if (sub === "start") {
        const r = await canvas.start({ onProgress: log });
        log(r.alreadyRunning ? "already running" : "started");
        const b = await canvas.verifyBinding();
        log(`localhost-only: ${b.ok ? "VERIFIED" : "FAILED — " + JSON.stringify(b.exposed.concat(b.reachableOnLan))}`);
        log("open: http://127.0.0.1:8000/  (paste the API key when asked: `npm run agents:canvas:key` copies it to the clipboard)");
        process.exitCode = b.ok ? 0 : 1;
        return;
      }
      if (sub === "stop") return json(await canvas.stop());
      if (sub === "status") return json(await canvas.status());
      if (sub === "verify") {
        const b = await canvas.verifyBinding();
        json(b);
        process.exitCode = b.ok ? 0 : 1;
        return;
      }
      if (sub === "key") {
        // copy to clipboard without ever printing the value
        const r = spawnSync("clip.exe", { input: canvas.canvasApiKey(), windowsHide: true });
        return log(r.status === 0 ? "API key copied to the clipboard (not printed)." : "clipboard unavailable");
      }
      throw new Error("usage: agents:canvas:<install|init|start|stop|status|verify|key>");
    }

    case "selftest": {
      const { runSelfTest } = await import("./selftest.mjs");
      const ok = await runSelfTest({ log, flags });
      process.exitCode = ok ? 0 : 1;
      return;
    }

    case "usage": {
      const cfg = loadConfig();
      const u = readUsage();
      const tasks = listTasks();
      const mix = {};
      for (const t of tasks) {
        const c = routeTask(cfg, t).class;
        mix[c] = (mix[c] ?? 0) + 1;
      }
      return json({ measured: u, forecastForQueue: tasks.length ? { mix, sharePct: forecastUsage(cfg, mix) } : null, forecast: { balancedMix: { mix: DEFAULT_MIX, sharePct: forecastUsage(cfg, DEFAULT_MIX) }, securityHeavyMix: { mix: SECURITY_HEAVY_MIX, sharePct: forecastUsage(cfg, SECURITY_HEAVY_MIX) }, note: "estimates of limit consumption, not measurements" } });
    }

    case "budget": {
      const cfg = loadConfig();
      const G = await import("./lib/governor.mjs");
      const snap = G.governorSnapshot(cfg, { active: readRunner()?.active ?? [] });
      if (flags.json) return json(snap);
      log(`BUDGET / LIMIT GOVERNOR  (INTERNAL conservative limits — NOT your subscription quotas; measured provider calls in a rolling ${snap.windowHours} h window, not tokens)`);
      for (const [p, b] of Object.entries(snap.providers)) {
        const lim = b.limited ? `${b.used}/${b.cap} internal limit · ${b.level}${b.reserve ? ` · reserve ${b.reserve} for the Claude Manager` : ""}${b.workerRoomAt ? ` · workers free again ${b.workerRoomAt}` : ""}` : `${b.used} · no cap`;
        log(`  ${p.padEnd(7)} ${lim} · manager ${b.managerUsed} / worker ${b.workerUsed} · workers ${b.workers.active}/${b.workers.cap ?? snap.slots}${b.cooldown ? ` · cooldown until ${b.cooldown.until} (${b.cooldown.kind})` : ""}`);
      }
      log(snap.conserving ? `\n${snap.conserveProvider} is CONSERVING: kept off LOW/MEDIUM work, Codex verifies Gemini's work first, depth capped.` : `\n${snap.conserveProvider} is not conserving.`);
      const waits = readJson(path.join(dirs.state, "governor.json"), { waits: {} }).waits;
      const open = new Set(listTasks().filter((t) => !["done", "blocked"].includes(t.status)).map((t) => t.id));
      const live = Object.entries(waits).filter(([id]) => open.has(id));
      if (live.length) log(`\nwaiting tasks:\n${live.map(([id, w]) => `  ${id}: ${w.kind} — ${w.reason}`).join("\n")}`);
      return;
    }

    case "dispatch": {
      const cfg = loadConfig();
      const G = await import("./lib/governor.mjs");
      if (pos[0]) {
        const rec = readJson(path.join(dirs.queue, "proposed", `${pos[0]}.json`), null);
        if (!rec) throw new Error(`unknown plan ${pos[0]}`);
        const g = rec.manager?.governor;
        log(`${rec.planId}: Claude Manager ${rec.lead?.skipped ? `SKIPPED (${rec.lead.reason})` : `${rec.lead?.verdict} (${rec.lead?.provider})`}`);
        for (const x of g?.splits?.applied ?? []) log(`  split ${x.task} → ${x.parts.join(", ")}`);
        for (const x of g?.splits?.rejected ?? []) log(`  split of ${x.task} REFUSED: ${x.reason}`);
        for (const x of g?.clamped ?? []) log(`  clamped: ${x}`);
        for (const x of g?.rejected ?? []) log(`  refused: ${x}`);
        for (const t of rec.proposal.tasks) log(`  ${t.id}  ${t.routingPreview?.class ?? "?"} → ${(t.routingPreview?.order ?? []).join(" → ") || "-"}  worker ${t.dispatch?.worker ?? "by class"} · depth ${t.dispatch?.depth ?? "by class"} · ${t.dispatch?.parallel === false ? "alone" : "parallel ok"}${t.splitFrom ? ` · split from ${t.splitFrom}` : ""}`);
        return;
      }
      const runner = readRunner();
      const pool = new G.WorkerPool(cfg, cfg.orch.concurrency.implementers);
      for (const a of runner?.pid ? runner.active ?? [] : []) {
        const t = listTasks().find((x) => x.id === a.id);
        if (t) pool.reserve({ id: t.id, allowedFiles: t.allowedFiles, workers: t.dispatch?.workers ?? null }, a.provider ?? "unrouted", { exclusive: t.dispatch?.parallel === false });
      }
      const open = listTasks().filter((t) => !["done", "blocked"].includes(t.status));
      if (!open.length) return log("no open task in the queue — nothing to dispatch");
      log(`open tasks (${open.length}) · ${pool.size} worker(s) running · read-only preview, nothing is started`);
      for (const t of open) {
        const route = G.governRoute(cfg, t, routeTask(cfg, t));
        const p = route.order[0] ?? null;
        const depth = p ? G.depthFor(cfg, t, p, { cls: route.class }).depth : "-";
        const verdict = pool.get(t.id) ? `RUNNING as ${pool.get(t.id).workerId}` : t.status !== "ready" ? `${t.status.toUpperCase()} (dependencies / state)` : t.notBefore && Date.parse(t.notBefore) > Date.now() ? `BACK-OFF until ${t.notBefore}` : (() => {
          const a = G.admitTask(cfg, t, { pool });
          return a.ok ? `would start on ${a.provider ?? "(blocked: no configured worker)"}` : `WAITS (${a.kind}): ${a.reason}`;
        })();
        log(`  ${t.id.padEnd(12)} ${route.class.padEnd(16)} ${route.order.join(" → ") || "-"} · depth ${depth} · ${verdict}`);
      }
      return;
    }

    case "manager:dryrun":
    case "manager-dryrun": {
      const child = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), "manager-dryrun.mjs"), ...rest], { stdio: "inherit", env: { ...process.env, AO_DRYRUN_CHILD: "" } });
      process.exitCode = child.status ?? 1;
      return;
    }

    case "route": {
      const cfg = loadConfig();
      if (!pos[0]) {
        const rv = validateRouting(cfg);
        for (const x of rv) log(`  ${x.ok ? "PASS" : "FAIL"}  ${x.name}${x.detail ? " — " + x.detail : ""}`);
        process.exitCode = rv.every((x) => x.ok) ? 0 : 1;
        return;
      }
      const t = loadTask(pos[0]);
      return json(routeTask(cfg, t));
    }

    case "rebase-base": {
      const cfg = loadConfig();
      const r0 = readRunner();
      if (r0?.pid && r0.heartbeatAt && Date.now() - Date.parse(r0.heartbeatAt) < 90_000) throw new Error("a runner is active; stop it first");
      const open = listTasks().filter((t) => ["running", "testing", "review"].includes(t.status));
      if (open.length) throw new Error(`tasks in flight: ${open.map((t) => t.id).join(", ")}`);
      const to = String(flags.to ?? pos[0] ?? "");
      if (!to) throw new Error("usage: agents:rebase-base -- --to <commit-or-branch>");
      const { rebaseBase } = await import("./lib/worktrees.mjs");
      const r = rebaseBase(cfg, to);
      return log(r.changed ? `base moved ${r.from.slice(0, 7)} → ${r.sha.slice(0, 7)} (integration branch followed)` : "base already at " + r.sha.slice(0, 7));
    }

    case "sandbox": {
      const cfg = loadConfig();
      const sub = pos[0] ?? "status";
      const sandboxDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "sandbox");
      if (sub === "build") return dk.buildImage(cfg, sandboxDir, { log });
      if (sub === "up") {
        dk.ensureContainer(cfg, { log });
        const bad = dk.auditContainer(cfg).filter((c) => !c.ok);
        log(bad.length ? "container is UP but fails the hardening audit: " + bad.map((c) => c.name).join(", ") : "container is up and passes the hardening audit");
        process.exitCode = bad.length ? 1 : 0;
        return;
      }
      if (sub === "down") {
        dk.removeContainer(cfg);
        return log("container removed (volumes with slots and logins were kept; delete with: docker volume rm " + Object.values(cfg.orch.sandbox.volumes).join(" ") + ")");
      }
      if (sub === "status") {
        const audit = dk.dockerAvailable() ? dk.auditContainer(cfg) : [{ ok: false, name: "docker", detail: "daemon not reachable" }];
        return json({ image: dk.imagePresent(cfg), audit, logins: audit.every((c) => c.ok) ? dk.loginState(cfg) : null });
      }
      if (sub === "login") {
        const who = pos[1];
        if (!["claude", "codex"].includes(who)) throw new Error("usage: agents:sandbox:login -- <claude|codex>");
        dk.ensureContainer(cfg, { log });
        const inner = who === "claude" ? ["claude"] : ["codex", "login", "--device-auth"];
        const cmdline = ["docker", "exec", "-it", "-e", "HOME=/home/agent", cfg.orch.sandbox.container, ...inner];
        log("Run this in an INTERACTIVE terminal (it needs a TTY), complete the browser login, then exit:\n\n  " + cmdline.join(" ") + (who === "claude" ? "\n\n(in Claude Code type /login, finish in the browser, paste the code back, then /exit)" : "") + "\n");
        if (process.stdin.isTTY && !flags.print) {
          const { spawnSync: ss } = await import("node:child_process");
          ss(cmdline[0], cmdline.slice(1), { stdio: "inherit" });
        }
        return;
      }
      if (sub === "test") {
        const { runSandboxTest } = await import("./sandbox-test.mjs");
        process.exitCode = (await runSandboxTest({ cfg, log, flags })) ? 0 : 1;
        return;
      }
      throw new Error("usage: agents:sandbox:<build|up|down|status|login|test>");
    }

    case "gatecheck": {
      // Prove the quality gates work on the REAL repository inside a slot: make a harmless whitespace
      // edit to `--touch <file>`, run the task-level profile, then restore the slot. Nothing is committed.
      const cfg = loadConfig();
      const touch = String(flags.touch ?? "src/domain/net.ts");
      const profile = String(flags.profile ?? "code");
      const wl = await import("./lib/worktrees.mjs");
      const { runGates, profileGateIds, levelGateIds } = await import("./lib/gates.mjs");
      wl.resolveBase(cfg);
      wl.ensureIntegration(cfg);
      const slotN = Number(flags.slot ?? 1);
      const slot = wl.ensureSlot(cfg, slotN);
      const { git: gitCmd } = await import("./lib/proc.mjs");
      let base;
      let changed;
      if (flags.ref) {
        // verify an exact commit (e.g. a snapshot of uncommitted work) without touching any user checkout
        wl.assertOwnedSlot(cfg, slot);
        base = String(flags.base ?? wl.integrationTip(cfg));
        let target = String(flags.ref);
        if (dk.isDocker(cfg)) {
          const vref = "refs/ao/verify/" + String(flags.tag ?? "adhoc");
          gitCmd(cfg.repo, ["update-ref", vref, target]);
          const bundle = dk.sendBundle(cfg, wl.integrationRef(cfg), [vref]);
          dk.sanitizeSlot(slot);
          gitCmd(slot, ["fetch", "--quiet", "--no-tags", bundle, "+" + vref + ":" + vref]);
          gitCmd(slot, ["fetch", "--quiet", "--no-tags", bundle, "+" + wl.integrationRef(cfg) + ":refs/ao/host-integration"]);
        }
        gitCmd(slot, ["checkout", "--force", "--detach", target]);
        gitCmd(slot, ["clean", "-fd"]);
        changed = gitCmd(slot, ["diff", "--name-status", "-M", base, target]).stdout.split("\n").filter(Boolean).map((l) => l.split("\t").pop());
      } else {
        const prep = wl.prepareSlot(cfg, slot, { id: "gatecheck" });
        base = prep.base;
        if (dk.isDocker(cfg)) throw new Error("--touch mode is host-only; use --ref in the sandbox");
        fs.appendFileSync(path.join(slot, touch), "\n");
        changed = [touch];
      }
      await wl.ensureDeps(cfg, slot, { log });
      const ids = flags.gates
        ? String(flags.gates).split(",")
        : flags.level === "wave"
          ? levelGateIds(cfg, "wave")
          : flags.level === "final"
            ? levelGateIds(cfg, "final")
            : profileGateIds(cfg, { gateProfile: profile }, "task");
      log(`gate check on ${slot} (base ${base.slice(0, 7)}${flags.ref ? ", ref " + String(flags.ref).slice(0, 7) : ", touched " + touch}), ${changed.length} changed file(s), gates: ${ids.join(", ")}`);
      const logDir = path.join(dirs.reports, "gatecheck", String(flags.tag ?? "adhoc"));
      let all = [];
      let ok = true;
      for (const id of ids) {
        // keep going after a failure so one run yields the complete picture
        const r = await runGates(cfg, { cwd: slot, ids: [id], changed, baseSha: base, logDir, onGate: (g, st) => log(`  ${g}: ${st}`) });
        all = all.concat(r.results);
        if (!r.ok) {
          ok = false;
          log(`\n${r.failed.tail}\n`);
        }
      }
      for (const g of all) log(`  ${g.skipped ? "SKIP" : g.ok ? "PASS" : "FAIL"} ${g.id}${g.durationMs ? ` (${Math.round(g.durationMs / 1000)}s)` : ""}${g.skipped ? " — " + g.reason : ""}${g.externalTests?.length ? ` [EXTERNAL in sandbox: ${g.externalTests.length} Docker-dependent test class(es) + all *IT: ${g.externalTests.join(", ")}]` : ""}`);
      fs.mkdirSync(logDir, { recursive: true });
      fs.writeFileSync(path.join(logDir, "summary.json"), JSON.stringify({ at: new Date().toISOString(), ref: flags.ref ?? null, base, ok, results: all.map(({ tail, ...x }) => x) }, null, 2));
      if (!flags.keep) wl.releaseSlot(cfg, slot);
      process.exitCode = ok ? 0 : 1;
      return;
    }

    case "preautopilot": {
      const cfg = loadConfig();
      const { runPreAutopilot } = await import("./preautopilot.mjs");
      process.exitCode = (await runPreAutopilot({ cfg, log })) ? 0 : 1;
      return;
    }

    case "selftest-child": {
      await import("./selftest-child.mjs");
      return;
    }

    case "uninstall": {
      const cfg = loadConfig();
      await canvas.stop().catch(() => {});
      const { git } = await import("./lib/proc.mjs");
      for (const n of [1, 2, 3, 4]) {
        const slot = path.join(cfg.worktreeRoot, `${cfg.orch.target.slotPrefix}${n}`);
        if (fs.existsSync(slot)) git(cfg.repo, ["worktree", "remove", "--force", slot], { allowFail: true });
      }
      log("slots removed. Integration branch and task branches were kept (delete with git branch -D agents/integration …).");
      if (flags.yes) {
        fs.rmSync(aoHome(), { recursive: true, force: true });
        log(`deleted ${aoHome()} (Canvas install, provider adapters, secrets).`);
      } else log(`kept ${aoHome()} — pass --yes to delete Canvas, adapters and secrets as well.`);
      return;
    }

    default:
      log(`unknown command "${cmd}"\n${HELP}`);
      process.exitCode = 2;
  }
}

/** "dur" final check: everything that must hold before a human takes over. */
function takeoverReport(C) {
  const tasks = listTasks();
  const inflight = tasks.filter((t) => ["running", "testing", "review"].includes(t.status));
  const locksDir = dirs.locks;
  const liveLeases = fs.existsSync(locksDir)
    ? fs.readdirSync(locksDir).filter((f) => f.endsWith(".lock")).filter((f) => {
        const l = readJson(path.join(locksDir, f), null);
        return l && Date.parse(l.expiresAt) > Date.now();
      })
    : [];
  const r = readRunner();
  const s = C.readSession();
  const checks = [
    ["no runner process alive", !r?.pid],
    ["no supervisor alive", !C.liveSupervisor()],
    ["no task in flight (running/testing/review)", inflight.length === 0],
    ["no live task/runner/integration lease", liveLeases.length === 0],
    ["continuous session not running", !s || s.status !== "RUNNING"],
  ];
  const sum = summarize(tasks);
  const ok = checks.every(([, v]) => v);
  return [
    "",
    ok ? "SAFE FOR HUMAN TAKEOVER" : "NOT YET SAFE — see the failing check",
    "=======================",
    ...checks.map(([n, v]) => `  ${v ? "✓" : "✗"} ${n}`),
    `  queue preserved: ${sum.total} task(s) · done ${sum.done} · ready ${sum.ready + sum.pending} · blocked ${sum.blocked}`,
    `  session: ${s ? `${s.sessionId} ${s.status}` : "none"} — "devam et" resumes from this state`,
  ].join("\n");
}

function installCanvas() {
  const cfg = loadConfig();
  const home = aoHome();
  const npm = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  const run = (prefix, pkgs) => {
    fs.mkdirSync(prefix, { recursive: true });
    const pj = path.join(prefix, "package.json");
    if (!fs.existsSync(pj)) fs.writeFileSync(pj, JSON.stringify({ name: path.basename(prefix), private: true, version: "0.0.0" }));
    const r = spawnSync(process.execPath, [npm, "install", "--prefix", prefix, "--no-audit", "--no-fund", "--save-exact", "--ignore-scripts", ...pkgs], { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`npm install failed for ${pkgs.join(" ")}`);
  };
  run(path.join(home, "canvas"), [`@openhands/agent-canvas@${cfg.orch.canvas.version}`]);
  run(path.join(home, "providers"), cfg.orch.install.providers);
  canvas.init();
  log("installed (pinned versions). Next: npm run agents:canvas:start");
}

main().catch((e) => {
  console.error(`ERROR: ${e.message}`);
  if (process.env.AO_DEBUG) console.error(e.stack);
  process.exitCode = 1;
});
