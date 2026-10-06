// Continuous autonomous supervisor — the layer ABOVE the deterministic orchestrator.
//
//   loop (while the HUMAN-granted session is RUNNING):
//     1. queue has open work            → run it through the existing runner (unchanged pipeline, gates, retries, commits)
//     2. a task is BLOCKED               → session BLOCKED (hard blocker, human decision)
//     3. queue drained                   → record the finished slice; re-analyse roadmap + commit evidence at the integration tip
//     4. discovery → mechanical check → Lead Engineer ACCEPT / REVISE (bounded) / BLOCK
//     5. ACCEPT                          → derived authorization (lineage → human session) → plan (Gemini) → Lead plan review →
//                                          mechanical lint → approve → back to 1
//     6. WAVE_COMPLETE (verified)        → canonical next wave (never a skip, never an invented wave)
//
// It never grants its own authorization, never edits the roadmap, never pushes / merges / deploys (no code path), never
// raises retry limits, and never bypasses the runner's gates. Provider outages only cause back-off. "dur" is honoured at
// every safe point; a running atomic task is finished or re-queued by the runner's own graceful stop.
import os from "node:os";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { LeaseLock, ensureDir, nowIso, readJson } from "./store.mjs";
import { listTasks } from "./tasks.mjs";
import { startRunner, stopFile } from "./runner.mjs";
import { planWave, approvePlan } from "./plan.mjs";
import { analyze, nextCanonicalWave } from "./waves.mjs";
import { ensureIntegration, ensureSlot, integrationTip, prepareSlot, releaseSlot, resolveBase } from "./worktrees.mjs";
import { minutes } from "./config.mjs";
import { providerCooldown, realKeys } from "./dispatch.mjs";
import { disposeConversations } from "./providers.mjs";
import * as C from "./continuous.mjs";
import * as D from "./discovery.mjs";

const DEFAULTS = { maxSliceRevisions: 2, maxPlanAttempts: 2, outageBackoffMinutes: [2, 5, 15, 30], maxOutageHours: 8, leaseMinutes: 3, heartbeatSeconds: 30, napSeconds: 5 };
export const supervisorSettings = (cfg) => ({ ...DEFAULTS, ...(cfg.orch.continuous ?? {}) });

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Continuous mode has no human between a proposal/plan and the queue, so the proposer/planner must be a different provider
 * from the Lead Engineer that reviews it (no Claude-proposes / Claude-accepts). null = rule switched off.
 */
export function independentPlanners(cfg, set = supervisorSettings(cfg)) {
  if (set.independentProposer === false) return null;
  const lead = new Set(cfg.orch.roles.lead?.providers ?? []);
  return cfg.orch.roles.planner.providers.filter((p) => !lead.has(p) && cfg.orch.providers[p] && cfg.orch.providers[p].enabled !== false);
}

/** A hard stop of the loop with a reason; `kind` = blocked | paused | done. */
class Halt extends Error {
  constructor(kind, info) {
    super(info.reason ?? kind);
    this.kind = kind;
    this.info = info;
  }
}

/**
 * @param deps  injectable collaborators (the self-test replaces them with deterministic fakes):
 *              { runQueue, plan, approve, propose, leadReview, sleep, slotFor }
 * @param dryRun  analyse + propose + Lead-review the next slice; authorize, plan and run NOTHING (no session needed)
 */
