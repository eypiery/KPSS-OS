// Planning + approval. The planner (a read-only model role) decomposes ONE authorized wave/slice
// into tasks; we validate the proposal mechanically; a human (or an explicit `autoApprove`
// authorization) approves it; only then does anything enter the queue. The roadmap itself is
// never edited — its sha256 at approval time is stamped on every task.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { analyze, assertWaveRunnable, readAtRef, sha256 } from "./waves.mjs";
import { ensureIntegration, ensureSlot, prepareSlot, releaseSlot, resolveBase } from "./worktrees.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip } from "./roles.mjs";
import { validate } from "./validate.mjs";
import { addTask, dependencyCycle, listTasks } from "./tasks.mjs";
import { minutes } from "./config.mjs";
import { matchesAny } from "./glob.mjs";

const plansDir = () => ensureDir(path.join(dirs.queue, "proposed"));
const approvedFile = () => path.join(ensureDir(dirs.state), "approved-plans.json");

export function findAuthorization(cfg, wave, slice) {
  return (cfg.auth.authorized ?? []).find((a) => a.wave === wave && (slice ? a.slice === slice : true));
}

const TOO_BROAD = [/^\*\*(\/\*+)?$/, /^\*+$/, /^(src|services|packages|docs|scripts|contracts)\/\*\*(\/\*+)?$/];

export function lintProposal(cfg, proposal, auth) {
  const problems = [];
  const ids = new Set();
  for (const t of proposal.tasks) {
    if (ids.has(t.id)) problems.push(`duplicate task id ${t.id}`);
    ids.add(t.id);
  }
  for (const t of proposal.tasks) {
    for (const d of t.dependencies) if (!ids.has(d)) problems.push(`${t.id}: dependency ${d} is not in the plan`);
    for (const g of t.allowedFiles) {
      if (TOO_BROAD.some((re) => re.test(g))) problems.push(`${t.id}: allowedFiles pattern "${g}" is too broad`);
      if (matchesAny(cfg.orch.safety.forbiddenPaths, g.replace(/\*+/g, "x")) ) problems.push(`${t.id}: allowedFiles pattern "${g}" targets a forbidden path`);
    }
    if (auth?.slice && !t.id.startsWith(auth.slice)) problems.push(`${t.id}: id must start with the authorized slice "${auth.slice}"`);
  }
  if (auth?.maxTasks && proposal.tasks.length > auth.maxTasks) problems.push(`${proposal.tasks.length} tasks exceeds the authorized maxTasks ${auth.maxTasks}`);
  const cyc = dependencyCycle(proposal.tasks);
  if (cyc) problems.push(`dependency cycle: ${cyc.join(" → ")}`);
  return problems;
}

