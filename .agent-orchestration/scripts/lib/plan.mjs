// Planning + approval. The planner (a read-only model role — Gemini first) decomposes ONE authorized wave/slice
// into tasks; we validate the proposal mechanically; the Claude Manager reviews it, may refine it (scope-preserving
// splits) and decides class / worker / depth / parallelism for every task; the Budget/Limit Governor validates and
// clamps those decisions; a human (or an explicit `autoApprove` authorization) approves it; only then does anything
// enter the queue.
// The roadmap itself is never edited — its sha256 at approval time is stamped on every task.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { analyze, assertWaveRunnable, assertWaveTransition, readAtRef, sha256 } from "./waves.mjs";
import { ensureIntegration, ensureSlot, integrationTip, prepareSlot, releaseSlot, resolveBase } from "./worktrees.mjs";
import { git } from "./proc.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip } from "./roles.mjs";
import { validate } from "./validate.mjs";
import { addTask, dependencyCycle, listTasks } from "./tasks.mjs";
import { minutes } from "./config.mjs";
import { matchesAny } from "./glob.mjs";
import { excerptFor, fileTreeFor, globPlausible, limitsOf, treePaths } from "./context.mjs";
import { managerReviewPlan } from "./manager.mjs";
import { reviewDispatch } from "./governor.mjs";
import { captureTree, diffAgainstSnapshot, restorePaths } from "./tree.mjs";
import { logEvent } from "./tasks.mjs";
import { routeTask } from "./router.mjs";
import { validDerivedAuthorizations } from "./continuous.mjs";

const plansDir = () => ensureDir(path.join(dirs.queue, "proposed"));
const approvedFile = () => path.join(ensureDir(dirs.state), "approved-plans.json");

/**
 * The owner's explicit entries (config/authorization.json) first; then slice authorizations a continuous supervisor derived
 * under a still-active HUMAN-granted session (continuous.mjs). Nothing else authorizes anything.
 */
export function findAuthorization(cfg, wave, slice) {
  const match = (a) => a.wave === wave && (slice ? a.slice === slice : true);
  return (cfg.auth.authorized ?? []).find(match) ?? (slice ? validDerivedAuthorizations().find(match) : undefined);
}

/** A plan's evidence ref must be a commit the integration line really contains (the pinned base or a later agent commit). */
function assertEvidenceRef(cfg, base, ref) {
  if (ref === base.sha) return;
  const onBase = git(cfg.repo, ["merge-base", "--is-ancestor", base.sha, ref], { allowFail: true }).code === 0;
  const onIntegration = git(cfg.repo, ["merge-base", "--is-ancestor", ref, integrationTip(cfg)], { allowFail: true }).code === 0;
  if (!onBase || !onIntegration) throw new Error(`evidence ref ${String(ref).slice(0, 7)} is not between the pinned base and the integration tip`);
}

const TOO_BROAD = [/^\*\*(\/\*+)?$/, /^\*+$/, /^(src|services|packages|docs|scripts|contracts)\/\*\*(\/\*+)?$/];
const MANIFEST = /^(?:.*\/)?(?:package\.json|package-lock\.json)$/;

/**
 * @param opts { baseSha } when given, every allowedFiles glob / contextFile is also checked against the real tree at that
 *             commit — a planner without file tools (Gemini) must not be able to invent paths.
 */
