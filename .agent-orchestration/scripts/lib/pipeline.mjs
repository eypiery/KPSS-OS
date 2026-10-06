// One task, end to end:
//   claim → slot → IMPLEMENT → scope guard → TASK GATES → TESTER → REVIEWER ∥ SPEC GUARDIAN
//        → source-of-truth check → commit → integrate (local ff) → DONE
// Any failure becomes feedback for the next attempt; after maxAttempts the task is BLOCKED.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { ensureDir, nowIso, writeJsonAtomic } from "./store.mjs";
import { transition, logEvent, saveTask } from "./tasks.mjs";
import { minutes } from "./config.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip, taskVars, feedbackBlock, gateSummary } from "./roles.mjs";
import { readJson } from "./store.mjs";
import { checkScope, changedFilesMatching, isTestFile } from "./scope.mjs";
import { runGates, profileGateIds, formatGateFailure } from "./gates.mjs";
import { matchesAny } from "./glob.mjs";
import { ensureSlot, prepareSlot, releaseSlot, ensureDeps, changedFiles, diffText, commitTask, integrate } from "./worktrees.mjs";
import { captureTree, diffAgainstSnapshot, restorePaths } from "./tree.mjs";
import { readAtRef, sha256 } from "./waves.mjs";
import { routeTask, beginExecution, endExecution, dropExecution, failuresByProvider, isPatchProvider } from "./router.mjs";
import { buildFileContext, limitsOf, specFor, clipText } from "./context.mjs";
import { PATCH_FORMAT_HELP } from "./patch.mjs";
import { managerTriage } from "./manager.mjs";
import * as G from "./governor.mjs";
import { buildHandoff, writeHandoff, handoffBlock, nextDependencyOf } from "./handoff.mjs";
import { diffStat } from "./worktrees.mjs";

const verdictSchema = () => readJson(path.join(dirs.schemas, "verdict.schema.json"));
const sub = (name) => ({ ...verdictSchema(), ...verdictSchema().definitions[name], definitions: verdictSchema().definitions });

export class Semaphore {
  constructor(n) {
    this.n = n;
    this.q = [];
  }
  async run(fn) {
    if (this.n <= 0) await new Promise((r) => this.q.push(r));
    else this.n--;
    try {
      return await fn();
    } finally {
      const next = this.q.shift();
      if (next) next();
      else this.n++;
    }
  }
}

class StepFailure extends Error {
  constructor(kind, feedback, extra = {}) {
    super(feedback);
    this.kind = kind; // "retry" | "block" | "requeue"
    this.feedback = feedback;
    Object.assign(this, extra);
  }
}

const attemptDir = (task) => ensureDir(path.join(dirs.reports, task.id, `attempt-${task.attemptCount}`));

function record(task, name, data) {
  writeJsonAtomic(path.join(attemptDir(task), `${name}.json`), { at: nowIso(), ...data });
}

function blockerReport(task, blocker) {
  const dir = ensureDir(path.join(dirs.reports, task.id));
  const lines = [
    `# BLOCKED — ${task.id}: ${task.title}`,
    "",
    `- wave: ${task.wave}   slice: ${task.slice ?? "-"}   category: **${blocker.category}**   at: ${blocker.at}`,
    `- attempts: ${task.attemptCount}`,
    "",
    "## Reason",
    blocker.reason,
    "",
    "## Error / last feedback",
    "```",
    clip(blocker.error ?? "", 6000),
    "```",
    "",
    "## Attempts tried",
    ...(blocker.attemptsTried ?? []).map((a) => `- attempt ${a.attempt}: ${a.outcome}${a.provider ? ` (${a.provider})` : ""} — ${(a.feedback ?? "").split("\n")[0].slice(0, 200)}`),
    "",
    "## Files involved",
    ...(blocker.files ?? []).map((f) => `- ${f}`),
    "",
    "## Recommended human decision",
    blocker.recommendedHumanDecision,
    "",
    `Unblock with: \`npm run agents:unblock -- ${task.id}\` after deciding.`,
  ];
  fs.writeFileSync(path.join(dir, "BLOCKER.md"), lines.join("\n"));
}

function attemptsLog(task) {
  const dir = path.join(dirs.reports, task.id);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((d) => d.startsWith("attempt-"))
    .sort()
    .map((d) => {
      const j = readJson(path.join(dir, d, "outcome.json"), null);
      return j ? { attempt: Number(d.slice(8)), ...j } : null;
    })
    .filter(Boolean);
}

