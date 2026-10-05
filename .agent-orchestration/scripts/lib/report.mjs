// Human-readable reports (markdown) + the status snapshot.
import fs from "node:fs";
import path from "node:path";
import { dirs } from "./paths.mjs";
import { ensureDir, readJson } from "./store.mjs";
import { listTasks, summarize } from "./tasks.mjs";
import { readUsage } from "./usage.mjs";

const fmtDur = (ms) => {
  const m = Math.round(ms / 60000);
  return m < 90 ? `${m} min` : `${(m / 60).toFixed(1)} h`;
};

export function taskTable(tasks) {
  const rows = tasks.map((t) => `| ${t.id} | ${t.status} | ${t.attemptCount} | ${t.assignedAgent ?? "-"} | ${t.commitHash ? t.commitHash.slice(0, 7) : "-"} | ${t.title.replace(/\|/g, "/").slice(0, 70)} |`);
  return ["| task | status | attempts | agent | commit | title |", "|---|---|---|---|---|---|", ...rows].join("\n");
}

export function writeRunReport(cfg, { startedAt, exitReason, outcomes, waveGate, analysis, base }) {
  ensureDir(dirs.reports);
  const tasks = listTasks();
  const sum = summarize(tasks);
  const stamp = new Date(startedAt).toISOString().replace(/[:.]/g, "-");
  const file = path.join(dirs.reports, `run-${stamp}.md`);
  const blocked = tasks.filter((t) => t.status === "blocked");
  const lines = [
    `# Orchestration run ${new Date(startedAt).toISOString()}`,
    "",
    `- exit reason: **${exitReason}**   duration: ${fmtDur(Date.now() - startedAt)}`,
    `- active wave: ${analysis.active}   base: \`${base.sha.slice(0, 10)}\`   integration branch: \`${cfg.orch.target.integrationBranch}\``,
    `- tasks: ${sum.total} total · ${sum.done} done · ${sum.blocked} blocked · ${sum.failed} failed · ${sum.ready + sum.pending} waiting · ${sum.running + sum.testing + sum.review} active`,
    "",
    "## Tasks",
    taskTable(tasks),
    "",
    ...(waveGate ? ["## Wave gate", waveGate.ok ? "PASS — all wave-level gates green (wave still needs HUMAN closure: exit gates include external certification)." : `FAIL\n\n\`\`\`\n${waveGate.failed}\n\`\`\``, ""] : []),
    ...(blocked.length
      ? ["## Blockers (human decision needed)", ...blocked.map((t) => `### ${t.id} — ${t.title}\n- ${t.blocker?.reason}\n- recommended: ${t.blocker?.recommendedHumanDecision}\n- report: reports/${t.id}/BLOCKER.md\n`)]
      : []),
    "## Provider usage this run (successful calls)",
    ...(() => {
      const u = readUsage({ since: new Date(startedAt).toISOString() });
      const rows = Object.entries(u.byProvider).map(([k, p]) => `- ${k}: ${p.ok} call(s) (${u.share[k]} %) — ${Object.entries(p.byRole).map(([role, n]) => `${role} ${n}`).join(", ") || "none"}${p.failed ? ` · ${p.failed} failed/outage` : ""}`);
      return rows.length ? rows : ["- (no provider calls)"];
    })(),
    "",
    "## Local commits on the integration branch",
    ...tasks.filter((t) => t.commitHash).map((t) => `- ${t.commitHash.slice(0, 10)} ${t.id} ${t.title}`),
    "",
    "Nothing was pushed, merged into a user branch, or deployed.",
  ];
  fs.writeFileSync(file, lines.join("\n"));
  fs.writeFileSync(path.join(dirs.reports, "latest.md"), lines.join("\n"));
  return { file };
}

export function statusSnapshot(cfg) {
  const runner = readJson(path.join(dirs.state, "runner.json"), null);
  const tasks = listTasks();
  const alive = runner?.pid && runner.heartbeatAt && Date.now() - Date.parse(runner.heartbeatAt) < 90_000;
  const plan = readJson(path.join(dirs.state, "approved-plans.json"), { plans: [] });
  return { runner: alive ? runner : null, lastRunner: runner, tasks, summary: summarize(tasks), plans: plan.plans, health: readJson(path.join(dirs.state, "provider-health.json"), {}) };
}
