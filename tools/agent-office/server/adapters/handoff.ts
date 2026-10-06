// Structured handoff (context diet), normalized from records the orchestrator ALREADY writes for every attempt
// (pipeline.mjs › record → reports/<task>/attempt-<n>/<name>.json). Nothing is inferred: each field names its
// record, a missing record leaves its field empty, and without the critical fields (task, provider, status) there
// is no handoff at all (the UI then says "Handoff unavailable"). Model-written text (summaries, findings, notes) is
// clipped to one short line; raw prompts, transcripts and patches are never read.
import { z } from "zod";
import { PROVIDERS, type ProviderId } from "../../shared/events";
import type { Handoff } from "../../shared/snapshot";

const optStr = z.string().nullable().optional();
const isProvider = (p: unknown): p is ProviderId => typeof p === "string" && (PROVIDERS as readonly string[]).includes(p);

/** The attempt records this module reads, each with only the keys it uses (loose: other keys are ignored). */
export const AttemptRecordSchemas = {
  implementer: z.object({ at: optStr, provider: optStr, result: z.object({ status: optStr, filesChanged: z.array(z.string()).optional(), notes: optStr }).passthrough().nullable().optional(), patch: z.object({ applied: z.array(z.object({ path: z.string(), action: optStr })).optional() }).passthrough().nullable().optional() }).passthrough(),
  tester: z.object({ at: optStr, provider: optStr, result: z.object({ status: optStr, failures: z.array(z.string()).optional() }).passthrough().nullable().optional() }).passthrough(),
  reviewer: z.object({ at: optStr, provider: optStr, result: z.object({ verdict: optStr, findings: z.array(z.object({ severity: optStr, file: optStr, line: z.union([z.number(), z.string()]).nullable().optional(), message: optStr }).passthrough()).optional() }).passthrough().nullable().optional() }).passthrough(),
  "spec-guardian": z.object({ at: optStr, provider: optStr, result: z.object({ verdict: optStr, criteria: z.array(z.object({ criterion: optStr, met: z.boolean().optional() }).passthrough()).optional(), outOfScope: z.array(z.string()).optional(), mdDeviations: z.array(z.string()).optional() }).passthrough().nullable().optional() }).passthrough(),
  outcome: z.object({ at: optStr, outcome: optStr, commit: optStr, provider: optStr, feedback: optStr }).passthrough(),
  "lead-triage": z.object({ at: optStr, provider: optStr, decision: optStr, approach: optStr }).passthrough(),
  routing: z.object({ at: optStr, class: optStr, order: z.array(z.string()).optional(), escalated: z.object({ from: z.string(), to: z.string(), failures: z.number().optional() }).nullable().optional() }).passthrough(),
  independence: z.object({ degraded: z.array(z.string()).optional() }).passthrough(),
} as const;
export type AttemptRecordName = keyof typeof AttemptRecordSchemas;
export const ATTEMPT_RECORDS = Object.keys(AttemptRecordSchemas) as AttemptRecordName[];
export const GATE_RECORD = /^gates-[a-z0-9-]{1,40}\.json$/;
export const GateRecordSchema = z.object({ at: optStr, ok: z.boolean().optional(), results: z.array(z.object({ id: z.string(), ok: z.boolean().optional(), skipped: z.boolean().optional() }).passthrough()).optional() }).passthrough();

export type AttemptRecords = { [K in AttemptRecordName]?: z.infer<(typeof AttemptRecordSchemas)[K]> } & { gates: z.infer<typeof GateRecordSchema>[] };

export const MAX_LINE = 200;
const line = (s: string | null | undefined, max = MAX_LINE): string | null => {
  if (!s) return null;
  const first = s.split("\n").find((l) => l.trim())?.trim() ?? "";
  if (!first) return null;
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
};
const uniq = (xs: string[]) => [...new Set(xs)];

export interface HandoffInput {
  taskId: string;
  attempt: number;
  taskStatus: string;
  taskCommit: string | null;
  /** Files of the integrated commit (git log --name-only), when the task has one. */
  commitFiles: string[] | null;
  /** First open task that depends on this one (queue/tasks/*.json › dependencies). */
  nextDependency: string | null;
  records: AttemptRecords;
}

