// Claude Manager (formerly "Lead Engineer"; config role key `lead`). It manages the work and NEVER writes code:
//   managerReviewPlan : validate the planner's decomposition, refine it (scope-preserving splits), classify every task
//                       (LOW … CRITICAL, CODEX_SPECIALIST) and decide who does it — worker provider, depth (= model +
//                       reasoning effort) and whether it may run in parallel. One Claude call per plan.
//   managerTriage     : at an escalation point, find the root cause, decide RETRY_SAME / TAKEOVER / BLOCK and the depth
//                       of the next attempt.
// Everything here is advisory. The Budget/Limit Governor (governor.mjs) validates and clamps every decision, and the
// deterministic orchestrator keeps the final say over queue, git, gates, retries and commits. Both calls run read-only
// with a trimmed context and degrade safely: if the Manager is unavailable the deterministic rules apply alone.
import path from "node:path";
import { dirs } from "./paths.mjs";
import { readJson } from "./store.mjs";
import { runRole } from "./dispatch.mjs";
import { buildPrompt, clip, taskVars } from "./roles.mjs";
import { minutes } from "./config.mjs";
import { CLASSES } from "./router.mjs";
import { excerptFor, limitsOf } from "./context.mjs";
import { DEPTHS, budgetOf, conserveProvider, governorSettings } from "./governor.mjs";

const schemaOf = (name) => {
  const v = readJson(path.join(dirs.schemas, "verdict.schema.json"));
  return { ...v, ...v.definitions[name], definitions: v.definitions };
};
const timeout = (cfg) => minutes(cfg.orch.timeouts.leadMinutes ?? 20);
const hasManager = (cfg) => !!cfg.orch.roles.lead;

/** What the Manager must respect when it assigns work (rendered into its prompt; the governor enforces it anyway). */
export function policyBrief(cfg) {
  const set = governorSettings(cfg);
  const cp = conserveProvider(cfg);
  const b = budgetOf(cfg, cp);
  const caps = Object.entries(set.workers).filter(([k]) => !k.startsWith("$")).map(([p, n]) => `${p} ≤ ${n}`).join(", ");
  const table = Object.entries(cfg.orch.routing?.implementer ?? {}).filter(([k]) => !k.startsWith("$")).map(([c, l]) => `${c} → ${l.join(" / ")}`).join("; ");
  return [
    `- Worker caps (parallel implementer workers per provider, human-owned): ${caps || "only the slot count"}; total slots ${cfg.orch.concurrency.implementers}.`,
    `- Allowed workers per class: ${table}. A worker outside this list is refused.`,
    `- Depth: ${DEPTHS.join(" | ")}. Default by class: ${Object.entries(set.depth.defaultByClass).map(([c, d]) => `${c} ${d}`).join(", ")}. deep only for HIGH/CRITICAL; HIGH/CRITICAL never light.`,
    `- ${cp} internal budget (a conservative INTERNAL limit, not the subscription quota; measured calls, rolling ${set.windowHours} h): ${b.limited ? `${b.used}/${b.cap} used — ${b.level}${b.level !== "OK" ? " → keep Claude for HIGH/CRITICAL work only" : ""}` : "unlimited"}.`,
    "- Parallel work must be independent: no shared files, no dependency between the tasks.",
  ].join("\n");
}

/**
 * @returns {Promise<{ok:true, provider:string, verdict:"OK"|"REVISE", summary:string, issues:string[],
 *                    tasks:Map<string,{class:string, reason?:string, contextFiles:string[], worker?:string, depth?:string, parallel?:boolean}>,
 *                    workers:object|null, splits:object[]}
 *                  | {ok:false, skipped:true, outage?:boolean, reason:string}>}
 */
export async function managerReviewPlan(cfg, { proposal, auth, waveText, slot, lintProblems = [], logDir, signal }) {
  if (!hasManager(cfg)) return { ok: false, skipped: true, reason: "no Claude Manager (lead role) configured" };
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
      policy: policyBrief(cfg),
      proposal: JSON.stringify({ summary: proposal.summary ?? "", openQuestions: proposal.openQuestions ?? [], tasks: compact }, null, 1),
    }),
    timeoutMs: timeout(cfg),
    logDir,
    tag: { lead: "plan-review" },
    resultSchema: schemaOf("leadPlan"),
    requireResult: true,
    signal,
  });
  if (!res.ok) return { ok: false, skipped: true, outage: !!res.outage, reason: res.outage ? "the Claude Manager provider is unavailable right now" : res.error ?? "Manager review failed" };
  const splits = Array.isArray(res.result.splits) ? res.result.splits : [];
  const partIds = new Set(splits.flatMap((s) => (Array.isArray(s?.parts) ? s.parts.map((p) => `${s.task}${p?.suffix ?? ""}`) : [])));
  const splitParents = new Set(splits.map((s) => s?.task));
  const known = new Set([...proposal.tasks.map((t) => t.id), ...partIds]);
  const issues = [...(res.result.issues ?? [])];
  const tasks = new Map();
  for (const t of res.result.tasks) {
    if (!known.has(t.id)) {
      issues.push(`(the Claude Manager classified unknown task id ${t.id}; ignored)`);
      continue;
    }
    if (!CLASSES.includes(t.class)) continue;
    tasks.set(t.id, {
      class: t.class,
      reason: t.reason,
      contextFiles: (t.contextFiles ?? []).slice(0, 4),
      ...(t.worker ? { worker: t.worker } : {}),
      ...(t.depth ? { depth: t.depth } : {}),
      ...(typeof t.parallel === "boolean" ? { parallel: t.parallel } : {}),
    });
  }
  for (const t of proposal.tasks) if (!tasks.has(t.id) && !splitParents.has(t.id)) issues.push(`(the Claude Manager did not classify ${t.id}; the deterministic rules decide)`);
  return { ok: true, provider: res.provider, verdict: res.result.verdict, summary: res.result.summary ?? "", issues, tasks, workers: res.result.workers ?? null, splits };
}

/**
 * @returns {Promise<{ok:true, provider:string, result:{rootCause?:string, decision:string, guidance:string, approach?:string, depth?:string}} | {ok:false, reason:string}>}
 */
export async function managerTriage(cfg, { task, failure, failedProvider, next, diffStat, slot, logDir, signal }) {
  if (!hasManager(cfg)) return { ok: false, reason: "no Claude Manager (lead role) configured" };
  const attempts = (task.executions ?? []).map((e) => `- attempt ${e.attempt}: ${e.provider}${e.worker ? ` (${e.worker}` : " ("}${e.depth ? `, ${e.depth}` : ""}, ${e.class}) → ${e.outcome}`).join("\n") || "- (none recorded)";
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
  if (!res.ok) return { ok: false, reason: res.outage ? "the Claude Manager provider is unavailable right now" : res.error ?? "triage failed" };
  return { ok: true, provider: res.provider, result: res.result };
}