function applyBlock(task, { category, reason, error, files = [], recommended }) {
  const blocker = {
    reason,
    category,
    error: error ?? reason,
    attemptsTried: attemptsLog(task),
    files,
    recommendedHumanDecision: recommended,
    at: nowIso(),
  };
  transition(task, "blocked", { blocker, completedAt: null }, `${category}: ${reason}`.slice(0, 200));
  blockerReport(task, blocker);
  logEvent("task.blocked", { id: task.id, category });
}

/**
 * Run the full pipeline for a claimed task inside slot `slotN`.
 * @param ctx { cfg, log, signal, stopRequested(), verifySem, spec(wave)->{text,sha256,ref}, onStep(id, step) }
 */
export async function processTask(ctx, claim, slotN) {
  const { cfg, log } = ctx;
  const task = claim.task;
  const maxAttempts = cfg.orch.retry.maxAttempts;
  const ttl = minutes(cfg.orch.timeouts.leaseMinutes);
  const renew = setInterval(() => claim.lock.renew(ttl), cfg.orch.timeouts.leaseRenewSeconds * 1000);
  const step = (s, extra) => ctx.onStep?.(task.id, s, extra);
  let slot;
  let base;
  let implementerProvider = null;
  let route = null;
  const hand = {}; // what this worker did — becomes the structured handoff when the attempt ends

  try {
    task.attemptCount += 1;
    transition(task, "running", { startedAt: task.startedAt ?? nowIso(), attemptCount: task.attemptCount }, `attempt ${task.attemptCount}/${maxAttempts}`);
    log(`[${task.id}] attempt ${task.attemptCount}/${maxAttempts} → slot-${slotN}`);

    step("prepare");
    slot = ensureSlot(cfg, slotN);
    const prep = prepareSlot(cfg, slot, task);
    base = prep.base;
    task.branch = prep.branch;
    saveTask(task);
    await ensureDeps(cfg, slot, { log: (m) => log(`[${task.id}] ${m}`) });

    const spec = ctx.spec(task.wave);
    const lim = limitsOf(cfg);
    // every model gets only the part of the wave text that concerns THIS task (the guardian a larger slice: fidelity is its job)
    const specExcerpt = specFor(task, spec.text, lim.specExcerptChars);
    const specForReviewer = specFor(task, spec.text, lim.reviewerSpecChars);
    const specForGuardian = specFor(task, spec.text, lim.guardianSpecChars);

    /* ------------------------------------------------------------ route ------------ */
    // class → provider order. The Lead Engineer's classification is raised (never lowered) by the deterministic risk floor;
    // failures of an earlier attempt may already have escalated the task (Gemini/Codex ×2 → Claude).
    route = routeTask(cfg, task);
    let fileCtx = null;
    if (route.order.some((p) => isPatchProvider(cfg, p))) {
      fileCtx = buildFileContext(cfg, slot, task);
      if (fileCtx.tooLarge.length) {
        route = routeTask(cfg, task, { noPatch: true });
        route.notes.push(`not shown to a provider without tools: ${fileCtx.tooLarge.join("; ")}`);
      }
    }
    const configuredOrder = route.order.length;
    route = G.governRoute(cfg, task, route); // the Budget/Limit Governor: Claude is kept off LOW/MEDIUM work while it conserves
    const workerId = () => ctx.pool?.get(task.id)?.workerId ?? null;
    record(task, "routing", { ...route, dispatch: task.dispatch ?? null, worker: workerId(), filesInContext: fileCtx?.files ?? [], contextChars: fileCtx?.chars ?? 0 });
    log(`[${task.id}] class ${route.class} (${route.source}, floor ${route.floor}) → ${route.order.join(" → ") || "(nobody)"}${route.notes.length ? " · " + route.notes.join("; ") : ""}`);
    if (configuredOrder && !route.order.length) {
      // a budget wait, not a configuration gap: refund the attempt and retry when Claude stops conserving
      const c = G.conserving(cfg);
      throw new StepFailure("outage", `Budget/Limit Governor: ${route.notes.at(-1) ?? "no worker within budget"}`, { retryAfterMs: Math.max(60_000, Date.parse(c?.conserveEndsAt ?? new Date().toISOString()) - Date.now()) });
    }
    if (!route.order.length) {
      // configuration, not an outage: the provider this class/escalation requires is not configured — never substitute a weaker one
      throw new StepFailure("block", `No configured provider may implement this task (class ${route.class}): ${route.notes.join("; ") || "routing table is empty for this class"}`, {
        category: "no-eligible-provider",
        recommended: "Enable the provider the routing table requires for this class (Claude for HIGH/CRITICAL and for escalations), then unblock.",
      });
    }

    /* ------------------------------------------------------------ implement -------- */
    step("implement");
    const feedback = `${feedbackBlock(task, lim)}${handoffBlock(task)}`;
    const prevPatch = (provider) => {
      const p = path.join(dirs.reports, task.id, `attempt-${task.attemptCount - 1}`, `implementer-${provider}.patch.txt`);
      return task.attemptCount > 1 && fs.existsSync(p)
        ? `## Your previous patch (it did NOT pass — fix the findings above, do not just repeat it)\n\`\`\`\n${clipText(fs.readFileSync(p, "utf8"), 30_000, "previous patch")}\n\`\`\`\n`
        : "";
    };
    const hints = task.contextFiles?.length ? `### Files worth reading first (conventions / neighbours)\n${task.contextFiles.map((x) => `- ${x}`).join("\n")}\n` : "";
    const impl = await runRole(cfg, "implementer", {
      cwd: slot,
      prompt: (provider, { patchMode }) =>
        patchMode
          ? buildPrompt("implementer-patch", taskVars(task, { maxAttempts, specExcerpt, feedback, fileContext: fileCtx?.text ?? "", patchFormat: PATCH_FORMAT_HELP, previousPatch: prevPatch(provider) }))
          : buildPrompt("implementer", taskVars(task, { maxAttempts, specExcerpt, feedback, contextHints: hints })),
      mode: "write",
      timeoutMs: minutes(cfg.orch.timeouts.implementerMinutes),
      logDir: attemptDir(task),
      tag: { task: task.id, attempt: String(task.attemptCount) },
      order: route.order,
      depth: (p) => G.depthFor(cfg, task, p, { role: "implementer", cls: route.class }).depth,
      worker: workerId,
      admit: (p) => {
        const f = G.claudeFallback(cfg, task, route, p);
        if (!f.ok) return f;
        if (ctx.pool && !ctx.pool.switch(task.id, p)) return { ok: false, reason: `no free ${p} worker (worker cap)`, retryAfterMs: 60_000 };
        return { ok: true };
      },
      stickyProvider: true,
      patch: { allowed: task.allowedFiles },
      resultSchema: sub("implementer"),
      signal: ctx.signal,
    });
    if (impl.errorKind === "aborted") throw new StepFailure("requeue", "aborted by stop request");
    if (impl.outage) throw new StepFailure("outage", impl.error, { retryAfterMs: impl.retryAfterMs });
    if (impl.provider) {
      implementerProvider = impl.provider;
      beginExecution(task, task.attemptCount, impl.provider, route.class, { worker: impl.worker ?? workerId(), depth: impl.depth ?? null }); // from here on a failure is THIS provider's failure
      Object.assign(hand, { provider: impl.provider, worker: { id: impl.worker ?? workerId(), depth: impl.depth ?? null, model: impl.model ?? null } });
    }
    if (!impl.ok) throw new StepFailure("retry", `Implementer run failed (${impl.errorKind}): ${impl.error}`, { provider: impl.provider });
    task.assignedAgent = impl.provider;
    record(task, "implementer", { provider: impl.provider, worker: impl.worker ?? null, depth: impl.depth ?? null, model: impl.model ?? null, class: route.class, result: impl.result, resultMissing: !!impl.resultMissing, patch: impl.patch ?? null, tried: impl.tried });
    Object.assign(hand, { summary: impl.result?.summary ?? null, notes: impl.result?.notes ?? null });
    if (impl.result?.status === "blocked") {
      throw new StepFailure("block", impl.result.blocker ?? "implementer reported blocked", { category: "implementer-blocked", recommended: "Read the blocker, decide, then unblock (or amend the plan)." });
    }

    /* ------------------------------------------------------------ scope guard ------ */
    step("scope");
    let scope = checkScope(cfg, slot, base, task);
    if (!scope.files.length) throw new StepFailure("retry", "The implementer made no changes. The task must produce the changes described in the acceptance criteria.", { provider: impl.provider });
    if (!scope.ok) {
      record(task, "scope", scope);
      const secret = scope.violations.some((v) => v.rule === "secret-like-content");
      const msg = scope.violations.map((v) => `- [${v.rule}] ${v.path ?? ""} ${v.detail}`).join("\n");
      if (secret) throw new StepFailure("block", `Credential-like content was added:\n${msg}`, { category: "secret-like-content", recommended: "Inspect the slot diff; remove the secret and rotate it if it was real." });
      throw new StepFailure("retry", `Scope/safety guard rejected the change:\n${msg}\nOnly modify the allowed files; never edit forbidden paths or existing migrations; never weaken tests.`, { provider: impl.provider });
    }

    /* ------------------------------------------------------------ task gates ------- */
    transition(task, "testing", {}, "gates");
    const runTaskGates = async (label) => {
      step(`gates:${label}`);
      const files = changedFiles(slot, base);
      const changed = files.filter((f) => f.status !== "D").map((f) => f.path);
      const ids = profileGateIds(cfg, task, "task");
      const r = await ctx.verifySem.run(() =>
        runGates(cfg, { cwd: slot, ids, changed, baseSha: base, logDir: path.join(attemptDir(task), "gates"), onGate: (id, st) => step(`gate:${id}:${st}`) }),
      );
      record(task, `gates-${label}`, { ok: r.ok, results: r.results.map(({ tail, ...x }) => x) });
      hand.gates = r.results.map(({ id, ok, skipped }) => ({ id, ok, skipped }));
      if (!r.ok) throw new StepFailure("retry", formatGateFailure(r.failed), { provider: implementerProvider });
      return r;
    };
    let gates = await runTaskGates("post-implement");

    /* ------------------------------------------------------------ tester ----------- */
    step("tester");
    const before = captureTree(slot, base);
    const filesNow = changedFiles(slot, base);
    const tester = await runRole(cfg, "tester", {
      cwd: slot,
      prompt: (provider, { patchMode }) => {
        const vars = { baseSha: base, changedFiles: filesNow.map((f) => `${f.status} ${f.path}`).join("\n"), gateSummary: gateSummary(gates.results) };
        if (!patchMode) return buildPrompt("tester", taskVars(task, vars));
        // a tester without tools sees the diff and the test files, and answers with test files as a patch
        const ctxT = buildFileContext(cfg, slot, task, { filter: isTestFile });
        return buildPrompt("tester-patch", taskVars(task, { ...vars, diff: clip(diffText(slot, base, { maxBytes: lim.diffChars }), lim.diffChars, "diff"), fileContext: ctxT.text, patchFormat: PATCH_FORMAT_HELP }));
      },
      patch: { allowed: task.allowedFiles, accept: isTestFile, optional: true },
      mode: "write",
      timeoutMs: minutes(cfg.orch.timeouts.testerMinutes),
      logDir: attemptDir(task),
      tag: { task: task.id, attempt: String(task.attemptCount) },
      avoid: implementerProvider,
      order: G.verifierOrder(cfg, "tester", implementerProvider, route.class),
      depth: (p) => G.depthFor(cfg, task, p, { role: "tester", cls: route.class }).depth,
      resultSchema: sub("tester"),
      requireResult: true,
      signal: ctx.signal,
    });
    if (tester.errorKind === "aborted") throw new StepFailure("requeue", "aborted by stop request");
    if (tester.outage) throw new StepFailure("outage", tester.error, { retryAfterMs: tester.retryAfterMs });
    if (!tester.ok) throw new StepFailure("retry", `Tester role failed (${tester.errorKind}): ${tester.error}`, { provider: implementerProvider, infra: true });
    record(task, "tester", { provider: tester.provider, depth: tester.depth ?? null, result: tester.result, tried: tester.tried });
    hand.tester = { provider: tester.provider, status: tester.result?.status ?? null };
    // the tester may only add/extend test files that the plan allows; undo anything else
    const touched = diffAgainstSnapshot(slot, base, before);
    const illegal = touched.filter((p) => !(isTestFile(p) && matchesAny(task.allowedFiles, p)));
    if (illegal.length) {
      restorePaths(slot, base, before, illegal);
      log(`[${task.id}] reverted ${illegal.length} out-of-scope tester edit(s): ${illegal.join(", ")}`);
    }
    if (tester.result.status === "blocked") throw new StepFailure("block", `Tester blocked: ${tester.result.summary ?? ""}`, { category: "tester-blocked", recommended: "Check whether an external/credentialed test is required by the criteria." });
    if (tester.result.status === "fail") {
      throw new StepFailure("retry", `The independent tester found failing behaviour:\n${(tester.result.failures ?? []).map((f) => `- ${f}`).join("\n") || tester.result.summary}`, { provider: implementerProvider });
    }
    if (touched.length - illegal.length > 0) {
      scope = checkScope(cfg, slot, base, task);
      if (!scope.ok) throw new StepFailure("retry", `Scope guard rejected the tester's tests:\n${scope.violations.map((v) => `- [${v.rule}] ${v.path ?? ""} ${v.detail}`).join("\n")}`, { provider: implementerProvider });
      gates = await runTaskGates("post-tester");
    }

    /* ------------------------------------------------------------ reviewer ∥ spec guardian */
    transition(task, "review", {}, "reviewer + spec guardian");
    step("review");
    const diff = clip(diffText(slot, base, { maxBytes: lim.diffChars }), lim.diffChars, "diff");
    const revVars = taskVars(task, { baseSha: base, diff, gateSummary: gateSummary(gates.results), specExcerpt: specForReviewer });
    const guardVars = taskVars(task, { baseSha: base, diff, gateSummary: gateSummary(gates.results), specExcerpt: specForGuardian });
    const snapRO = captureTree(slot, base);
    const [rev, guard] = await Promise.all([
      runRole(cfg, "reviewer", {
        cwd: slot,
        prompt: buildPrompt("reviewer", revVars),
        timeoutMs: minutes(cfg.orch.timeouts.reviewerMinutes),
        logDir: attemptDir(task),
        tag: { task: task.id, attempt: String(task.attemptCount) },
        avoid: implementerProvider,
        order: G.verifierOrder(cfg, "reviewer", implementerProvider, route.class),
        depth: (p) => G.depthFor(cfg, task, p, { role: "reviewer", cls: route.class }).depth,
        resultSchema: sub("reviewer"),
        signal: ctx.signal,
      }),
      runRole(cfg, "specGuardian", {
        cwd: slot,
        prompt: buildPrompt("spec-guardian", guardVars),
        timeoutMs: minutes(cfg.orch.timeouts.specGuardianMinutes),
        logDir: attemptDir(task),
        tag: { task: task.id, attempt: String(task.attemptCount) },
        avoid: implementerProvider,
        order: G.verifierOrder(cfg, "specGuardian", implementerProvider, route.class),
        depth: (p) => G.depthFor(cfg, task, p, { role: "specGuardian", cls: route.class }).depth,
        resultSchema: sub("specGuardian"),
        signal: ctx.signal,
      }),
    ]);
    // read-only roles must not have changed anything: prove it from git, undo if they did
    const violated = diffAgainstSnapshot(slot, base, snapRO);
    if (violated.length) {
      restorePaths(slot, base, snapRO, violated);
      log(`[${task.id}] WARNING: a read-only role modified ${violated.length} file(s); reverted: ${violated.join(", ")}`);
      logEvent("readonly.violation", { id: task.id, files: violated });
    }
    for (const [name, r] of [["reviewer", rev], ["spec guardian", guard]]) {
      if (r.errorKind === "aborted") throw new StepFailure("requeue", "aborted by stop request");
      if (r.outage) throw new StepFailure("outage", r.error, { retryAfterMs: r.retryAfterMs });
      if (!r.ok) throw new StepFailure("retry", `${name} could not produce a verdict: ${r.error}`, { provider: implementerProvider, infra: true });
    }
    record(task, "reviewer", { provider: rev.provider, depth: rev.depth ?? null, result: rev.result, tried: rev.tried });
    record(task, "spec-guardian", { provider: guard.provider, depth: guard.depth ?? null, result: guard.result, tried: guard.tried });
    Object.assign(hand, { reviewer: rev.result, guardian: guard.result });

    // Independence: the provider that wrote the code should not be the one that tests, reviews or approves it.
    const independence = {
      implementer: implementerProvider,
      tester: { provider: tester.provider, independent: tester.independent },
      reviewer: { provider: rev.provider, independent: rev.independent },
      specGuardian: { provider: guard.provider, independent: guard.independent },
    };
    const degraded = Object.entries(independence).filter(([k, v]) => k !== "implementer" && v.independent === false).map(([k]) => k);
    independence.degraded = degraded;
    record(task, "independence", independence);
    if (degraded.length) {
      log(`[${task.id}] WARNING independence degraded — same provider (${implementerProvider}) also acted as: ${degraded.join(", ")} (no other provider was available)`);
      logEvent("independence.degraded", { id: task.id, roles: degraded, provider: implementerProvider });
    }
    ctx.lastIndependence = independence;

    if (rev.result.verdict === "BLOCK") throw new StepFailure("block", `Reviewer BLOCK: ${rev.result.summary ?? ""}\n${fmtFindings(rev.result.findings)}`, { category: "reviewer-block", recommended: "A reviewer found a must-not-ship issue; read the findings and decide." });
    if (guard.result.verdict === "BLOCK") throw new StepFailure("block", `Spec Guardian BLOCK: ${guard.result.summary ?? ""}`, { category: "spec-ambiguity-or-external-gate", recommended: "The spec needs a human decision, or an external gate is required by the criteria." });
    const unmet = guard.result.criteria.filter((c) => !c.met);
    const coversAll = guard.result.criteria.length >= task.acceptanceCriteria.length;
    if (guard.result.verdict !== "ACCEPT" || unmet.length || (guard.result.outOfScope ?? []).length || (guard.result.mdDeviations ?? []).length || !coversAll) {
      const parts = [
        ...unmet.map((c) => `- unmet criterion: ${c.criterion} (${c.evidence ?? "no evidence"})`),
        ...(guard.result.outOfScope ?? []).map((x) => `- out of scope (remove): ${x}`),
        ...(guard.result.mdDeviations ?? []).map((x) => `- deviates from the specification: ${x}`),
        ...(!coversAll ? ["- the guardian did not assess every acceptance criterion"] : []),
      ];
      throw new StepFailure("retry", `Spec Guardian REJECT — the change does not match the plan:\n${parts.join("\n") || guard.result.summary}`, { provider: implementerProvider });
    }
    if (rev.result.verdict === "CHANGES_REQUESTED" || rev.result.findings.some((f) => ["blocker", "major"].includes(f.severity))) {
      throw new StepFailure("retry", `Reviewer requested changes:\n${fmtFindings(rev.result.findings.filter((f) => ["blocker", "major"].includes(f.severity)))}`, { provider: implementerProvider });
    }

    /* ------------------------------------------------------------ source of truth intact? */
    step("source-check");
    const roadmapNow = sha256(readAtRef(cfg.repo, ctx.spec.ref, cfg.orch.sourceOfTruth.roadmap));
    if (task.source?.sha256 && roadmapNow !== task.source.sha256) {
      throw new StepFailure("block", "The roadmap document changed since this plan was approved.", { category: "source-of-truth-changed", recommended: "Re-plan and re-approve against the current roadmap." });
    }

    /* ------------------------------------------------------------ commit + integrate */
    step("commit");
    hand.changedFiles = changedFiles(slot, base).map((f) => f.path);
    let commit = commitTask(cfg, slot, task, commitMessage(task, { tester: tester.provider, reviewer: rev.provider, guardian: guard.provider, degraded, cls: route.class }), base);
    for (let i = 0; i < 3; i++) {
      const r = integrate(cfg, slot, commit, `task-${task.id}`);
      if (r.ok) {
        record(task, "outcome", { outcome: "done", commit: r.commit, provider: implementerProvider });
        endExecution(task, task.attemptCount, "done");
        transition(task, "done", { commitHash: r.commit, completedAt: nowIso(), blocker: null, lastFeedback: null }, `committed ${r.commit.slice(0, 7)}`);
        logEvent("task.done", { id: task.id, commit: r.commit, provider: implementerProvider });
        writeHandoff(task, buildHandoff(task, { ...hand, status: "done", commit: r.commit, decisions: handDecisions(task, route), nextDependency: nextDependencyOf(task.id), next: { action: "none", to: null } }), { log });
        log(`[${task.id}] DONE → ${r.commit.slice(0, 7)} on ${cfg.orch.target.integrationBranch}`);
        return { outcome: "done" };
      }
      if (r.reason === "conflict") throw new StepFailure("retry", "The change conflicts with work integrated by another task meanwhile. Re-implement on top of the current integration tip.", { provider: implementerProvider, infra: true });
      if (r.reason === "needs-regate") {
        base = ctx.integrationTip();
        step("regate");
        await runTaskGates("post-rebase");
        commit = r.newCommit;
      }
      if (r.reason === "busy") await new Promise((res) => setTimeout(res, 3000));
    }
    throw new StepFailure("retry", "Could not integrate after several attempts (integration branch kept moving).", { provider: implementerProvider, infra: true });
  } catch (err) {
    return await handleFailure(ctx, task, err, implementerProvider, { route, slot, base, hand });
  } finally {
    clearInterval(renew);
    try {
      if (slot) releaseSlot(cfg, slot);
    } catch (e) {
      log(`[${task.id}] slot release warning: ${e.message}`);
    }
    claim.lock.release();
    step("idle");
  }
}

