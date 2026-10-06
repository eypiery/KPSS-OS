// The dispatcher loop ("night mode" is just this loop with the night guards enabled).
//
//   preflight → single-instance lease → recover orphans → loop { promote ready → claim → run } → wave gates → report
//
// Graceful stop: `agents:stop` drops state/STOP. The loop then claims nothing new, lets in-flight
// tasks reach a safe point (up to timeouts.gracefulStopMinutes), then aborts them; aborted tasks are
// re-queued with their attempt refunded. `--now` skips the grace period. No process is hard-killed
// mid-commit: git operations are short and atomic.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { dirs } from "./paths.mjs";
import { LeaseLock, ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { claimNext, listTasks, logEvent, recoverOrphans, resolveReadiness, summarize } from "./tasks.mjs";
import { Semaphore, processTask } from "./pipeline.mjs";
import { analyze, readAtRef } from "./waves.mjs";
import { ensureIntegration, integrationTip, resolveBase, ensureSlot, prepareSlot, releaseSlot, ensureDeps, changedFiles } from "./worktrees.mjs";
import { runGates, levelGateIds, formatGateFailure } from "./gates.mjs";
import { minutes } from "./config.mjs";
import { preflight } from "./preflight.mjs";
import { writeRunReport } from "./report.mjs";
import { disposeConversations } from "./providers.mjs";
import * as G from "./governor.mjs";

export const stopFile = () => path.join(dirs.state, "STOP");
export const runnerFile = () => path.join(dirs.state, "runner.json");
const runnerLock = (owner) => new LeaseLock(path.join(ensureDir(dirs.locks), "runner.lock"), owner);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));


export function requestStop({ now = false } = {}) {
  ensureDir(dirs.state);
  fs.writeFileSync(stopFile(), JSON.stringify({ at: nowIso(), now }));
}

export function readRunner() {
  return readJson(runnerFile(), null);
}

/**
 * @param shouldStop optional callback polled with the STOP marker (the continuous supervisor passes its session's "dur"
 *                   flag, because a runner start clears a stale STOP marker)
 */