export async function runSupervisor(cfg, { log = console.log, deps = {}, dryRun = false, maxIterations = Infinity } = {}) {
  const set = supervisorSettings(cfg);
  const d = {
    runQueue: (opts) => startRunner(cfg, opts),
    plan: (opts) => planWave(cfg, opts),
    approve: (planId) => approvePlan(cfg, planId, { log }),
    propose: (args) => D.proposeSlice(cfg, args),
    leadReview: (args) => D.leadReviewSlice(cfg, args),
    sleep: realSleep,
    slotFor: () => {
      const slot = ensureSlot(cfg, 1);
      prepareSlot(cfg, slot, { id: "discovery" });
      return { slot, release: () => releaseSlot(cfg, slot) };
    },
    ...deps,
  };
  const policy = C.continuousPolicy(cfg);
  if (!policy) throw new Error("continuous mode is disabled by the owner (config/authorization.json › continuous.enabled)");

  if (dryRun) return discoverOnce(cfg, d, { log, policy, set, session: null, dryRun: true });

  if (!C.activeSession()) throw new Error("no active human-granted continuous session — the owner opens one with `agents:continue` (\"devam et\")");
  const owner = `supervisor-${os.hostname()}-${process.pid}`;
  const lock = new LeaseLock(C.supervisorLockFile(), owner);
  if (!lock.acquire(minutes(set.leaseMinutes), { pid: process.pid, sessionId: C.readSession().sessionId })) {
    const cur = lock.read();
    return { started: false, reason: "already-running", pid: cur?.pid };
  }
  const beat = () => {
    lock.renew(minutes(set.leaseMinutes));
    try {
      C.updateSession({ lastHeartbeat: nowIso(), supervisorPid: process.pid });
    } catch {
      /* session file is rewritten atomically; a missed beat is harmless */
    }
  };
  beat();
  const hb = setInterval(beat, set.heartbeatSeconds * 1000);
  const stopNow = () => C.stopRequested();
  let outageWaitedMs = 0;
  let outageStreak = 0;

  /** sleep in short naps so "dur" is honoured within seconds; never a busy loop (time is counted by what was slept) */
  const nap = async (ms) => {
    let left = ms;
    while (left > 0 && !stopNow()) {
      const step = Math.min(set.napSeconds * 1000, left);
      await d.sleep(step);
      left -= step;
    }
  };
  const backoff = async (why, retryAfterMs = null) => {
    if (outageWaitedMs > set.maxOutageHours * 3_600_000) throw new Halt("paused", { reason: `providers unavailable for more than ${set.maxOutageHours} h (${why}) — paused, not blocked; say "devam et" later` });
    const steps = set.outageBackoffMinutes;
    const soonest = Math.min(...realKeys(cfg.orch.providers).map((p) => providerCooldown(p)).filter(Boolean).map((c) => Date.parse(c.until) - Date.now()), Infinity);
    const wait = Math.max(60_000, Math.min(retryAfterMs ?? Infinity, Number.isFinite(soonest) ? soonest : Infinity, minutes(steps[Math.min(outageStreak, steps.length - 1)])));
    outageStreak++;
    C.recordHistory({ type: "backoff", why, waitMs: wait, streak: outageStreak });
    C.updateSession({ phase: "COOLDOWN", cooldownUntil: new Date(Date.now() + wait).toISOString(), cooldownReason: why });
    log(`[supervisor] ${why} — backing off ${Math.round(wait / 1000)}s (no attempt is spent)`);
    await nap(wait);
    outageWaitedMs += wait;
  };
  const healthy = () => {
    outageWaitedMs = 0;
    outageStreak = 0;
  };

  let result;
  try {
    for (let it = 0; it < maxIterations; it++) {
      if (stopNow()) throw new Halt("paused", { reason: C.readSession()?.stopReason ?? "stop requested by the owner" });
      if (!C.policyNow(cfg)) throw new Halt("paused", { reason: "continuous mode was switched off by the owner (authorization.json › continuous.enabled) — nothing new is authorized" });
      C.updateSession({ iterations: (C.readSession().iterations ?? 0) + 1, lastSafePoint: nowIso() });

      /* ---- 1/2: the existing queue first ------------------------------------------------- */
      let tasks = listTasks();
      const blocked = tasks.filter((t) => t.status === "blocked");
      if (blocked.length) throw new Halt("blocked", { category: "task-blocked", reason: `task(s) BLOCKED after the controlled retries: ${blocked.map((t) => `${t.id} (${t.blocker?.reason ?? "?"})`).join("; ")}`, tasks: blocked.map((t) => t.id), humanDecision: blocked[0]?.blocker?.recommendedHumanDecision ?? "inspect reports/<task>/BLOCKER.md, fix the cause, then `agents:unblock` and say \"devam et\"" });
      const open = tasks.filter((t) => !["done", "blocked"].includes(t.status));
      if (open.length) {
        C.updateSession({ phase: "RUNNING_QUEUE", activeSlice: open[0].slice, currentWave: open[0].wave });
        log(`[supervisor] running the queue: ${open.length} open task(s) of ${[...new Set(open.map((t) => t.slice))].join(", ")}`);
        const r = await d.runQueue({ log, shouldStop: stopNow });
        await disposeConversations().catch(() => {});
        C.recordHistory({ type: "runner.exit", reason: r.exitReason ?? r.reason, started: r.started });
        if (!r.started) {
          if (r.reason === "already-running") {
            await backoff("another runner holds the lease");
            continue;
          }
          throw new Halt("blocked", { category: "preflight", reason: `the runner refused to start (${r.reason}): ${(r.preflight?.checks ?? []).filter((c) => c.level === "fail").map((c) => `${c.name}: ${c.detail}`).join("; ").slice(0, 600)}` });
        }
        if (r.exitReason === "stopped") throw new Halt("paused", { reason: "stopped at a safe point (runner drained its in-flight work)" });
        if (r.exitReason === "provider-outage") {
          // provider cooldowns or the Budget/Limit Governor (budget window full): wait, never spend an attempt
          await backoff("the providers this queue needs are unavailable or out of budget", r.retryAfterMs ?? null);
          continue;
        }
        healthy();
        if (r.waveGate && r.waveGate.ok === false) throw new Halt("blocked", { category: "wave-gate-failed", reason: `wave gates failed after the slice: ${String(r.waveGate.failed ?? "").slice(0, 400)}` });
        tasks = listTasks();
        if (tasks.some((t) => t.status === "blocked")) continue; // next iteration turns it into a hard blocker
        // the runner only leaves open tasks behind on a wall-clock limit (re-run is fine); anything else means nothing in the
        // queue can progress (e.g. a dependency that does not exist) — re-starting it at once would be a busy loop
        const stuck = tasks.filter((t) => !["done", "blocked"].includes(t.status));
        if (stuck.length && r.exitReason !== "wall-clock-limit") {
          throw new Halt("blocked", { category: "queue-stuck", reason: `the runner exited (${r.exitReason}) leaving ${stuck.length} open task(s) it cannot progress: ${stuck.map((t) => `${t.id} (${t.status})`).join(", ").slice(0, 400)}`, humanDecision: "inspect the queue (agents:tasks): an open task waits on something that can never become ready; fix the queue, then say \"devam et\"" });
        }
        const finished = [...new Set(open.map((t) => t.slice))].filter((s) => tasks.filter((t) => t.slice === s).every((t) => t.status === "done"));
        if (finished.length) {
          const s = C.readSession();
          C.updateSession({ completedSlices: [...new Set([...(s.completedSlices ?? []), ...finished])], lastCompletedSlice: finished.at(-1), activeSlice: null });
          C.recordHistory({ type: "slice.completed", slices: finished, tip: integrationTip(cfg) });
          log(`[supervisor] slice(s) completed: ${finished.join(", ")}`);
        }
        continue;
      }

      /* ---- 3/4/5: discovery of the next slice -------------------------------------------- */
      const session = C.readSession();
      if ((session.completedSlices ?? []).length >= policy.maxSlicesPerSession) throw new Halt("paused", { reason: `session budget reached (${policy.maxSlicesPerSession} slices) — say "devam et" to grant another session` });
      const step = await discoverOnce(cfg, d, { log, policy, set, session, dryRun: false });
      if (step.outage) {
        await backoff(step.outage, step.retryAfterMs);
        continue;
      }
      healthy();
      if (step.halt) throw new Halt(step.halt.kind, step.halt);
      if (step.transitioned) continue; // discover the first slice of the new wave
      if (step.authorized) {
        const planned = await planAndApprove(cfg, d, { log, set, auth: step.authorized, backoff });
        if (planned.halt) throw new Halt(planned.halt.kind, planned.halt);
        continue;
      }
      if (step.alreadyDone) continue;
    }
    result = { started: true, exit: "max-iterations" };
  } catch (e) {
    if (!(e instanceof Halt)) {
      C.blockSession({ category: "supervisor-error", reason: e.message.slice(0, 600) });
      result = { started: true, exit: "blocked", blocker: { category: "supervisor-error", reason: e.message } };
      log(`[supervisor] internal error → BLOCKED: ${e.stack}`);
    } else if (e.kind === "blocked") {
      C.blockSession(e.info);
      result = { started: true, exit: "blocked", blocker: e.info };
      log(`[supervisor] HARD BLOCKER (${e.info.category}): ${e.info.reason}`);
    } else if (e.kind === "done") {
      C.pauseSession(e.info.reason);
      result = { started: true, exit: "done", reason: e.info.reason };
      log(`[supervisor] ${e.info.reason}`);
    } else {
      C.pauseSession(e.info.reason);
      result = { started: true, exit: "paused", reason: e.info.reason };
      log(`[supervisor] paused: ${e.info.reason}`);
    }
  } finally {
    clearInterval(hb);
    try {
      C.updateSession({ supervisorPid: null, lastHeartbeat: nowIso(), phase: "IDLE", stopRequested: false });
    } catch {
      /* ignore */
    }
    lock.release();
    await disposeConversations().catch(() => {});
  }
  return result;
}

