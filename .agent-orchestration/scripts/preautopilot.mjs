// `npm run agents:preautopilot` — the final pre-night-run verification, as one command with one verdict.
//
// It never develops anything. It checks the base commit / W4-G visibility, runs `npm ci` from scratch in a
// brand-new sandbox slot, the sandbox isolation test, the provider smoke tests, and the full self-test
// (including the real-provider end-to-end run on a throw-away repository). The result is written to
// state/preautopilot.json and printed as SAFE TO START AUTOPILOT / DO NOT START.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./lib/paths.mjs";
import { git, remoteSync } from "./lib/proc.mjs";
import { writeJsonAtomic } from "./lib/store.mjs";
import * as dk from "./lib/docker.mjs";
import * as wl from "./lib/worktrees.mjs";
import { preflight } from "./lib/preflight.mjs";
import { providerStatus, runOnProvider } from "./lib/providers.mjs";
import { runSandboxTest } from "./sandbox-test.mjs";
import { runSelfTest } from "./selftest.mjs";

export async function runPreAutopilot({ cfg, log }) {
  const items = [];
  const add = (name, pass, detail = "") => {
    items.push({ name, pass, detail });
    log(`  ${pass === null ? "SKIP" : pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  };

  log("BASE COMMIT / W4-G");
  const base = wl.resolveBase(cfg);
  const head = git(cfg.repo, ["rev-parse", "HEAD"]).stdout;
  const dirty = git(cfg.repo, ["status", "--porcelain"]).stdout.split("\n").filter(Boolean);
  const w4g = git(cfg.repo, ["log", "--format=%H", "--grep=W4-G", "-n", "1", head]).stdout;
  add("pinned base == current project HEAD", base.sha === head, `base ${base.sha.slice(0, 7)} · HEAD ${head.slice(0, 7)} · branch ${wl.currentBranch(cfg.repo)}`);
  {
    // continuous mode accumulates finished slices on the integration branch: every commit after the base must be an
    // orchestrator commit of a task that is DONE in the queue — anything else is a stray commit
    const tip = wl.integrationTip(cfg);
    const descends = git(cfg.repo, ["merge-base", "--is-ancestor", base.sha, tip], { allowFail: true }).code === 0;
    const commits = tip === base.sha ? [] : git(cfg.repo, ["log", "--format=%H%x09%an%x09%s", `${base.sha}..${tip}`]).stdout.split("\n").filter(Boolean);
    const { listTasks } = await import("./lib/tasks.mjs");
    const doneByCommit = new Map(listTasks().filter((t) => t.status === "done" && t.commitHash).map((t) => [t.commitHash, t.id]));
    const stray = commits.filter((l) => {
      const [h, author] = l.split("\t");
      return author !== "agent-orchestration" || !doneByCommit.has(h);
    });
    add("agents/integration = base + only orchestrator commits of DONE tasks (no stray commits)", descends && stray.length === 0, `${tip.slice(0, 7)} · ${commits.length} agent commit(s) after the base${stray.length ? ` · STRAY: ${stray.map((l) => l.slice(0, 7)).join(", ")}` : ""}`);
  }
  add("W4-G work is committed and contained in the base (cannot be regenerated)", !!w4g && git(cfg.repo, ["merge-base", "--is-ancestor", w4g, base.sha], { allowFail: true }).code === 0, w4g ? w4g.slice(0, 7) : "no W4-G commit found");
  const stray = dirty.filter((l) => !/dashboard(-full)?\.png|take-dashboard-screenshot\.ts|tatus --short/.test(l));
  add("no uncommitted project work is hidden from the agents", stray.length === 0, stray.length ? stray.slice(0, 4).join("; ") : `only ${dirty.length} unrelated artefact(s) left untracked`);

  log("\nSANDBOX + npm ci FROM SCRATCH");
  const probeCfg = { ...cfg, orch: { ...cfg.orch, target: { ...cfg.orch.target, slotPrefix: "verify-slot-" } } };
  const slot = wl.ensureSlot(probeCfg, 1, { log });
  try {
    wl.prepareSlot(probeCfg, slot, { id: "preautopilot" });
    remoteSync(slot, ["rm", "-rf", "node_modules", ".git/ao-deps-hash"]);
    const t0 = Date.now();
    const r = await wl.ensureDeps(probeCfg, slot, { log: () => {} });
    add("npm ci PASS in a fresh sandbox slot (no lockfile-drift fallback)", r.installed && !r.driftFallback, `${Math.round((Date.now() - t0) / 1000)}s${r.driftFallback ? " — FELL BACK to npm install" : ""}`);
  } catch (e) {
    add("npm ci PASS in a fresh sandbox slot (no lockfile-drift fallback)", false, e.message.slice(0, 200));
  } finally {
    try {
      wl.releaseSlot(probeCfg, slot);
    } catch {
      /* ignore */
    }
    remoteSync("/slots", ["rm", "-rf", slot]);
  }

  log("\nPREFLIGHT");
  const pf = await preflight(cfg, { log: () => {} });
  const fails = pf.checks.filter((c) => c.level === "fail");
  add("preflight (all checks)", pf.ok, fails.length ? fails.map((c) => `${c.name}: ${c.detail}`).join(" | ").slice(0, 300) : `${pf.checks.length} checks, ${pf.checks.filter((c) => c.level === "warn").length} warning(s)`);

  log("\nPROVIDERS (inside the sandbox)");
  const scratchSlot = wl.ensureSlot(probeCfg, 2, { log });
  wl.prepareSlot(probeCfg, scratchSlot, { id: "preautopilot-smoke" });
  for (const name of ["claude", "codex", "gemini"]) {
    const st = providerStatus(cfg, name);
    if (!st.available) {
      add(`${name} READY`, false, st.reason);
      continue;
    }
    const token = `${name.toUpperCase()}_OK`;
    const r = await runOnProvider(cfg, name, { cwd: scratchSlot, prompt: `Return exactly ${token} and nothing else. Do not use any tools.`, mode: "read", timeoutMs: 180_000, tag: { role: "smoke" } });
    const clean = (r.text ?? "").replace(/Warning:[^\n]*\n*/g, "").trim();
    add(`${name} READY (${token})`, r.ok && clean.includes(token), `${r.transport ?? "-"}${r.ok ? "" : " — " + (r.error ?? "").slice(0, 100)}`);
  }
  remoteSync("/slots", ["rm", "-rf", scratchSlot]);

  log("\nSANDBOX ISOLATION TEST");
  const iso = await runSandboxTest({ cfg, log: (m) => log(m) });
  add("sandbox isolation test (no failures)", iso);

  log("\nFULL SELF-TEST (mock scenarios + real providers end-to-end on a throw-away repo)");
  const st = await runSelfTest({ log: (m) => log(m), flags: { real: true } });
  add("self-test incl. real-provider end-to-end", st);

  const failed = items.filter((i) => i.pass === false);
  const verdict = failed.length === 0 ? "SAFE TO START AUTOPILOT" : "DO NOT START";
  log(`\nPRE-AUTOPILOT: ${items.filter((i) => i.pass).length}/${items.length} PASS → ${verdict}`);
  if (failed.length) log("blocking: " + failed.map((f) => f.name).join(" · "));
  writeJsonAtomic(path.join(dirs.state, "preautopilot.json"), { at: new Date().toISOString(), verdict, items });
  return failed.length === 0;
}