export async function startRunner(cfg, { dryRun = false, log = console.log, shouldStop = null } = {}) {
  const owner = `runner-${os.hostname()}-${process.pid}`;
  const lock = runnerLock(owner);
  const startedAt = Date.now();

  /* ---- preflight ---------------------------------------------------------------- */
  const pf = await preflight(cfg, { log });
  if (!pf.ok) {
    log(`PREFLIGHT FAILED:\n${pf.checks.filter((c) => c.level === "fail").map((c) => `  ✗ ${c.name}: ${c.detail}`).join("\n")}`);
    return { started: false, reason: "preflight", preflight: pf };
  }
  if (dryRun) return { started: false, reason: "dry-run", preflight: pf };

  if (!lock.acquire(minutes(2), { pid: process.pid })) {
    const cur = lock.read();
    log(`another runner is active (pid ${cur?.pid}); refusing to start a second one`);
    return { started: false, reason: "already-running" };
  }
  fs.rmSync(stopFile(), { force: true });

  const base = resolveBase(cfg);
  ensureIntegration(cfg);
  const orphans = recoverOrphans(cfg.orch.retry.maxAttempts);
  if (orphans.length) log(`recovered ${orphans.length} orphaned task(s): ${orphans.join(", ")}`);

  const analysis = analyze(cfg, base.sha);
  const specCache = new Map();
  const spec = (wave) => {
    if (!specCache.has(wave)) {
      const s = analysis.sections.find((x) => x.wave === wave);
      if (!s) throw new Error(`wave ${wave} not found in roadmap`);
      specCache.set(wave, { text: s.text, sha256: analysis.roadmapSha256 });
    }
    return specCache.get(wave);
  };
  spec.ref = base.sha;

  const abort = new AbortController();
  const active = new Map(); // taskId -> { step, startedAt, slot, provider, worker }
  const freeSlots = Array.from({ length: cfg.orch.concurrency.implementers }, (_, i) => i + 1);
  // the Budget/Limit Governor's worker floor: one task = one worker = one slot, per-provider caps, independent work only
  const pool = new G.WorkerPool(cfg, cfg.orch.concurrency.implementers);
  const gov = G.governorSettings(cfg);
  const ctx = {
    cfg,
    log,
    pool,
    signal: abort.signal,
    verifySem: new Semaphore(cfg.orch.concurrency.verifiers),
    spec,
    integrationTip: () => integrationTip(cfg),
    onStep: (id, step) => {
      const a = active.get(id);
      if (a) a.step = step;
    },
  };

  const heartbeat = () => {
    lock.renew(minutes(2));
    writeJsonAtomic(runnerFile(), {
      pid: process.pid,
      owner,
      startedAt: new Date(startedAt).toISOString(),
      heartbeatAt: nowIso(),
      stopping: stopping,
      activeWave: analysis.active,
      base: base.sha,
      active: [...active].map(([id, a]) => ({ id, step: a.step, slot: a.slot, provider: pool.get(id)?.provider ?? a.provider ?? null, worker: pool.get(id)?.workerId ?? null, since: new Date(a.startedAt).toISOString() })),
      summary: summarize(),
    });
  };

  let stopping = false;
  let stopDeadline = Infinity;
  let consecutiveBlocked = 0;
  let outageStreak = 0;
  const outcomes = [];
  const onSignal = () => {
    if (!stopping) {
      stopping = true;
      stopDeadline = Date.now() + minutes(cfg.orch.timeouts.gracefulStopMinutes);
      log("stop requested (signal) — finishing in-flight work, claiming nothing new");
    } else abort.abort();
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  log(`runner started · active wave ${analysis.active} · base ${base.sha.slice(0, 7)} · implementers=${cfg.orch.concurrency.implementers}`);
  logEvent("runner.start", { pid: process.pid, wave: analysis.active });
  const hbTimer = setInterval(heartbeat, 15_000);
  heartbeat();

  let exitReason = "queue-drained";
  let retryAfterMs = null;
  try {
    for (;;) {
      // stop marker
      const stop = readJson(stopFile(), null) ?? (shouldStop?.() ? { now: false } : null);
      if (stop && !stopping) {
        stopping = true;
        stopDeadline = stop.now ? Date.now() : Date.now() + minutes(cfg.orch.timeouts.gracefulStopMinutes);
        log(`stop requested via marker${stop.now ? " (immediate)" : ""}`);
      }
      if (stopping && Date.now() > stopDeadline && !abort.signal.aborted) {
        log("grace period over — aborting in-flight agents (tasks are re-queued, attempts refunded)");
        abort.abort();
      }
      // night guards
      if (cfg.orch.night.enabled) {
        if (Date.now() - startedAt > cfg.orch.night.maxWallClockHours * 3_600_000 && !stopping) {
          stopping = true;
          stopDeadline = Date.now() + minutes(cfg.orch.timeouts.gracefulStopMinutes);
          exitReason = "wall-clock-limit";
          log(`wall-clock limit (${cfg.orch.night.maxWallClockHours} h) reached — winding down`);
        }
        if (consecutiveBlocked >= cfg.orch.night.stopOnConsecutiveBlocked && !stopping) {
          stopping = true;
          stopDeadline = Date.now() + minutes(cfg.orch.timeouts.gracefulStopMinutes);
          exitReason = "consecutive-blocked";
          log(`${consecutiveBlocked} tasks blocked in a row — stopping for human review`);
        }
        if (outageStreak >= cfg.orch.night.stopOnConsecutiveProviderOutages && !stopping) {
          stopping = true;
          stopDeadline = Date.now() + minutes(cfg.orch.timeouts.gracefulStopMinutes);
          exitReason = "provider-outage";
          log("all providers repeatedly unavailable — stopping safely");
        }
      }

      if (!stopping) {
        resolveReadiness();
        const waits = new Map();
        while (freeSlots.length) {
          // the governor admits a task BEFORE any slot or agent is opened: independence, worker caps, cooldowns, budget
          const admitted = new Map();
          const claim = claimNext(owner, minutes(cfg.orch.timeouts.leaseMinutes), {
            accept: (t) => {
              const a = G.admitTask(cfg, t, { pool });
              if (!a.ok) {
                waits.set(t.id, a);
                G.noteWait(t.id, a);
                return false;
              }
              admitted.set(t.id, a);
              return true;
            },
          });
          if (!claim) break;
          const a = admitted.get(claim.task.id);
          const seat = pool.reserve({ id: claim.task.id, allowedFiles: claim.task.allowedFiles, workers: claim.task.dispatch?.workers ?? null }, a.provider ?? "unrouted", { exclusive: a.exclusive });
          if (!seat.ok) {
            claim.lock.release();
            break;
          }
          G.clearWait(claim.task.id);
          const slotN = freeSlots.shift();
          active.set(claim.task.id, { step: "claimed", startedAt: Date.now(), slot: slotN, provider: a.provider });
          if (seat.workerId) log(`[${claim.task.id}] worker ${seat.workerId} (slot-${slotN})`);
          processTask(ctx, claim, slotN)
            .then((res) => {
              outcomes.push({ id: claim.task.id, ...res });
              if (res.outcome === "blocked") consecutiveBlocked++;
              else if (res.outcome === "done") {
                consecutiveBlocked = 0;
                outageStreak = 0;
              }
              if (res.outcome === "outage") {
                outageStreak++;
                if (res.retryAfterMs) retryAfterMs = res.retryAfterMs;
              }
            })
            .catch((e) => log(`[${claim.task.id}] pipeline crashed: ${e.stack}`))
            .finally(() => {
              pool.release(claim.task.id);
              active.delete(claim.task.id);
              freeSlots.push(slotN);
              heartbeat();
            });
        }
        // Nothing runs and every ready task waits for a provider (cooldown / budget): a long wait is handed back to the
        // caller (the supervisor backs off and shows COOLDOWN) instead of idling here; a short one is simply polled.
        if (!active.size) {
          const now = Date.now();
          const ready = listTasks().filter((t) => t.status === "ready");
          const deferred = ready.filter((t) => t.notBefore && Date.parse(t.notBefore) > now);
          const avail = ready.filter((t) => waits.get(t.id)?.kind === "availability");
          if (ready.length && deferred.length + avail.length === ready.length) {
            const soonest = Math.min(...deferred.map((t) => Date.parse(t.notBefore) - now), ...avail.map((t) => waits.get(t.id).retryAfterMs ?? 60_000));
            if (soonest > minutes(gov.idleWaitMinutes)) {
              exitReason = "provider-outage";
              retryAfterMs = soonest;
              log(`every ready task waits for a provider (${[...avail.map((t) => `${t.id}: ${waits.get(t.id).reason}`), ...deferred.map((t) => `${t.id}: back-off until ${t.notBefore}`)].join("; ").slice(0, 400)}) — handing back for ${Math.round(soonest / 60_000)} min`);
              break;
            }
          }
        }
      }

      const tasks = listTasks();
      const open = tasks.filter((t) => !["done", "blocked"].includes(t.status));
      if (!active.size && (stopping || !open.length)) {
        if (!stopping && !tasks.length) exitReason = "no-tasks";
        else if (stopping && exitReason === "queue-drained") exitReason = "stopped";
        break;
      }
      // only waiting on provider back-off / dependencies of blocked tasks → idle sleeping is fine,
      // but if nothing can ever become ready (all remaining depend on blocked ones) stop.
      if (!active.size && !stopping) {
        const done = new Set(tasks.filter((t) => t.status === "done").map((t) => t.id));
        const blocked = new Set(tasks.filter((t) => t.status === "blocked").map((t) => t.id));
        const stuck = open.every((t) => t.status === "pending" && t.dependencies.some((d) => blocked.has(d) || (!done.has(d) && !tasks.find((x) => x.id === d))));
        if (open.length && stuck) {
          exitReason = "remaining-tasks-depend-on-blocked";
          break;
        }
      }
      await sleep(cfg.orch.night.pollSeconds * 1000);
    }

    /* ---- wave gate, only when the whole approved plan is done ------------------------ */
    const finalTasks = listTasks();
    let waveGate = null;
    if (finalTasks.length && finalTasks.every((t) => t.status === "done") && !stopping) {
      waveGate = await runWaveGate(cfg, ctx, finalTasks, log);
    }
    const report = writeRunReport(cfg, { startedAt, exitReason, outcomes, waveGate, analysis, base });
    log(`runner finished: ${exitReason} · report ${report.file}`);
    logEvent("runner.stop", { reason: exitReason });
    return { started: true, exitReason, report: report.file, waveGate, ...(exitReason === "provider-outage" && retryAfterMs ? { retryAfterMs } : {}) };
  } finally {
    clearInterval(hbTimer);
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await disposeConversations().catch(() => {});
    writeJsonAtomic(runnerFile(), { ...(readRunner() ?? {}), pid: null, stoppedAt: nowIso(), active: [], stopping: false });
    lock.release();
  }
}

async function runWaveGate(cfg, ctx, tasks, log) {
  // the queue keeps finished slices of earlier waves after a continuous wave transition: label by the newest wave
  const wave = Math.max(...tasks.map((t) => t.wave));
  const slotN = 1;
  const slot = ensureSlot(cfg, slotN);
  const base = integrationTip(cfg);
  prepareSlot(cfg, slot, { id: "wave-gate" });
  await ensureDeps(cfg, slot, { log });
  const baseSha = resolveBase(cfg).sha;
  const changed = changedFiles(slot, baseSha).filter((f) => f.status !== "D").map((f) => f.path);
  const ids = levelGateIds(cfg, "wave");
  const logDir = ensureDir(path.join(dirs.reports, `wave-${wave}-gate`));
  log(`wave ${wave}: all ${tasks.length} tasks done → running ${ids.length} wave gates at ${base.slice(0, 7)}`);
  const r = await runGates(cfg, { cwd: slot, ids, changed, baseSha, logDir, onGate: (id, st) => log(`  wave gate ${id}: ${st}`) });
  releaseSlot(cfg, slot);
  const summary = { at: nowIso(), wave: wave, sha: base, ok: r.ok, results: r.results.map(({ tail, ...x }) => x), failed: r.failed ? formatGateFailure(r.failed) : null };
  writeJsonAtomic(path.join(dirs.state, `wave-${wave}-gate.json`), summary);
  return summary;
}