/**
 * One discovery round for the active wave (or the canonical next wave after a verified transition).
 * Returns one of: { authorized } | { transitioned } | { alreadyDone } | { outage, retryAfterMs } | { halt } | (dry run) { report }.
 */
export async function discoverOnce(cfg, d, { log, policy, set, session, dryRun }) {
  resolveBase(cfg);
  ensureIntegration(cfg);
  const tip = integrationTip(cfg);
  const analysis = analyze(cfg, tip);

  // the roadmap is the source of truth: any change forces a full re-analysis (nothing proposed earlier is reused)
  if (session && session.roadmapSha256 && session.roadmapSha256 !== analysis.roadmapSha256) {
    C.recordHistory({ type: "roadmap.changed", from: session.roadmapSha256, to: analysis.roadmapSha256 });
    log("[supervisor] the roadmap changed since the last analysis — full re-analysis");
  }
  if (session) C.updateSession({ roadmapSha256: analysis.roadmapSha256, phase: "DISCOVERING" });

  // a verified transition makes the next canonical wave the working wave until its first slice is committed
  const pendingTransition = (session?.waveTransitions ?? []).find((t) => t.from === analysis.active && t.to === nextCanonicalWave(analysis, analysis.active));
  const wave = pendingTransition ? pendingTransition.to : analysis.active;
  if (session) C.updateSession({ currentWave: wave });
  const section = analysis.sections.find((s) => s.wave === wave);
  const evidence = D.gatherEvidence(cfg, tip, wave);
  const derived = C.derivedAuthorizations();

  // crash recovery / duplicate prevention: an authorized slice of this wave without commit evidence and without queued tasks
  // is resumed (planned), never proposed again
  const done = new Set(evidence.map((s) => s.slice));
  const queued = new Set(listTasks().map((t) => t.slice));
  const pending = !dryRun && C.validDerivedAuthorizations().find((a) => a.wave === wave && !done.has(a.slice) && !queued.has(a.slice));
  if (pending) {
    log(`[supervisor] resuming the already-authorized slice ${pending.slice} (no duplicate authorization)`);
    return { authorized: pending };
  }

  const expectedId = D.expectedNextSliceId(wave, evidence, [...derived, ...(cfg.auth.authorized ?? [])]);
  const plannerOrder = independentPlanners(cfg, set);
  if (plannerOrder && !plannerOrder.length) {
    const halt = { kind: "blocked", category: "no-independent-proposer", reason: `no planner provider other than the Lead Engineer (${(cfg.orch.roles.lead?.providers ?? []).join(", ")}) is configured — the Lead cannot review its own proposal`, humanDecision: "enable an independent planner provider (Gemini) or set orchestration.json › continuous.independentProposer=false consciously" };
    return dryRun ? { report: report({ analysis, wave, evidence, proposal: null, mech: null, lead: null, outcome: "WOULD BLOCK", halt }) } : { halt };
  }
  const ctx = { wave, sectionText: section.text, evidence, expectedId, ref: tip, session, policy };
  const lease = d.slotFor();
  let revision = "";
  const rounds = (set.maxSliceRevisions ?? 2) + 1;
  try {
    for (let round = 1; round <= rounds; round++) {
      log(`[supervisor] discovery round ${round}/${rounds} for wave ${wave} (next id ${expectedId ?? "none"})`);
      const prop = await d.propose({ ...ctx, revision, plannerOrder, slot: lease.slot, logDir: ensureDir(path.join(dirs.reports, "continuous", `discovery-w${wave}`)) });
      if (!prop.ok) {
        if (prop.outage) return { outage: "the proposer (planner role) is unavailable", retryAfterMs: prop.retryAfterMs };
        revision = `- your previous answer was unusable: ${prop.error ?? "no valid AO_RESULT"}`;
        continue;
      }
      const proposal = prop.result;
      const mech = D.validateProposal(cfg, { proposal, wave, expectedId, sectionText: section.text, ref: tip, policy });
      C.recordHistory({ type: "slice.proposed", round, provider: prop.provider, verdict: proposal.verdict, slice: proposal.slice?.id ?? null, problems: mech.problems, hardBlock: mech.hardBlock });
      if (mech.hardBlock) {
        const halt = { kind: "blocked", category: mech.hardBlock.category, reason: mech.hardBlock.reason, humanDecision: "the next canonical step needs a human (production / credential / external action). Decide, then say \"devam et\"." };
        return dryRun ? { report: report({ analysis, wave, evidence, proposal, mech, lead: null, outcome: "WOULD BLOCK", halt }) } : { halt };
      }
      if (mech.problems.length) {
        revision = mech.problems.map((p) => `- ${p}`).join("\n");
        continue;
      }
      const lead = await d.leadReview({ ...ctx, proposal, mechanical: mech.problems, slot: lease.slot, logDir: ensureDir(path.join(dirs.reports, "continuous", `discovery-w${wave}`)) });
      if (!lead.ok) {
        if (lead.outage) return { outage: "the Lead Engineer (Claude) is unavailable", retryAfterMs: lead.retryAfterMs };
        revision = `- the Lead Engineer could not review the previous answer (${lead.error ?? "invalid result"}); answer again`;
        continue;
      }
      const lv = lead.result;
      C.recordHistory({ type: "slice.lead", round, provider: lead.provider, verdict: lv.verdict, slice: proposal.slice?.id ?? null, issues: lv.issues ?? [], blocker: lv.blocker ?? null });
      if (lv.verdict === "BLOCK") {
        const halt = { kind: "blocked", category: lv.blocker?.category ?? "other", reason: `Lead Engineer BLOCK: ${lv.blocker?.reason ?? lv.summary}`, humanDecision: lv.blocker?.humanDecision ?? "" };
        return dryRun ? { report: report({ analysis, wave, evidence, proposal, mech, lead: lv, outcome: "WOULD BLOCK", halt }) } : { halt };
      }
      if (lv.verdict === "REVISE") {
        revision = [`The Lead Engineer rejected the previous answer:`, ...(lv.issues ?? []).map((x) => `- ${x}`), "", `### Your previous answer`, JSON.stringify(proposal)].join("\n");
        continue;
      }
      // ACCEPT
      if (proposal.verdict === "BLOCK") {
        const halt = { kind: "blocked", category: proposal.blocker?.category ?? "other", reason: `confirmed by the Lead Engineer: ${proposal.blocker?.reason}`, humanDecision: proposal.blocker?.humanDecision ?? "" };
        return dryRun ? { report: report({ analysis, wave, evidence, proposal, mech, lead: lv, outcome: "WOULD BLOCK", halt }) } : { halt };
      }
      if (proposal.verdict === "WAVE_COMPLETE") {
        return waveComplete(cfg, { analysis, wave, tip, policy, session, lead: lv, proposal, evidence, mech, dryRun, log });
      }
      const s = proposal.slice;
      if (dryRun) return { report: report({ analysis, wave, evidence, proposal, mech, lead: lv, outcome: "WOULD AUTHORIZE" }) };
      const auth = C.deriveAuthorization(cfg, {
        wave,
        slice: s.id,
        title: s.title,
        scope: s.scope,
        maxTasks: s.maxTasks,
        sourceDocs: s.sourceDocs,
        acceptanceCriteria: s.acceptanceCriteria,
        excluded: s.excluded ?? [],
        roadmapEvidence: s.roadmapEvidence,
        derivedBy: { proposer: prop.provider, leadEngineer: lead.provider, rounds: round },
        leadVerdict: { verdict: lv.verdict, summary: lv.summary, issues: lv.issues ?? [], provider: lead.provider },
        roadmapSha256: analysis.roadmapSha256,
        evidenceRef: tip,
        waveTransition: pendingTransition ?? null,
      });
      log(`[supervisor] ${auth.slice} authorized under session ${auth.parentContinuousSessionId}: ${auth.scope}`);
      C.updateSession({ activeSlice: auth.slice, phase: "PLANNING" });
      return { authorized: auth };
    }
    const halt = { kind: "blocked", category: "proposal-revisions-exhausted", reason: `no admissible next slice after ${rounds} bounded rounds: ${revision.slice(0, 500)}`, humanDecision: "read reports/continuous/ and decide the next slice manually (authorization.json) or clarify the roadmap" };
    return dryRun ? { report: report({ analysis, wave, evidence, proposal: null, mech: null, lead: null, outcome: "WOULD BLOCK", halt }) } : { halt };
  } finally {
    lease.release();
  }
}