/** decisions that shaped this attempt, for the handoff (routing, escalation, the Manager's dispatch) */
function handDecisions(task, route) {
  const out = [];
  if (route?.class) out.push(`Routed as ${route.class}${route.order?.length ? ` → ${route.order.join(" → ")}` : ""}`);
  if (route?.escalated) out.push(`Escalated ${route.escalated.from} → ${route.escalated.to} after ${route.escalated.failures} failure(s)`);
  if (task.takeover) out.push(`Takeover by ${task.takeover.to}: ${task.takeover.reason ?? ""}`);
  if (task.dispatch) out.push(`Claude Manager dispatch: worker ${task.dispatch.worker ?? "by class"}, depth ${task.dispatch.depth ?? "by class"}${task.dispatch.parallel === false ? ", runs alone" : ""}`);
  if (route?.conserved) out.push("Claude was conserving its budget: kept off this task");
  return out;
}

function fmtFindings(findings = []) {
  return findings.map((f) => `- [${f.severity}${f.category ? "/" + f.category : ""}] ${f.file ?? ""}${f.line ? ":" + f.line : ""} ${f.message}`).join("\n");
}

function commitMessage(task, who) {
  const head = `feat(wave-${task.wave}): ${task.slice ? task.slice + " " : ""}${task.title} [${task.id}]`;
  const body = [
    "",
    "Acceptance criteria (all verified by the orchestration pipeline):",
    ...task.acceptanceCriteria.map((c) => `- ${c}`),
    "",
    `Pipeline: class=${who.cls ?? "-"} · implementer=${task.assignedAgent} · tester=${who.tester} · reviewer=${who.reviewer} · spec-guardian=${who.guardian} · gates=${task.gateProfile} · attempt ${task.attemptCount}`,
    who.degraded?.length ? `Independence DEGRADED for: ${who.degraded.join(", ")} (same provider as the implementer; no alternative was available)` : "Independence: tester, reviewer and spec guardian ran on providers other than the implementer.",
    "Local commit only — not pushed, not deployed.",
  ];
  return `${head}\n${body.join("\n")}`;
}