export function lintProposal(cfg, proposal, auth, { baseSha = null } = {}) {
  const problems = [];
  const ids = new Set();
  for (const t of proposal.tasks) {
    if (ids.has(t.id)) problems.push(`duplicate task id ${t.id}`);
    ids.add(t.id);
  }
  const tree = baseSha ? treePaths(cfg, baseSha) : null;
  for (const t of proposal.tasks) {
    for (const d of t.dependencies) if (!ids.has(d)) problems.push(`${t.id}: dependency ${d} is not in the plan`);
    for (const g of t.allowedFiles) {
      if (TOO_BROAD.some((re) => re.test(g))) problems.push(`${t.id}: allowedFiles pattern "${g}" is too broad`);
      // dependency manifests are a human decision: only an authorization that says so (allowDependencyChanges) may list them, literally
      const manifestOk = auth?.allowDependencyChanges === true && MANIFEST.test(g) && !/[*?{]/.test(g);
      if (!manifestOk && matchesAny(cfg.orch.safety.forbiddenPaths, g.replace(/\*+/g, "x"))) problems.push(`${t.id}: allowedFiles pattern "${g}" targets a forbidden path`);
      if (tree && !globPlausible(cfg, baseSha, g)) problems.push(`${t.id}: allowedFiles "${g}" points at a directory that does not exist at the base commit (invented path?)`);
    }
    if (tree) for (const c of t.contextFiles ?? []) if (!tree.fileSet.has(c)) problems.push(`${t.id}: contextFiles entry "${c}" does not exist at the base commit`);
    if (auth?.slice && !t.id.startsWith(auth.slice)) problems.push(`${t.id}: id must start with the authorized slice "${auth.slice}"`);
  }
  if (auth?.maxTasks && proposal.tasks.length > auth.maxTasks) problems.push(`${proposal.tasks.length} tasks exceeds the authorized maxTasks ${auth.maxTasks}`);
  const cyc = dependencyCycle(proposal.tasks);
  if (cyc) problems.push(`dependency cycle: ${cyc.join(" → ")}`);
  return problems;
}

/**
 * The Claude Manager's decisions become part of the proposal — but only through the Budget/Limit Governor, which applies
 * scope-preserving splits and clamps class / worker / depth / parallelism. Context hints are kept to real files; the
 * router's verdict is previewed for the human. Returns { proposal, report } (report = what the governor accepted,
 * clamped or refused).
 */
function applyManager(cfg, proposal, manager, baseSha, auth) {
  const { proposal: out, report } = reviewDispatch(cfg, proposal, manager?.ok ? manager : null, auth, { baseSha });
  const tree = treePaths(cfg, baseSha);
  for (const t of out.tasks) {
    const c = manager?.ok ? manager.tasks.get(t.id) ?? (t.splitFrom ? manager.tasks.get(t.splitFrom) : null) : null;
    const hints = [...(t.contextFiles ?? []), ...(c?.contextFiles ?? [])];
    t.contextFiles = [...new Set(hints)].filter((p) => tree.fileSet.has(p)).slice(0, 4);
    const r = routeTask(cfg, { ...t, executions: [], takeover: null });
    t.routingPreview = { class: r.class, order: r.order, floor: r.floor, notes: r.reasons.filter((x) => /raised|refused|rule|CRITICAL|HIGH/.test(x)) };
  }
  return { proposal: out, report };
}

/** The Claude Manager never writes code: prove from git that its call changed nothing in the planning slot; undo if it did. */
async function readOnlyManager(slot, base, run) {
  const before = captureTree(slot, base);
  const res = await run();
  const touched = diffAgainstSnapshot(slot, base, before);
  if (touched.length) {
    restorePaths(slot, base, before, touched);
    logEvent("readonly.violation", { role: "lead", phase: "plan-review", files: touched });
  }
  return { res, touched };
}

/**
 * @param ref  commit whose roadmap / evidence / tree the plan is made against. Default: the pinned base. The continuous
 *             supervisor passes the integration tip so slices the agents already committed count as evidence.
 * @param plannerOrder  optional explicit planner provider order (the continuous supervisor excludes the Lead's provider)
 */
export async function planWave(cfg, { wave, slice = null, allowReplan = false, ref = null, plannerOrder = null, log = console.log }) {
  const auth = findAuthorization(cfg, wave, slice);
  if (!auth) {
    throw new Error(
      `Wave ${wave}${slice ? "/" + slice : ""} is not authorized. Add an entry to .agent-orchestration/config/authorization.json (see its "example") — the orchestrator never plans or runs unauthorized work.`,
    );
  }
  const base = resolveBase(cfg);
  ensureIntegration(cfg);
  const refSha = ref ? git(cfg.repo, ["rev-parse", "--verify", `${ref}^{commit}`]).stdout : base.sha;
  assertEvidenceRef(cfg, base, refSha);
  const analysis = analyze(cfg, refSha);
  // a verified transition only matters until the new wave has its first commit (then it simply is the active wave)
  if (auth.waveTransition && auth.waveTransition.to === wave && analysis.active !== wave) assertWaveTransition(analysis, auth.waveTransition);
  else assertWaveRunnable(analysis, wave);
  const section = analysis.sections.find((s) => s.wave === wave);
  const w = analysis.waves.find((x) => x.wave === wave);
  // A slice that already has commits at the pinned base was implemented: never plan it a second time.
  if (slice && w.slices.some((s) => s.slice === slice) && !allowReplan) {
    const hit = w.slices.find((s) => s.slice === slice);
    throw new Error(`${slice} already has commit evidence at ${refSha === base.sha ? "the pinned base" : "the evidence ref"} (${hit.hash}: ${hit.subject}). Refusing to plan it again — its work exists and must not be regenerated.`);
  }

  const lim = limitsOf(cfg);
  const sliceCtx = { title: auth.scope ?? "", acceptanceCriteria: [], slice: auth.slice ?? null };
  const docs =
    (auth.sourceDocs ?? []).map((f) => `### ${f}\n\n${excerptFor(sliceCtx, readAtRef(cfg.repo, refSha, f), lim.docExcerptChars)}`).join("\n\n") || "(none)";
  const evidence = w.slices.map((s) => `- ${s.slice} @ ${s.hash}: ${s.subject}`).join("\n") || "(no slice commits yet)";
  const waveText = excerptFor(sliceCtx, section.text, lim.plannerWaveChars ?? 40_000);
  const repoMap = fileTreeFor(cfg, refSha,`${section.text}\n${docs}`, lim.treeChars);
  const logDir = ensureDir(path.join(dirs.reports, `plan-w${wave}${slice ? "-" + slice : ""}`));

  const slot = ensureSlot(cfg, 1);
  const prep = prepareSlot(cfg, slot, { id: "planning" });
  const violations = [];
  const review = async (proposal, lintProblems) => {
    const { res, touched } = await readOnlyManager(slot, prep.base, () => managerReviewPlan(cfg, { proposal, auth, waveText: section.text, slot, lintProblems, logDir }));
    violations.push(...touched);
    return res;
  };
  try {
    const plan = async (revision) => {
      const res = await runRole(cfg, "planner", {
        cwd: slot,
        ...(plannerOrder ? { order: plannerOrder } : {}),
        prompt: (provider) =>
          buildPrompt("planner", {
            authorization: `Authorized by ${auth.approvedBy} at ${auth.approvedAt}: ${auth.scope}\nSlice: ${auth.slice ?? "whole wave"} · max tasks: ${auth.maxTasks ?? "n/a"}`,
            waveText,
            sourceDocs: docs,
            evidence,
            repoMap,
            revision,
            toolPolicy:
              provider === "gemini"
                ? "## Tool policy\nYou MUST NOT call any tool, command, shell, browser, resource, subagent or file operation. The supplied specification excerpts, evidence and repository map are your complete input. Produce the requested AO_RESULT directly."
                : "## Tool policy\nYou may use read-only file tools only when the supplied repository map is insufficient. Never modify files or run broad repository scans.",
          }),
        timeoutMs: minutes(cfg.orch.timeouts.plannerMinutes),
        logDir,
        tag: { plan: `w${wave}${slice ? "-" + slice : ""}` },
        resultSchema: readJson(path.join(dirs.schemas, "plan.schema.json")),
        requireResult: true,
      });
      if (!res.ok) throw new Error(`planner failed: ${res.error ?? "no provider available"}`);
      if (res.result.wave !== wave) throw new Error(`planner returned wave ${res.result.wave}, expected ${wave}`);
      return { proposal: res.result, provider: res.provider };
    };

    log(`planning wave ${wave}${slice ? "/" + slice : ""} with the planner role …`);
    let { proposal, provider: planner } = await plan("");
    let problems = lintProposal(cfg, proposal, auth, { baseSha: refSha });
    log(`  planner (${planner}) proposed ${proposal.tasks.length} task(s)${problems.length ? ` · ${problems.length} lint problem(s)` : ""} → Claude Manager review`);

    let lead = await review(proposal, problems);
    const rounds = cfg.orch.lead?.maxRevisions ?? 1;
    for (let round = 0; round < rounds && lead.ok && lead.verdict === "REVISE"; round++) {
      log(`  Claude Manager (${lead.provider}) asks for a revision: ${lead.issues.slice(0, 3).join(" | ")} → planner runs once more`);
      const revision = `## Revision requested by the Lead Engineer (fix exactly these points, change nothing else)\n${[...lead.issues, ...problems].map((x) => `- ${x}`).join("\n")}\n\n### Your previous proposal\n${JSON.stringify(proposal)}`;
      try {
        ({ proposal, provider: planner } = await plan(revision));
      } catch (e) {
        log(`  revision failed (${e.message}); keeping the first proposal, flagged for the human`);
        break;
      }
      problems = lintProposal(cfg, proposal, auth, { baseSha: refSha });
      lead = await review(proposal, problems);
    }
    const plannerProposal = proposal;
    const applied = applyManager(cfg, proposal, lead, refSha, auth);
    proposal = applied.proposal;
    problems = lintProposal(cfg, proposal, auth, { baseSha: refSha });
    const g = applied.report;
    if (lead.ok) log(`  Claude Manager dispatch → governor: ${g.splits.applied.length} split(s) applied, ${g.splits.rejected.length} refused · ${g.clamped.length} clamp(s) · ${g.rejected.length} refusal(s)`);

    const planId = `plan-w${wave}${slice ? "-" + slice : ""}-${Date.now().toString(36)}`;
    const leadRec = lead.ok ? { provider: lead.provider, verdict: lead.verdict, summary: lead.summary, issues: lead.issues } : { skipped: true, reason: lead.reason, outage: !!lead.outage };
    const managerRec = { decidedBy: lead.ok ? lead.provider : null, governor: g, readOnlyViolation: violations };
    const record = {
      planId,
      status: "proposed",
      wave,
      slice,
      createdAt: nowIso(),
      planner,
      lead: leadRec,
      manager: managerRec,
      baseSha: base.sha,
      evidenceRef: refSha,
      approvedBy: auth.approvedBy,
      parentContinuousSessionId: auth.parentContinuousSessionId ?? null,
      roadmapFile: cfg.orch.sourceOfTruth.roadmap,
      roadmapSha256: analysis.roadmapSha256,
      problems,
      proposal,
      ...(plannerProposal !== proposal && g.splits.applied.length ? { plannerProposal } : {}),
    };
    writeJsonAtomic(path.join(plansDir(), `${planId}.json`), record);
    fs.writeFileSync(path.join(plansDir(), `${planId}.md`), renderPlan(record));
    log(`proposal ${planId}: ${proposal.tasks.length} task(s)${problems.length ? ` · ${problems.length} PROBLEM(S) — fix before approval` : " · lint clean"} · Claude Manager: ${lead.ok ? lead.verdict : "skipped (" + lead.reason + ")"}`);
    if (auth.autoApprove && !problems.length && lead.ok && lead.verdict === "OK") {
      log("authorization has autoApprove=true → approving");
      return { planId, ...approvePlan(cfg, planId, { log }) };
    }
    return { planId, problems, tasks: proposal.tasks.length, lead: leadRec, file: path.join(plansDir(), `${planId}.md`) };
  } finally {
    releaseSlot(cfg, slot);
  }
}

export function renderPlan(r) {
  const p = r.proposal;
  const lead = r.lead;
  return [
    `# ${r.planId} — wave ${r.wave}${r.slice ? "/" + r.slice : ""} (${r.status})`,
    "",
    p.summary ?? "",
    "",
    ...(lead
      ? [
          `## Claude Manager review: ${lead.skipped ? `SKIPPED — ${lead.reason}` : `${lead.verdict} (${lead.provider})`}`,
          ...(lead.summary ? [lead.summary] : []),
          ...(lead.issues?.length ? lead.issues.map((x) => `- ${x}`) : []),
          "",
        ]
      : []),
    ...(r.manager?.governor
      ? [
          "## Budget/Limit Governor on the Manager's dispatch",
          ...r.manager.governor.splits.applied.map((x) => `- split ${x.task} → ${x.parts.join(", ")}`),
          ...r.manager.governor.splits.rejected.map((x) => `- split of ${x.task} REFUSED: ${x.reason}`),
          ...r.manager.governor.clamped.map((x) => `- clamped: ${x}`),
          ...r.manager.governor.rejected.map((x) => `- refused: ${x}`),
          ...(r.manager.governor.workers ? [`- parallel workers for this plan: ${Object.entries(r.manager.governor.workers).map(([p, n]) => `${p} ×${n}`).join(", ")}`] : []),
          ...(r.manager.readOnlyViolation?.length ? [`- WARNING: the Manager changed ${r.manager.readOnlyViolation.join(", ")} in its read-only workspace — reverted`] : []),
          "",
        ]
      : []),
    ...(r.problems.length ? ["## PROBLEMS (plan cannot be approved)", ...r.problems.map((x) => `- ${x}`), ""] : []),
    ...(p.openQuestions?.length ? ["## Open questions for the project owner", ...p.openQuestions.map((x) => `- ${x}`), ""] : []),
    "## Tasks",
    ...p.tasks.flatMap((t) => [
      `### ${t.id} — ${t.title}  \`${t.routingPreview?.class ?? t.classification?.proposed ?? "unclassified"}\` → ${(t.routingPreview?.order ?? []).join(" → ") || "—"}  \`${t.gateProfile ?? "code"}\``,
      `depends on: ${t.dependencies.join(", ") || "—"}${t.classification?.reason ? ` · class reason: ${t.classification.reason}` : ""}${t.routingPreview?.notes?.length ? ` · ${t.routingPreview.notes.join("; ")}` : ""}`,
      ...(t.dispatch ? [`dispatch: worker ${t.dispatch.worker ?? "by class"} · depth ${t.dispatch.depth ?? "by class"} · ${t.dispatch.parallel === false ? "runs alone" : "may run in parallel"}${t.splitFrom ? ` · split from ${t.splitFrom}` : ""}`] : t.splitFrom ? [`split from ${t.splitFrom}`] : []),
      "",
      t.description,
      "",
      "**allowed files**",
      ...t.allowedFiles.map((f) => `- \`${f}\``),
      ...(t.contextFiles?.length ? ["**context files (read-only)**", ...t.contextFiles.map((f) => `- \`${f}\``)] : []),
      "**acceptance criteria**",
      ...t.acceptanceCriteria.map((c) => `- ${c}`),
      "",
    ]),
    `Approve with: \`npm run agents:approve -- ${r.planId}\``,
  ].join("\n");
}

export function approvePlan(cfg, planId, { log = console.log, acceptLeadIssues = false } = {}) {
  const file = path.join(plansDir(), `${planId}.json`);
  const rec = readJson(file, null);
  if (!rec) throw new Error(`unknown plan ${planId}`);
  if (rec.status === "approved") throw new Error(`${planId} is already approved`);
  const auth = findAuthorization(cfg, rec.wave, rec.slice);
  if (!auth) throw new Error("authorization for this wave/slice no longer exists");
  const base = resolveBase(cfg);
  const refSha = rec.evidenceRef ?? base.sha;
  assertEvidenceRef(cfg, base, refSha);
  const problems = lintProposal(cfg, rec.proposal, auth, { baseSha: refSha });
  if (problems.length) throw new Error(`plan has problems:\n  - ${problems.join("\n  - ")}`);
  // the roadmap must still be exactly what the planner saw
  const nowSha = sha256(readAtRef(cfg.repo, refSha, rec.roadmapFile));
  if (nowSha !== rec.roadmapSha256) throw new Error("the roadmap changed since this plan was proposed; re-plan");
  // the Claude Manager's verdict is advisory, but ignoring it must be a conscious human decision
  if (rec.lead?.verdict === "REVISE" && !acceptLeadIssues) {
    throw new Error(`the Lead Engineer asked for a revision of this plan:\n  - ${(rec.lead.issues ?? []).join("\n  - ")}\nre-plan, or approve with --accept-lead-issues after reading them`);
  }
  if (!rec.lead?.verdict && (cfg.orch.lead?.requireForApproval ?? false) && !acceptLeadIssues) {
    throw new Error("the Lead Engineer has not reviewed this plan (it was unavailable at planning time): re-plan, or approve with --accept-lead-issues");
  }
  const existing = new Set(listTasks().map((t) => t.id));
  let added = 0;
  for (const t of rec.proposal.tasks) {
    if (existing.has(t.id)) continue;
    addTask({
      id: t.id,
      wave: rec.wave,
      slice: rec.slice,
      title: t.title,
      description: t.description,
      dependencies: t.dependencies,
      complexity: t.complexity ?? "standard",
      gateProfile: t.gateProfile ?? "code",
      allowedFiles: t.allowedFiles,
      acceptanceCriteria: t.acceptanceCriteria,
      classification: t.classification ?? null,
      dispatch: t.dispatch ?? null,
      ...(t.splitFrom ? { splitFrom: t.splitFrom } : {}),
      contextFiles: t.contextFiles ?? [],
      source: { file: rec.roadmapFile, sha256: rec.roadmapSha256, section: (t.sourceRefs ?? []).join("; ") },
    });
    added++;
  }
  rec.status = "approved";
  rec.approvedAt = nowIso();
  writeJsonAtomic(file, rec);
  const reg = readJson(approvedFile(), { plans: [] });
  reg.plans.push({ planId, wave: rec.wave, slice: rec.slice, approvedAt: rec.approvedAt, roadmapSha256: rec.roadmapSha256, tasks: rec.proposal.tasks.length });
  writeJsonAtomic(approvedFile(), reg);
  log(`approved ${planId}: ${added} task(s) queued`);
  return { added };
}