function waveComplete(cfg, { analysis, wave, tip, policy, session, lead, proposal, evidence, mech, dryRun, log }) {
  const gate = readJson(path.join(dirs.state, `wave-${wave}-gate.json`), null);
  const gateOk = !!gate && gate.ok === true && gate.sha === tip;
  const next = nextCanonicalWave(analysis, wave);
  const transitionsSoFar = (session?.waveTransitions ?? []).length;
  let halt = null;
  if (!gateOk) halt = { kind: "blocked", category: "wave-exit-unverified", reason: `wave ${wave} claimed complete, but its wave gates have not passed at the integration tip ${tip.slice(0, 7)} (${gate ? `last gate ${gate.ok ? "PASS" : "FAIL"} at ${String(gate.sha ?? "?").slice(0, 7)}` : "no gate record"})`, humanDecision: "run the wave gates (agents:start runs them after a slice) or close the wave manually" };
  else if (next === null) halt = { kind: "done", reason: `wave ${wave} is complete and the roadmap has no further canonical wave — continuous development finished` };
  else if (!policy.allowWaveTransition) halt = { kind: "blocked", category: "wave-transition-needs-human", reason: `wave ${wave} is complete (DEV_READY verified); the standing policy does not allow an automatic move to wave ${next}` };
  else if (transitionsSoFar >= (policy.maxWaveTransitionsPerSession ?? 1)) halt = { kind: "paused", reason: `wave ${wave} complete; this session's wave-transition budget is used — say "devam et" to continue into wave ${next}` };
  if (dryRun) return { report: report({ analysis, wave, evidence, proposal, mech, lead, outcome: halt ? `WAVE COMPLETE → ${halt.kind.toUpperCase()}` : `WOULD MOVE TO WAVE ${next}`, halt }) };
  if (halt) return { halt };
  const tr = { from: wave, to: next, verifiedAt: nowIso(), gateOk: true, gateSha: tip, leadVerdict: lead.verdict, leadSummary: lead.summary, coverage: proposal.coverage };
  C.updateSession({ waveTransitions: [...(session.waveTransitions ?? []), tr], currentWave: next });
  C.recordHistory({ type: "wave.transition", ...tr });
  log(`[supervisor] wave ${wave} DEV_READY verified (gates + Lead) → continuing with the canonical next wave ${next}`);
  return { transitioned: tr };
}

