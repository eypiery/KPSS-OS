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
    const specExcerpt = clip(spec.text, 50_000, "roadmap section");

    /* ------------------------------------------------------------ implement -------- */
    step("implement");
    const impl = await runRole(cfg, "implementer", {
      cwd: slot,
      prompt: buildPrompt("implementer", taskVars(task, { maxAttempts, specExcerpt, feedback: feedbackBlock(task) })),
      mode: "write",
      timeoutMs: minutes(cfg.orch.timeouts.implementerMinutes),
      logDir: attemptDir(task),
      tag: { task: task.id, attempt: String(task.attemptCount) },
      sensitive: task.complexity === "sensitive",
      resultSchema: sub("implementer"),
      signal: ctx.signal,
    });
    if (impl.errorKind === "aborted") throw new StepFailure("requeue", "aborted by stop request");
    if (impl.outage) throw new StepFailure("outage", impl.error, { retryAfterMs: impl.retryAfterMs });
    if (!impl.ok) throw new StepFailure("retry", `Implementer run failed (${impl.errorKind}): ${impl.error}`, { provider: impl.provider });
    implementerProvider = impl.provider;
    task.assignedAgent = impl.provider;
    record(task, "implementer", { provider: impl.provider, result: impl.result, resultMissing: !!impl.resultMissing, tried: impl.tried });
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
      prompt: buildPrompt("tester", taskVars(task, { baseSha: base, changedFiles: filesNow.map((f) => `${f.status} ${f.path}`).join("\n"), gateSummary: gateSummary(gates.results) })),
      mode: "write",
      timeoutMs: minutes(cfg.orch.timeouts.testerMinutes),
      logDir: attemptDir(task),
      tag: { task: task.id, attempt: String(task.attemptCount) },
      avoid: implementerProvider,
      resultSchema: sub("tester"),
      requireResult: true,
      signal: ctx.signal,
    });
    if (tester.errorKind === "aborted") throw new StepFailure("requeue", "aborted by stop request");
    if (tester.outage) throw new StepFailure("outage", tester.error, { retryAfterMs: tester.retryAfterMs });
    if (!tester.ok) throw new StepFailure("retry", `Tester role failed (${tester.errorKind}): ${tester.error}`, { provider: implementerProvider });
    record(task, "tester", { provider: tester.provider, result: tester.result, tried: tester.tried });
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
    const diff = clip(diffText(slot, base, { maxBytes: 300_000 }), 300_000, "diff");
    const roVars = taskVars(task, { baseSha: base, diff, gateSummary: gateSummary(gates.results), specExcerpt });
    const snapRO = captureTree(slot, base);
    const [rev, guard] = await Promise.all([
      runRole(cfg, "reviewer", {
        cwd: slot,
        prompt: buildPrompt("reviewer", roVars),
        timeoutMs: minutes(cfg.orch.timeouts.reviewerMinutes),
        logDir: attemptDir(task),
        tag: { task: task.id, attempt: String(task.attemptCount) },
        avoid: implementerProvider,
        resultSchema: sub("reviewer"),
        signal: ctx.signal,
      }),
      runRole(cfg, "specGuardian", {
        cwd: slot,
        prompt: buildPrompt("spec-guardian", roVars),
        timeoutMs: minutes(cfg.orch.timeouts.specGuardianMinutes),
        logDir: attemptDir(task),
        tag: { task: task.id, attempt: String(task.attemptCount) },
        avoid: implementerProvider,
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
      if (!r.ok) throw new StepFailure("retry", `${name} could not produce a verdict: ${r.error}`, { provider: implementerProvider });
    }
    record(task, "reviewer", { provider: rev.provider, result: rev.result, tried: rev.tried });
    record(task, "spec-guardian", { provider: guard.provider, result: guard.result, tried: guard.tried });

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
    let commit = commitTask(cfg, slot, task, commitMessage(task, { tester: tester.provider, reviewer: rev.provider, guardian: guard.provider, degraded }));
    for (let i = 0; i < 3; i++) {
      const r = integrate(cfg, slot, commit, `task-${task.id}`);
      if (r.ok) {
        record(task, "outcome", { outcome: "done", commit: r.commit, provider: implementerProvider });
        transition(task, "done", { commitHash: r.commit, completedAt: nowIso(), blocker: null, lastFeedback: null }, `committed ${r.commit.slice(0, 7)}`);
        logEvent("task.done", { id: task.id, commit: r.commit, provider: implementerProvider });
        log(`[${task.id}] DONE → ${r.commit.slice(0, 7)} on ${cfg.orch.target.integrationBranch}`);
        return { outcome: "done" };
      }
      if (r.reason === "conflict") throw new StepFailure("retry", "The change conflicts with work integrated by another task meanwhile. Re-implement on top of the current integration tip.", { provider: implementerProvider });
      if (r.reason === "needs-regate") {
        base = ctx.integrationTip();
        step("regate");
        await runTaskGates("post-rebase");
        commit = r.newCommit;
      }
      if (r.reason === "busy") await new Promise((res) => setTimeout(res, 3000));
    }
    throw new StepFailure("retry", "Could not integrate after several attempts (integration branch kept moving).", { provider: implementerProvider });
  } catch (err) {
    return handleFailure(ctx, task, err, implementerProvider);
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
    `Pipeline: implementer=${task.assignedAgent} · tester=${who.tester} · reviewer=${who.reviewer} · spec-guardian=${who.guardian} · gates=${task.gateProfile} · attempt ${task.attemptCount}`,
    who.degraded?.length ? `Independence DEGRADED for: ${who.degraded.join(", ")} (same provider as the implementer; no alternative was available)` : "Independence: tester, reviewer and spec guardian ran on providers other than the implementer.",
    "Local commit only — not pushed, not deployed.",
  ];
  return `${head}\n${body.join("\n")}`;
}

function handleFailure(ctx, task, err, provider) {
  const { cfg, log } = ctx;
  const maxAttempts = cfg.orch.retry.maxAttempts;
  if (!(err instanceof StepFailure)) {
    // unexpected exception: treat as a failed attempt with a clear message (never swallow)
    err = new StepFailure("retry", `Orchestrator error: ${err.stack ?? err.message}`, { provider });
  }
  logEvent("task.failure", { id: task.id, kind: err.kind, attempt: task.attemptCount, message: err.feedback.slice(0, 300) });
  log(`[${task.id}] ${err.kind.toUpperCase()} — ${err.feedback.split("\n")[0].slice(0, 160)}`);

  if (err.kind === "requeue" || err.kind === "outage") {
    // not the task's fault: refund the attempt, put it back
    const patch = { attemptCount: Math.max(0, task.attemptCount - 1), notBefore: err.retryAfterMs ? new Date(Date.now() + err.retryAfterMs).toISOString() : null };
    transition(task, "ready", patch, err.kind === "outage" ? "provider outage — retry later" : "stop requested — requeued");
    return { outcome: err.kind, retryAfterMs: err.retryAfterMs };
  }
  record(task, "outcome", { outcome: err.kind === "block" ? "blocked" : "failed", provider: err.provider ?? provider, feedback: err.feedback.slice(0, 6000) });
  if (err.kind === "block") {
    applyBlock(task, { category: err.category ?? "blocked", reason: err.feedback.split("\n")[0], error: err.feedback, recommended: err.recommended ?? "Review the blocker report and decide how to proceed." });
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
    return { outcome: "blocked" };
  }
  transition(task, "failed", { lastFeedback: err.feedback }, `attempt ${task.attemptCount} failed`);
  transition(task, "ready", {}, "retry with feedback");
  return { outcome: "retry" };
}