async function handleFailure(ctx, task, err, provider, { route = null, slot = null, base = null, hand = {} } = {}) {
  const { cfg, log } = ctx;
  const maxAttempts = cfg.orch.retry.maxAttempts;
  if (!(err instanceof StepFailure)) {
    // unexpected exception: treat as a failed attempt with a clear message (never swallow)
    err = new StepFailure("retry", `Orchestrator error: ${err.stack ?? err.message}`, { provider, infra: true });
  }
  logEvent("task.failure", { id: task.id, kind: err.kind, attempt: task.attemptCount, message: err.feedback.slice(0, 300) });
  log(`[${task.id}] ${err.kind.toUpperCase()} — ${err.feedback.split("\n")[0].slice(0, 160)}`);

  if (err.kind === "requeue" || err.kind === "outage") {
    // not the task's fault, and not the provider's: refund the attempt, forget the execution, put the task back
    dropExecution(task, task.attemptCount);
    const patch = { attemptCount: Math.max(0, task.attemptCount - 1), notBefore: err.retryAfterMs ? new Date(Date.now() + err.retryAfterMs).toISOString() : null };
    transition(task, "ready", patch, err.kind === "outage" ? "provider outage — retry later" : "stop requested — requeued");
    return { outcome: err.kind, retryAfterMs: err.retryAfterMs };
  }
  const failedProvider = err.provider ?? provider;
  // only a REAL implementation failure counts towards the Gemini/Codex → Claude escalation; an orchestrator error, a verifier
  // that could not answer or an integration race still costs the attempt (no endless loop) but is not the implementer's failure
  if (failedProvider) endExecution(task, task.attemptCount, err.kind === "block" ? "blocked" : err.infra ? "infra-error" : "failed");
  record(task, "outcome", { outcome: err.kind === "block" ? "blocked" : err.infra ? "infra-error" : "failed", provider: failedProvider, feedback: err.feedback.slice(0, 6000) });
  const handoff = (status, next, extra = {}) =>
    writeHandoff(task, buildHandoff(task, { ...hand, provider: hand.provider ?? failedProvider, status, failure: err.feedback, decisions: [...handDecisions(task, route), ...(extra.decisions ?? [])], nextDependency: nextDependencyOf(task.id), next }), { log });
  if (err.kind === "block") {
    applyBlock(task, { category: err.category ?? "blocked", reason: err.feedback.split("\n")[0], error: err.feedback, recommended: err.recommended ?? "Review the blocker report and decide how to proceed." });
    handoff("blocked", { action: "human", to: null });
    return { outcome: "blocked" };
  }
  if (task.attemptCount >= maxAttempts) {
    transition(task, "failed", { lastFeedback: err.feedback }, "final attempt failed");
    applyBlock(task, {
      category: "max-attempts",
      reason: `Failed ${task.attemptCount} attempts without passing the pipeline.`,
      error: err.feedback,
      recommended: "Read the per-attempt reports under reports/<task>/, then either fix the plan/spec ambiguity, split the task, or implement it manually.",
    });
    handoff(err.infra ? "infra-error" : "failed", { action: "human", to: null });
    return { outcome: "blocked" };
  }

  /* ---- Lead Engineer triage — only where the quota is worth spending ---------------------------------------
     (1) the provider has just reached its failure limit on this task (Gemini/Codex ×2 → Claude takes over), or
     (2) Claude itself failed (independent findings → the Lead picks a NEW approach).
     A first Gemini/Codex failure is plain feedback to the same provider. The triage text only ADDS guidance: the
     escalation itself is mechanical (router.mjs) and nothing here can extend the attempt limit or skip a gate. */
  let feedback = err.feedback;
  let triageNote = null;
  const rule = cfg.orch.routing?.escalation?.[failedProvider];
  const escalatingNow = !!rule && (failuresByProvider(task)[failedProvider] ?? 0) >= rule.afterFailures;
  if (slot && failedProvider && !err.infra && cfg.orch.routing?.leadTriage?.enabled !== false && (escalatingNow || failedProvider === "claude")) {
    const next = routeTask(cfg, task);
    const t = await managerTriage(cfg, {
      task,
      failure: err.feedback,
      failedProvider,
      escalatingNow,
      next,
      diffStat: base ? diffStat(slot, base).text : "",
      slot,
      logDir: attemptDir(task),
      signal: ctx.signal,
    });
    if (t.ok) {
      record(task, "lead-triage", { provider: t.provider, ...t.result });
      logEvent("lead.triage", { id: task.id, decision: t.result.decision, failedProvider });
      log(`[${task.id}] Claude Manager (${t.provider}) triage: ${t.result.decision} — ${(t.result.rootCause ?? "").split("\n")[0].slice(0, 140)}`);
      feedback = `${err.feedback}\n\n## Lead Engineer triage by the Claude Manager (${t.result.decision})\nRoot cause: ${t.result.rootCause ?? "n/a"}\n${t.result.guidance}`;
      triageNote = `Claude Manager triage: ${t.result.decision}${t.result.approach ? ` — ${t.result.approach}` : ""}${t.result.depth ? ` (next depth ${t.result.depth})` : ""}`;
      if (t.result.decision === "TAKEOVER" && failedProvider !== "claude") task.takeover = { to: "claude", reason: (t.result.rootCause ?? "Manager triage").slice(0, 200), at: nowIso() };
      // the Manager may ask for another depth for the next attempt; the governor clamps it when the attempt starts
      if (t.result.depth) task.dispatch = { worker: null, parallel: true, ...(task.dispatch ?? {}), depth: t.result.depth, depthBy: "manager-triage" };
      if (t.result.decision === "BLOCK") {
        applyBlock(task, { category: "lead-block", reason: `Claude Manager: ${(t.result.rootCause ?? "cannot be completed within scope").split("\n")[0]}`, error: feedback, recommended: t.result.guidance });
        handoff("failed", { action: "human", to: null }, { decisions: [triageNote] });
        return { outcome: "blocked" };
      }
    } else log(`[${task.id}] Claude Manager triage unavailable (${t.reason}) — continuing with the mechanical escalation only`);
  }
  transition(task, "failed", { lastFeedback: feedback }, `attempt ${task.attemptCount} failed`);
  transition(task, "ready", {}, "retry with feedback");
  const nextRoute = G.governRoute(cfg, task, routeTask(cfg, task));
  const to = nextRoute.order[0] ?? null;
  handoff(err.infra ? "infra-error" : "failed", { action: task.takeover && to === task.takeover.to ? "takeover" : nextRoute.escalated ? "escalate" : "retry", to }, { decisions: triageNote ? [triageNote] : [] });
  return { outcome: "retry" };
}