async function planAndApprove(cfg, d, { log, set, auth, backoff }) {
  const attempts = set.maxPlanAttempts ?? 2;
  let lastProblem = "";
  for (let i = 1; i <= attempts; ) {
    if (C.stopRequested()) return { halt: { kind: "paused", reason: "stop requested before planning" } };
    let r;
    try {
      r = await d.plan({ wave: auth.wave, slice: auth.slice, ref: integrationTip(cfg), plannerOrder: independentPlanners(cfg, set), log });
    } catch (e) {
      if (/already has commit evidence/.test(e.message)) {
        C.recordHistory({ type: "slice.duplicate-prevented", slice: auth.slice, reason: e.message });
        return { alreadyDone: true };
      }
      if (/planner failed: no provider available|outage/i.test(e.message)) {
        await backoff("the planner is unavailable");
        continue; // an outage does not spend a plan attempt
      }
      return { halt: { kind: "blocked", category: "plan-refused", reason: `planning ${auth.slice} was refused by a deterministic guard: ${e.message.slice(0, 500)}` } };
    }
    if (r.lead?.skipped && r.lead.outage) {
      await backoff("the Lead Engineer could not review the plan (provider unavailable)");
      continue; // an outage does not spend a plan attempt
    }
    if (r.lead?.skipped) {
      // not an outage (no valid review / no lead role): a spent plan attempt, never an endless re-plan loop
      lastProblem = `the Lead Engineer did not review the plan: ${r.lead.reason ?? "?"}`;
      C.recordHistory({ type: "plan.rejected", slice: auth.slice, planId: r.planId, attempt: i, problems: [lastProblem], leadVerdict: null });
      i++;
      continue;
    }
    if (r.problems?.length || r.lead?.verdict === "REVISE") {
      lastProblem = [...(r.problems ?? []), ...(r.lead?.issues ?? [])].join(" | ");
      C.recordHistory({ type: "plan.rejected", slice: auth.slice, planId: r.planId, attempt: i, problems: r.problems ?? [], leadVerdict: r.lead?.verdict ?? null });
      i++;
      continue;
    }
    // never `acceptLeadIssues`: an unresolved REVISE is a human decision
    const a = await d.approve(r.planId);
    C.recordHistory({ type: "plan.approved", slice: auth.slice, planId: r.planId, tasks: a.added });
    log(`[supervisor] plan ${r.planId} approved: ${a.added} task(s) queued for ${auth.slice}`);
    return { approved: r.planId };
  }
  return { halt: { kind: "blocked", category: "plan-not-approvable", reason: `no lint-clean, Lead-approved plan for ${auth.slice} after ${attempts} bounded attempts: ${lastProblem.slice(0, 500)}` } };
}

function report({ analysis, wave, evidence, proposal, mech, lead, outcome, halt = null }) {
  return {
    currentWave: wave,
    activeWave: analysis.active,
    lastCompletedSlice: evidence.at(-1)?.slice ?? null,
    completedSlices: evidence.map((s) => s.slice),
    coverage: proposal?.coverage ?? [],
    proposerVerdict: proposal?.verdict ?? null,
    proposedSlice: proposal?.slice ?? null,
    mechanicalProblems: mech?.problems ?? [],
    hardBlock: mech?.hardBlock ?? null,
    lead: lead ? { verdict: lead.verdict, summary: lead.summary, issues: lead.issues ?? [] } : null,
    outcome,
    halt,
  };
}

export const stopMarker = stopFile;