export async function planWave(cfg, { wave, slice = null, allowReplan = false, log = console.log }) {
  const auth = findAuthorization(cfg, wave, slice);
  if (!auth) {
    throw new Error(
      `Wave ${wave}${slice ? "/" + slice : ""} is not authorized. Add an entry to .agent-orchestration/config/authorization.json (see its "example") — the orchestrator never plans or runs unauthorized work.`,
    );
  }
  const base = resolveBase(cfg);
  ensureIntegration(cfg);
  const analysis = analyze(cfg, base.sha);
  assertWaveRunnable(analysis, wave);
  const section = analysis.sections.find((s) => s.wave === wave);
  const w = analysis.waves.find((x) => x.wave === wave);
  // A slice that already has commits at the pinned base was implemented: never plan it a second time.
  if (slice && w.slices.some((s) => s.slice === slice) && !allowReplan) {
    const hit = w.slices.find((s) => s.slice === slice);
    throw new Error(`${slice} already has commit evidence at the pinned base (${hit.hash}: ${hit.subject}). Refusing to plan it again — its work exists and must not be regenerated.`);
  }

  const docs = (auth.sourceDocs ?? []).map((f) => `### ${f}\n\n${clip(readAtRef(cfg.repo, base.sha, f), 30_000, f)}`).join("\n\n") || "(none)";
  const evidence = w.slices.map((s) => `- ${s.slice} @ ${s.hash}: ${s.subject}`).join("\n") || "(no slice commits yet)";

  const slot = ensureSlot(cfg, 1);
  prepareSlot(cfg, slot, { id: "planning" });
  try {
    log(`planning wave ${wave}${slice ? "/" + slice : ""} with the planner role …`);
    const res = await runRole(cfg, "planner", {
      cwd: slot,
      prompt: buildPrompt("planner", {
        authorization: `Authorized by ${auth.approvedBy} at ${auth.approvedAt}: ${auth.scope}\nSlice: ${auth.slice ?? "whole wave"} · max tasks: ${auth.maxTasks ?? "n/a"}`,
        waveText: clip(section.text, 60_000, "wave section"),
        sourceDocs: docs,
        evidence,
      }),
      timeoutMs: minutes(cfg.orch.timeouts.plannerMinutes),
      logDir: ensureDir(path.join(dirs.reports, `plan-w${wave}${slice ? "-" + slice : ""}`)),
      tag: { plan: `w${wave}${slice ? "-" + slice : ""}` },
      resultSchema: readJson(path.join(dirs.schemas, "plan.schema.json")),
      requireResult: true,
    });
    if (!res.ok) throw new Error(`planner failed: ${res.error ?? "no provider available"}`);
    const proposal = res.result;
    if (proposal.wave !== wave) throw new Error(`planner returned wave ${proposal.wave}, expected ${wave}`);
    const problems = lintProposal(cfg, proposal, auth);
    const planId = `plan-w${wave}${slice ? "-" + slice : ""}-${Date.now().toString(36)}`;
    const record = {
      planId,
      status: "proposed",
      wave,
      slice,
      createdAt: nowIso(),
      planner: res.provider,
      baseSha: base.sha,
      roadmapFile: cfg.orch.sourceOfTruth.roadmap,
      roadmapSha256: analysis.roadmapSha256,
      problems,
      proposal,
    };
    writeJsonAtomic(path.join(plansDir(), `${planId}.json`), record);
    fs.writeFileSync(path.join(plansDir(), `${planId}.md`), renderPlan(record));
    log(`proposal ${planId}: ${proposal.tasks.length} task(s)${problems.length ? ` · ${problems.length} PROBLEM(S) — fix before approval` : " · lint clean"}`);
    if (auth.autoApprove && !problems.length) {
      log("authorization has autoApprove=true → approving");
      return { planId, ...approvePlan(cfg, planId, { log }) };
    }
    return { planId, problems, tasks: proposal.tasks.length, file: path.join(plansDir(), `${planId}.md`) };
  } finally {
    releaseSlot(cfg, slot);
  }
}

export function renderPlan(r) {
  const p = r.proposal;
  return [
    `# ${r.planId} — wave ${r.wave}${r.slice ? "/" + r.slice : ""} (${r.status})`,
    "",
    p.summary ?? "",
    "",
    ...(r.problems.length ? ["## PROBLEMS (plan cannot be approved)", ...r.problems.map((x) => `- ${x}`), ""] : []),
    ...(p.openQuestions?.length ? ["## Open questions for the project owner", ...p.openQuestions.map((x) => `- ${x}`), ""] : []),
    "## Tasks",
    ...p.tasks.flatMap((t) => [
      `### ${t.id} — ${t.title}  \`${t.complexity ?? "standard"}\` \`${t.gateProfile ?? "code"}\``,
      `depends on: ${t.dependencies.join(", ") || "—"}`,
      "",
      t.description,
      "",
      "**allowed files**",
      ...t.allowedFiles.map((f) => `- \`${f}\``),
      "**acceptance criteria**",
      ...t.acceptanceCriteria.map((c) => `- ${c}`),
      "",
    ]),
    `Approve with: \`npm run agents:approve -- ${r.planId}\``,
  ].join("\n");
}

export function approvePlan(cfg, planId, { log = console.log } = {}) {
  const file = path.join(plansDir(), `${planId}.json`);
  const rec = readJson(file, null);
  if (!rec) throw new Error(`unknown plan ${planId}`);
  if (rec.status === "approved") throw new Error(`${planId} is already approved`);
  const auth = findAuthorization(cfg, rec.wave, rec.slice);
  if (!auth) throw new Error("authorization for this wave/slice no longer exists");
  const problems = lintProposal(cfg, rec.proposal, auth);
  if (problems.length) throw new Error(`plan has problems:\n  - ${problems.join("\n  - ")}`);
  // the roadmap must still be exactly what the planner saw
  const base = resolveBase(cfg);
  const nowSha = sha256(readAtRef(cfg.repo, base.sha, rec.roadmapFile));
  if (nowSha !== rec.roadmapSha256) throw new Error("the roadmap changed since this plan was proposed; re-plan");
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