/** Build the handoff of one attempt, or null when the critical fields are missing. */
export function buildHandoff(inp: HandoffInput): Handoff | null {
  const r = inp.records;
  const provider = [r.implementer?.provider, r.outcome?.provider].find(isProvider) ?? null;
  const status = r.outcome?.outcome ?? (r.implementer?.result?.status === "done" ? "implemented" : r.implementer?.result?.status) ?? null;
  if (!provider || !status) return null;

  const changedFiles = inp.commitFiles?.length
    ? inp.commitFiles
    : r.implementer?.patch?.applied?.length
      ? r.implementer.patch.applied.map((a) => a.path)
      : (r.implementer?.result?.filesChanged ?? []);

  const tests: Handoff["tests"] = [];
  const gates = [...r.gates].sort((a, b) => String(a.at ?? "").localeCompare(String(b.at ?? "")));
  const byGate = new Map<string, string>();
  for (const g of gates) for (const x of g.results ?? []) byGate.set(x.id, x.skipped ? "skipped" : x.ok ? "pass" : "fail");
  for (const [name, st] of byGate) tests.push({ name, status: st });
  if (r.tester?.result?.status) tests.push({ name: `independent tester${isProvider(r.tester.provider) ? ` (${r.tester.provider})` : ""}`, status: r.tester.result.status });

  const decisions: string[] = [];
  if (r.routing?.class) decisions.push(`Routed as ${r.routing.class}${r.routing.order?.length ? ` → ${r.routing.order.join(" → ")}` : ""}`);
  if (r.routing?.escalated) decisions.push(`Escalated ${r.routing.escalated.from} → ${r.routing.escalated.to}${r.routing.escalated.failures ? ` after ${r.routing.escalated.failures} failure(s)` : ""}`);
  if (r["lead-triage"]?.decision) decisions.push(`Lead triage: ${r["lead-triage"].decision}${line(r["lead-triage"].approach) ? ` — ${line(r["lead-triage"].approach)}` : ""}`);
  const note = line(r.implementer?.result?.notes);
  if (note) decisions.push(`Implementer note: ${note}`);

  const risks: string[] = [];
  for (const f of r.reviewer?.result?.findings ?? []) {
    if (!["blocker", "major", "minor"].includes(f.severity ?? "")) continue;
    const msg = line(f.message, 160);
    if (msg) risks.push(`[${f.severity}] ${f.file ?? ""}${f.line ? `:${f.line}` : ""} ${msg}`.replace(/\s+/g, " ").trim());
  }
  for (const x of r["spec-guardian"]?.result?.outOfScope ?? []) risks.push(`Out of scope: ${line(x, 160)}`);
  for (const x of r["spec-guardian"]?.result?.mdDeviations ?? []) risks.push(`Deviates from the spec: ${line(x, 160)}`);
  if (r.independence?.degraded?.length) risks.push(`Independence degraded for: ${r.independence.degraded.join(", ")}`);

  const reviewerNeeds: string[] = [];
  if (r.reviewer?.result?.verdict === "CHANGES_REQUESTED") {
    for (const f of r.reviewer.result.findings ?? []) if (["blocker", "major"].includes(f.severity ?? "")) reviewerNeeds.push(line(f.message, 160) ?? "");
  }
  for (const c of r["spec-guardian"]?.result?.criteria ?? []) if (c.met === false && c.criterion) reviewerNeeds.push(`Unmet: ${line(c.criterion, 160)}`);

  const failed = r.outcome?.outcome && r.outcome.outcome !== "done";
  return {
    taskId: inp.taskId,
    provider,
    role: "IMPLEMENTER",
    status,
    changedFiles: uniq(changedFiles).slice(0, 60),
    tests: tests.slice(0, 30),
    commit: r.outcome?.commit ?? inp.taskCommit ?? null,
    decisions: uniq(decisions).slice(0, 8),
    risks: uniq(risks).slice(0, 12),
    reviewerNeeds: uniq(reviewerNeeds.filter(Boolean)).slice(0, 12),
    nextDependency: inp.nextDependency,
    attempt: inp.attempt,
    at: validIso(r.outcome?.at ?? r.implementer?.at ?? null),
    failure: failed ? line(r.outcome?.feedback) : null,
    derivedFrom: `reports/${inp.taskId}/attempt-${inp.attempt}/`,
  };
}

function validIso(v: string | null): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
