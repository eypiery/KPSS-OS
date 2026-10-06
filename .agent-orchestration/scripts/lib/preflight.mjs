// Preflight: every precondition for a safe unattended run, as explicit checks.
// level: ok | warn | fail  (any `fail` blocks `agents:start`).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { git } from "./proc.mjs";
import { dirs } from "./paths.mjs";
import { readJson } from "./store.mjs";
import { analyze, readAtRef } from "./waves.mjs";
import { currentBranch, resolveBase } from "./worktrees.mjs";
import { providerStatus, agyLoggedIn, agyModels, detectCliCaps } from "./providers.mjs";
import { validateGovernor, governorSnapshot, renderBudgetLine } from "./governor.mjs";
import { validateRouting } from "./router.mjs";
import { healthReport, providerOrder, providerCooldown, realKeys } from "./dispatch.mjs";
import * as canvas from "../canvas/canvas.mjs";
import * as dk from "./docker.mjs";

const PROTECTED_BRANCHES = ["main", "master", "production", "prod", "release"];

function freeBytes(dir) {
  try {
    const drive = path.parse(path.resolve(dir)).root.replace(/\\$/, "");
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-PSDrive -Name '${drive[0]}').Free`], { encoding: "utf8", windowsHide: true });
    return Number(out.trim());
  } catch {
    return null;
  }
}

export async function preflight(cfg, { log = () => {}, offline = false } = {}) {
  const checks = [];
  const add = (level, name, detail) => checks.push({ level, name, detail });

  /* ---- toolchain ------------------------------------------------------------------ */
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  add(nodeMajor >= 24 ? "ok" : "fail", "node", `v${process.versions.node} (Agent Canvas needs ≥ 24)`);
  try {
    add("ok", "git", git(cfg.repo, ["--version"]).stdout);
  } catch (e) {
    add("fail", "git", e.message);
  }

  /* ---- git safety ----------------------------------------------------------------- */
  const integ = cfg.orch.target.integrationBranch;
  if (PROTECTED_BRANCHES.includes(integ)) add("fail", "integration-branch", `"${integ}" is a protected branch name; agents must never work there`);
  else add("ok", "integration-branch", `${integ} (local only)`);
  if (cfg.orch.git.push || cfg.orch.git.mergeToUserBranches) add("fail", "git-policy", "push/mergeToUserBranches must be false");
  else add("ok", "git-policy", "push=false, mergeToUserBranches=false (no code path exists for either)");
  const remotes = git(cfg.repo, ["remote", "-v"], { allowFail: true }).stdout.split("\n").filter((l) => l.includes("(push)")).length;
  add("ok", "remote", remotes ? `${remotes} push remote(s) exist but the orchestrator never invokes push` : "no push remote");
  const userBranch = currentBranch(cfg.repo);
  const dirty = git(cfg.repo, ["status", "--porcelain"]).stdout.split("\n").filter(Boolean).length;
  add(dirty ? "warn" : "ok", "developer-checkout", `branch ${userBranch}; ${dirty} uncommitted change(s) there are NEVER touched and are invisible to agents (they work from the pinned base commit)`);
  const wl = git(cfg.repo, ["worktree", "list", "--porcelain"]).stdout;
  add("ok", "worktrees", `${(wl.match(/^worktree /gm) ?? []).length} registered worktrees; agent slots live under ${cfg.worktreeRoot}`);
  if (cfg.worktreeRoot.length > 40) add("warn", "worktree-root", `long root (${cfg.worktreeRoot.length} chars) — LongPathsEnabled=0 hosts break at 260`);

  /* ---- source of truth ------------------------------------------------------------ */
  let base;
  try {
    base = resolveBase(cfg);
    const analysis = analyze(cfg, base.sha);
    add(analysis.waves.length ? "ok" : "fail", "roadmap", `${analysis.waves.length} waves parsed from ${cfg.orch.sourceOfTruth.roadmap}; active wave ${analysis.active}${analysis.active !== analysis.activeInferred ? " (override)" : " (inferred from git slice evidence)"}`);
    for (const f of [...cfg.orch.sourceOfTruth.companions, ...cfg.orch.sourceOfTruth.ruleFiles]) {
      const ok = git(cfg.repo, ["cat-file", "-e", `${base.sha}:${f}`], { allowFail: true }).code === 0;
      add(ok ? "ok" : "warn", "source-doc", `${f} ${ok ? "present" : "MISSING at base"}`);
    }
    // gates must reference real package.json scripts (no invented commands)
    const pkg = JSON.parse(readAtRef(cfg.repo, base.sha, "package.json"));
    const bad = [];
    for (const [id, g] of Object.entries(cfg.gates.gates)) {
      if (g.run[0] === "npm" && g.run[1] === "run" && !pkg.scripts[g.run[2]]) bad.push(`${id}→${g.run[2]}`);
      if (g.run[0] === "npm" && g.run[1] === "test" && !pkg.scripts.test) bad.push(`${id}→test`);
    }
    add(bad.length ? "fail" : "ok", "gate-commands", bad.length ? `gates reference missing npm scripts: ${bad.join(", ")}` : `all ${Object.keys(cfg.gates.gates).length} gates map to real package.json scripts/binaries`);
  } catch (e) {
    add("fail", "roadmap", e.message);
  }

  /* ---- authorization / queue ------------------------------------------------------- */
  const authCount = cfg.auth.authorized?.length ?? 0;
  add(authCount ? "ok" : "warn", "authorization", authCount ? cfg.auth.authorized.map((a) => `W${a.wave}${a.slice ? "/" + a.slice : ""}`).join(", ") + " authorized" : "no wave/slice authorized yet — nothing will be planned or run (by design)");
  {
    const C = await import("./continuous.mjs");
    const pol = C.continuousPolicy(cfg);
    const s = C.activeSession();
    const derived = C.validDerivedAuthorizations();
    add("ok", "continuous", pol ? `standing policy enabled (≤ ${pol.maxSlicesPerSession} slices/session, ≤ ${pol.maxTasksPerSlice} tasks/slice, wave transition ${pol.allowWaveTransition ? "allowed" : "human only"}); session ${s ? `${s.sessionId} RUNNING (granted by ${s.grantedBy}); ${derived.length} derived slice authorization(s)` : "none active"}` : "continuous mode disabled by the owner");
  }
  const tasksDir = path.join(dirs.queue, "tasks");
  const queued = fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).filter((f) => f.endsWith(".json")).length : 0;
  add("ok", "queue", `${queued} task(s) in queue`);

  /* ---- sandbox (where agents and gates run) ------------------------------------------ */
  const sb = cfg.orch.sandbox ?? { mode: "none" };
  if (sb.requireSandbox && !dk.isDocker(cfg)) add("fail", "sandbox", "sandbox.requireSandbox is true but sandbox.mode is not 'docker': agents would run with the developer's full user rights");
  if (dk.isDocker(cfg)) {
    if (!dk.dockerAvailable()) add("fail", "sandbox-docker", "Docker daemon is not reachable — start Docker Desktop");
    else if (!dk.imagePresent(cfg)) add("fail", "sandbox-image", `image ${sb.image} missing — run: npm run agents:sandbox:build`);
    else {
      try {
        dk.ensureContainer(cfg);
        const audit = dk.auditContainer(cfg);
        const bad = audit.filter((c) => !c.ok);
        add(bad.length ? "fail" : "ok", "sandbox-hardening", bad.length ? "FAILED: " + bad.map((c) => `${c.name} (${c.detail})`).join("; ") : `container ${sb.container}: ${audit.map((c) => c.name).slice(1, 8).join(", ")}`);
        const logins = dk.loginState(cfg);
        for (const [who, ok] of Object.entries(logins)) add(ok ? "ok" : "warn", `sandbox-login:${who}`, ok ? "logged in inside the container" : `NOT logged in inside the container — run: npm run agents:sandbox:login -- ${who}`);
      } catch (e) {
        add("fail", "sandbox-container", e.message);
      }
    }
    add("warn", "sandbox-gemini", "Gemini/agy cannot be containerised (login lives in the Windows Credential Manager): it never touches a slot — it reads text only (empty workspace, headless plan mode) and its work arrives as a PATCH that the orchestrator validates and applies; application-level, not kernel-enforced isolation");
  }

  /* ---- Agent Canvas ---------------------------------------------------------------- */
  const usesCanvas = !dk.isDocker(cfg) && realKeys(cfg.orch.providers).map((k) => cfg.orch.providers[k]).some((p) => p.transport === "canvas" && p.enabled);
  if (usesCanvas && !offline) {
    const v = canvas.installedVersion();
    add(v === cfg.orch.canvas.version ? "ok" : "fail", "canvas-install", `installed ${v ?? "none"}, expected ${cfg.orch.canvas.version}`);
    const st = await canvas.status();
    if (!st.healthy) {
      // a provider with a CLI fallback can still run; but flag it loudly
      add("fail", "canvas-health", "Agent Canvas is not running — start it with: npm run agents:canvas:start");
    } else {
      add("ok", "canvas-health", `healthy at ${st.url}`);
      const b = await canvas.verifyBinding();
      add(b.ok ? "ok" : "fail", "canvas-localhost-only", b.ok ? `all ${b.listeners.length} listeners on 127.0.0.1; unreachable from ${b.lanIps.length} LAN/virtual adapters` : `EXPOSED: ${[...b.exposed.map((x) => `${x.address}:${x.port}`), ...b.reachableOnLan].join(", ")}`);
    }
  }

  /* ---- providers ------------------------------------------------------------------- */
  const health = healthReport(cfg);
  for (const [name, h] of Object.entries(health)) {
    if (h.available) add(h.cooldown ? "warn" : "ok", `provider:${name}`, `${(h.transports ?? [h.transport]).join("+")}${h.cooldown ? ` — cooling down until ${h.cooldown.until} (${h.cooldown.kind})` : ""}`);
    else add(h.needsLogin ? "warn" : "warn", `provider:${name}`, `${h.reason}`);
  }
  for (const role of realKeys(cfg.orch.roles)) {
    const order = providerOrder(cfg, role).filter((p) => providerStatus(cfg, p).available && !providerCooldown(p));
    // the Lead Engineer is advisory (plan review, triage): without it an approved queue still runs on the mechanical rules,
    // and work that needs Claude (HIGH/CRITICAL) simply waits as an outage — so a missing Lead is a warning, not a blocker
    const missing = role === "lead" ? "warn" : "fail";
    add(order.length ? "ok" : missing, `role:${role}`, order.length ? `available providers: ${order.join(" → ")}` : role === "lead" ? "no Lead Engineer provider available: plans cannot be reviewed/classified and failures are not triaged (mechanical routing and escalation still apply)" : "NO available provider for this role");
  }

  /* ---- routing policy + model pins ---------------------------------------------------- */
  // the policy audit describes the production provider set; a mock-only configuration (self-test) has nothing to audit
  const realProviders = realKeys(cfg.orch.providers).filter((k) => cfg.orch.providers[k].transport !== "mock");
  const rv = realProviders.length ? validateRouting(cfg) : [];
  const badRouting = rv.filter((x) => !x.ok);
  if (rv.length) add(badRouting.length ? "fail" : "ok", "routing-policy", badRouting.length ? `violated: ${badRouting.map((x) => x.name + (x.detail ? ` (${x.detail})` : "")).join("; ")}` : `${rv.length} policy checks (Lead = Claude · Gemini first for planning/review/spec · Codex never the default · Gemini/Codex ×2 → Claude)`);
  /* ---- Claude Manager + Budget/Limit Governor ------------------------------------------ */
  const gv = validateGovernor(cfg);
  const badGov = gv.filter((x) => !x.ok);
  add(badGov.length ? "fail" : "ok", "governor-policy", badGov.length ? `violated: ${badGov.map((x) => x.name + (x.detail ? ` (${x.detail})` : "")).join("; ")}` : `${gv.length} checks (Claude Manager read-only · worker caps · budget + Manager reserve · depth tables)`);
  add("ok", "budget", renderBudgetLine(governorSnapshot(cfg)));
  if (realProviders.length && !offline) {
    const caps = detectCliCaps(cfg);
    const flags = [caps.claude ? `claude --effort ${caps.claude.effort ? "supported" : "NOT supported (effort profiles ignored)"}` : null, caps.codex ? `codex reasoning effort ${caps.codex.reasoningEffort ? "supported" : "NOT supported (effort profiles ignored)"}` : null].filter(Boolean);
    if (flags.length) add("ok", "cli-capabilities", flags.join(" · "));
  }

  const gem = cfg.orch.providers.gemini;
  if (gem?.enabled !== false && gem?.agy && agyLoggedIn()) {
    const have = new Set(agyModels());
    const want = [...new Set([gem.agy.models?.standard, gem.agy.models?.light, gem.agy.model].filter(Boolean))];
    const missing = want.filter((m) => !have.has(m));
    add(missing.length ? "fail" : "ok", "gemini-model-pin", missing.length ? `pinned Gemini model(s) not offered by \`agy models\`: ${missing.join(", ")}` : `${want.join(" + ")} are offered by this Antigravity account`);
  }

  /* ---- environment ------------------------------------------------------------------ */
  const free = freeBytes(cfg.worktreeRoot);
  if (free !== null) add(free > 15 * 2 ** 30 ? "ok" : free > 6 * 2 ** 30 ? "warn" : "fail", "disk", `${(free / 2 ** 30).toFixed(1)} GB free on the worktree drive (slots need ~1.5 GB each incl. node_modules)`);
  try {
    execFileSync("docker", ["info", "--format", "{{.ServerVersion}}"], { stdio: "pipe", windowsHide: true, timeout: 15000 });
    add("ok", "docker", "daemon reachable (needed only for spring:test / Testcontainers at the final level)");
  } catch {
    add("warn", "docker", "daemon not reachable — final-level Spring/Testcontainers gates cannot run");
  }
  add(process.env.JAVA_HOME ? "ok" : "warn", "java", process.env.JAVA_HOME ? "JAVA_HOME set (spring:check)" : "JAVA_HOME missing — spring gates will fail");

  const runner = readJson(path.join(dirs.state, "runner.json"), null);
  if (runner?.pid && runner.heartbeatAt && Date.now() - Date.parse(runner.heartbeatAt) < 120_000) add("warn", "runner", `another runner (pid ${runner.pid}) heartbeat is fresh`);

  const ok = !checks.some((c) => c.level === "fail");
  for (const c of checks) log(`  ${c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✗"} ${c.name}: ${c.detail}`);
  return { ok, checks };
}
