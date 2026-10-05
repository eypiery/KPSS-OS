// Lead Engineer (Claude). Two narrow, read-only jobs — both advisory; the orchestrator keeps the final say:
//   leadReviewPlan : validate the planner's decomposition and classify every task (LOW … CRITICAL, CODEX_SPECIALIST)
//   leadTriage     : after a failed attempt at an escalation point, find the root cause and guide the next attempt
// Both are called with a trimmed context (the relevant wave text, the task, the findings) and both degrade safely:
// if the Lead provider is unavailable the pipeline continues with the deterministic rules only.
import path from "node:path";
import { dirs } from "./paths.mjs";
import { readJson } from "./store.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip, taskVars } from "./roles.mjs";
import { minutes } from "./config.mjs";
import { CLASSES } from "./router.mjs";
import { excerptFor, limitsOf } from "./context.mjs";

const schemaOf = (name) => {
  const v = readJson(path.join(dirs.schemas, "verdict.schema.json"));
  return { ...v, ...v.definitions[name], definitions: v.definitions };
};
const timeout = (cfg) => minutes(cfg.orch.timeouts.leadMinutes ?? 20);
const hasLead = (cfg) => !!cfg.orch.roles.lead;

/**
 * @returns {Promise<{ok:true, provider:string, verdict:"OK"|"REVISE", summary:string, issues:string[], tasks:Map<string,{class:string, reason?:string, contextFiles:string[]}>}
 *                  | {ok:false, skipped:true, outage?:boolean, reason:string}>}
 */
export async function leadReviewPlan(cfg, { proposal, auth, waveText, slot, lintProblems = [], logDir, signal }) {
  if (!hasLead(cfg)) return { ok: false, skipped: true, reason: "no lead role configured" };
  const lim = limitsOf(cfg);
  const compact = proposal.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: clip(t.description, 700, "description"),
    dependencies: t.dependencies,
    complexity: t.complexity ?? "standard",
    gateProfile: t.gateProfile ?? "code",
    allowedFiles: t.allowedFiles,
    acceptanceCriteria: t.acceptanceCriteria,
  }));
  const wave = excerptFor(
    { title: `${auth.scope ?? ""} ${proposal.summary ?? ""}`, acceptanceCriteria: proposal.tasks.flatMap((t) => t.acceptanceCriteria), slice: auth.slice ?? null },
    waveText,
    lim.leadSpecChars,
  );
  const res = await runRole(cfg, "lead", {
    cwd: slot,
    prompt: buildPrompt("lead-plan", {
      authorization: `Authorized by ${auth.approvedBy} at ${auth.approvedAt}: ${auth.scope}\nSlice: ${auth.slice ?? "whole wave"} · max tasks: ${auth.maxTasks ?? "n/a"}`,
      waveText: wave,
      lintProblems: lintProblems.length ? lintProblems.map((p) => `- ${p}`).join("\n") : "(none)",
      proposal: JSON.stringify({ summary: proposal.summary ?? "", openQuestions: proposal.openQuestions ?? [], tasks: compact }, null, 1),
    }),
    timeoutMs: timeout(cfg),
    logDir,
    tag: { lead: "plan-review" },
    resultSchema: schemaOf("leadPlan"),
    requireResult: true,
    signal,
  });
  if (!res.ok) return { ok: false, skipped: true, outage: !!res.outage, reason: res.outage ? "the Lead Engineer provider is unavailable right now" : res.error ?? "lead review failed" };
  const known = new Set(proposal.tasks.map((t) => t.id));
  const issues = [...(res.result.issues ?? [])];
  const tasks = new Map();
  for (const t of res.result.tasks) {
    if (!known.has(t.id)) {
      issues.push(`(lead classified unknown task id ${t.id}; ignored)`);
      continue;
    }
    if (!CLASSES.includes(t.class)) continue;
    tasks.set(t.id, { class: t.class, reason: t.reason, contextFiles: (t.contextFiles ?? []).slice(0, 4) });
  }
  for (const id of known) if (!tasks.has(id)) issues.push(`(the Lead did not classify ${id}; the deterministic rules decide)`);
  return { ok: true, provider: res.provider, verdict: res.result.verdict, summary: res.result.summary ?? "", issues, tasks };
}

/**
 * @returns {Promise<{ok:true, provider:string, result:{rootCause?:string, decision:string, guidance:string, approach?:string}} | {ok:false, reason:string}>}
 */
export async function leadTriage(cfg, { task, failure, failedProvider, next, diffStat, slot, logDir, signal }) {
  if (!hasLead(cfg)) return { ok: false, reason: "no lead role configured" };
  const attempts = (task.executions ?? []).map((e) => `- attempt ${e.attempt}: ${e.provider} (${e.class}) → ${e.outcome}`).join("\n") || "- (none recorded)";
  const nextAttempt = `The next attempt will be implemented by **${next.order[0] ?? "nobody available"}** (class ${next.class}${next.escalated ? `; escalated because ${next.escalated.from} failed ${next.escalated.failures}×` : ""}${next.notes.length ? `; ${next.notes.join("; ")}` : ""}). The failed attempt was made by ${failedProvider}.`;
  const res = await runRole(cfg, "lead", {
    cwd: slot,
    prompt: buildPrompt("lead-triage", taskVars(task, { taskClass: next.class, attempts, failure: clip(failure, 7000, "failure"), diffStat: clip(diffStat || "(no changes recorded)", 3000, "diff stat"), nextAttempt })),
    timeoutMs: timeout(cfg),
    logDir,
    tag: { task: task.id, attempt: String(task.attemptCount), lead: "triage" },
    resultSchema: schemaOf("leadTriage"),
    requireResult: true,
    signal,
  });
  if (!res.ok) return { ok: false, reason: res.outage ? "the Lead Engineer provider is unavailable right now" : res.error ?? "triage failed" };
  return { ok: true, provider: res.provider, result: res.result };
}
