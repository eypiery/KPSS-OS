// Structured worker handoff (context diet). When a worker's attempt ends — done, failed or blocked — the orchestrator
// writes ONE short record: who worked (worker id, depth, model), what changed, which checks passed, what the reviewers
// still need, and who works next. The next worker reads that record instead of raw logs.
//
//   reports/<task>/attempt-<n>/handoff.json      schemas/handoff.schema.json
//   state/events.jsonl › handoff.created          { to: <next provider|null>, handoff: <the same record> }
//
// The field names match what Agent Office reads for a canonical handoff (taskId, provider, role, status, changedFiles,
// tests, commit, decisions, risks, reviewerNeeds, nextDependency, attempt, at, failure). Model-written text is clipped to
// one short line; prompts, transcripts and patches are never copied in.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { ensureDir, nowIso, readJson, writeJsonAtomic } from "./store.mjs";
import { listTasks, logEvent } from "./tasks.mjs";

export const HANDOFF_LIMITS = { line: 200, changedFiles: 60, tests: 30, decisions: 8, risks: 12, reviewerNeeds: 12 };
const PROVIDERS = new Set(["claude", "gemini", "codex"]);

export const line = (s, max = HANDOFF_LIMITS.line) => {
  if (s == null) return null;
  const first = String(s).split("\n").find((l) => l.trim())?.trim() ?? "";
  if (!first) return null;
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
};
const lines = (xs, max) => [...new Set((xs ?? []).map((x) => line(x)).filter(Boolean))].slice(0, max);

export const handoffFile = (taskId, attempt) => path.join(dirs.reports, taskId, `attempt-${attempt}`, "handoff.json");

/** First open task that waits on this one (what finishing it unlocks). */
export function nextDependencyOf(taskId, tasks = listTasks()) {
  return tasks.find((t) => t.status !== "done" && t.id !== taskId && (t.dependencies ?? []).includes(taskId))?.id ?? null;
}

/**
 * @param task  the task (id, attemptCount)
 * @param info  { status, provider, worker:{id, depth, model}, summary, notes, changedFiles, gates:[{id,ok,skipped}], tester, reviewer,
 *                guardian, commit, failure, decisions, next:{action,to}, nextDependency }
 */
export function buildHandoff(task, info) {
  const tests = [];
  for (const g of info.gates ?? []) tests.push({ name: g.id, status: g.skipped ? "skipped" : g.ok ? "pass" : "fail" });
  if (info.tester?.status) tests.push({ name: `independent tester${info.tester.provider ? ` (${info.tester.provider})` : ""}`, status: info.tester.status });
  for (const t of info.tests ?? []) tests.push(t);
  const risks = [];
  for (const f of info.reviewer?.findings ?? []) if (["blocker", "major", "minor"].includes(f.severity)) risks.push(`[${f.severity}] ${f.file ?? ""}${f.line ? `:${f.line}` : ""} ${f.message ?? ""}`.replace(/\s+/g, " "));
  for (const x of info.guardian?.outOfScope ?? []) risks.push(`Out of scope: ${x}`);
  for (const x of info.guardian?.mdDeviations ?? []) risks.push(`Deviates from the spec: ${x}`);
  for (const x of info.risks ?? []) risks.push(x);
  const needs = [];
  if (info.reviewer?.verdict === "CHANGES_REQUESTED") for (const f of info.reviewer.findings ?? []) if (["blocker", "major"].includes(f.severity)) needs.push(f.message);
  for (const c of info.guardian?.criteria ?? []) if (c.met === false) needs.push(`Unmet: ${c.criterion}`);
  const decisions = [...(info.decisions ?? [])];
  if (info.notes) decisions.push(`Implementer note: ${info.notes}`);
  const provider = PROVIDERS.has(info.provider) ? info.provider : null;
  const to = PROVIDERS.has(info.next?.to) ? info.next.to : null;
  return {
    taskId: task.id,
    attempt: Math.max(1, task.attemptCount ?? 1),
    at: info.at ?? nowIso(),
    provider,
    role: "IMPLEMENTER",
    status: info.status,
    worker: { id: info.worker?.id ?? null, depth: info.worker?.depth ?? null, model: info.worker?.model ?? null },
    summary: line(info.summary),
    changedFiles: [...new Set(info.changedFiles ?? [])].slice(0, HANDOFF_LIMITS.changedFiles),
    tests: tests.slice(0, HANDOFF_LIMITS.tests).map((t) => ({ name: line(t.name, 80), status: String(t.status) })),
    commit: info.commit ?? null,
    decisions: lines(decisions, HANDOFF_LIMITS.decisions),
    risks: lines(risks, HANDOFF_LIMITS.risks),
    reviewerNeeds: lines(needs, HANDOFF_LIMITS.reviewerNeeds),
    nextDependency: info.nextDependency ?? null,
    failure: line(info.failure),
    next: { action: info.next?.action ?? "none", to },
  };
}

/** Write the record next to the attempt's other reports and announce it (handoff.created). Never throws. */
export function writeHandoff(task, handoff, { log = () => {} } = {}) {
  if (!handoff.provider) return null; // nothing ran: no worker, no handoff
  try {
    const f = handoffFile(task.id, handoff.attempt);
    ensureDir(path.dirname(f));
    writeJsonAtomic(f, handoff);
    logEvent("handoff.created", { id: task.id, attempt: handoff.attempt, to: handoff.next.to, handoff });
    return f;
  } catch (e) {
    log(`[${task.id}] handoff not written: ${e.message}`);
    return null;
  }
}

/** The previous attempt's handoff, as a short prompt section for the next worker ("" when there is none). */
export function handoffBlock(task) {
  const prev = (task.attemptCount ?? 1) - 1;
  if (prev < 1) return "";
  const h = readJson(handoffFile(task.id, prev), null);
  if (!h) return "";
  const out = [
    `## Handoff from the previous worker (attempt ${h.attempt}: ${h.provider}${h.worker?.id ? ` · ${h.worker.id}` : ""} → ${h.status})`,
    ...(h.summary ? [`- Summary: ${h.summary}`] : []),
    ...(h.failure ? [`- Failed on: ${h.failure}`] : []),
    ...(h.changedFiles.length ? [`- Files it changed: ${h.changedFiles.join(", ")}`] : []),
    ...(h.tests.length ? [`- Checks: ${h.tests.map((t) => `${t.name}=${t.status}`).join(", ")}`] : []),
    ...h.decisions.map((d) => `- ${d}`),
    ...h.reviewerNeeds.map((n) => `- Reviewer needs: ${n}`),
    ...h.risks.map((r) => `- Risk: ${r}`),
  ];
  return `${out.join("\n")}\n`;
}

export const readHandoff = (taskId, attempt) => readJson(handoffFile(taskId, attempt), null);
export const handoffExists = (taskId, attempt) => fs.existsSync(handoffFile(taskId, attempt));
