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

/* ---- continuous autopilot status (read-only: never stops or changes anything) ---------------------------- */

export async function autopilotStatus(cfg) {
  const C = await import("./continuous.mjs");
  const { git } = await import("./proc.mjs");
  const wl = await import("./worktrees.mjs");
  const { healthReport } = await import("./dispatch.mjs");
  const G = await import("./governor.mjs");
  const s = C.readSession();
  const sup = C.liveSupervisor();
  const snap = statusSnapshot(cfg);
  const tasks = snap.tasks;
  const since = s?.startedAt ?? null;
  const usage = readUsage({ since });
  const calls = (p) => usage.byProvider[p]?.calls ?? 0;
  const retries = tasks.reduce((n, t) => n + Math.max(0, (t.attemptCount ?? 0) - 1), 0);
  const escalations = tasks.filter((t) => new Set((t.executions ?? []).map((e) => e.provider)).size > 1 || t.takeover).length;
  const cooldowns = Object.entries(healthReport(cfg)).filter(([, h]) => h.cooldown).map(([k, h]) => `${k} until ${h.cooldown.until} (${h.cooldown.kind})`);
  let tip = null;
  let tipSubject = null;
  let base = null;
  try {
    base = wl.resolveBase(cfg).sha;
    tip = wl.integrationTip(cfg);
    tipSubject = git(cfg.repo, ["log", "-1", "--format=%h %s", tip]).stdout;
  } catch {
    /* no integration branch yet */
  }
  const devBranch = wl.currentBranch(cfg.repo);
  const devDirty = git(cfg.repo, ["status", "--porcelain"]).stdout.split("\n").filter(Boolean).length;
  const descends = tip && base ? git(cfg.repo, ["merge-base", "--is-ancestor", base, tip], { allowFail: true }).code === 0 : null;
  const sm = snap.summary;
  let state = s ? s.status : "NONE";
  if (s?.status === "RUNNING" && !sup) state = "RUNNING (supervisor not alive — crashed or not started; say \"devam et\" to resume)";
  const active = snap.runner?.active?.map((a) => `${a.id} (${a.step}, slot-${a.slot}${a.worker ? `, ${a.worker}` : ""})`) ?? [];
  const budget = G.governorSnapshot(cfg, { active: snap.runner?.active ?? [] });
  const next = !s
    ? 'no session — say "devam et" to start continuous mode'
    : s.status === "BLOCKED"
      ? "human decision needed (see Current blocker), then \"devam et\""
      : s.status === "PAUSED"
        ? '"devam et" resumes from the saved state'
        : { RUNNING_QUEUE: "finish the queued tasks of the active slice", DISCOVERING: "decide the next slice (proposer → Claude Manager)", PLANNING: "plan + approve the authorized slice", COOLDOWN: `wait for providers (until ${s.cooldownUntil ?? "?"})`, IDLE: "next supervisor iteration" }[s.phase] ?? s.phase;
  const elapsedMs = s?.startedAt ? (s.stoppedAt && s.status !== "RUNNING" ? Date.parse(s.stoppedAt) : Date.now()) - Date.parse(s.startedAt) : 0;
  return {
    session: s,
    state,
    supervisor: sup,
    activeWave: s?.currentWave ?? null,
    activeSlice: s?.activeSlice ?? null,
    activeTasks: active,
    completedThisSession: s?.completedSlices ?? [],
    tasks: { done: sm.done, running: sm.running + sm.testing + sm.review, ready: sm.ready + sm.pending, blocked: sm.blocked },
    calls: { claude: calls("claude"), gemini: calls("gemini"), codex: calls("codex") },
    budget,
    retries,
    escalations,
    cooldowns,
    latestCommit: tipSubject,
    integrationHead: tip,
    blocker: s?.status === "BLOCKED" ? s.blocker : null,
    next,
    elapsed: fmtDur(Math.max(0, elapsedMs)),
    safety: `developer checkout ${devBranch} untouched by agents (${devDirty} own uncommitted change(s)); integration ${tip ? (descends ? "descends from the pinned base" : "DOES NOT descend from the base!") : "not created"}; local only — nothing pushed, merged or deployed`,
  };
}

export function renderAutopilotStatus(a) {
  return [
    "AUTOPILOT STATUS",
    "================",
    "",
    `Continuous session: ${a.state}${a.session ? `  (${a.session.sessionId}, granted ${a.session.grantedAt} by ${a.session.grantedBy})` : ""}`,
    `Supervisor: ${a.supervisor ? `alive (pid ${a.supervisor.pid}, lease until ${a.supervisor.expiresAt})` : "not running"}`,
    "",
    `Active Wave: ${a.activeWave ?? "-"}`,
    `Active Slice: ${a.activeSlice ?? "-"}`,
    `Active Task: ${a.activeTasks.join(", ") || "-"}`,
    "",
    `Completed slices this session: ${a.completedThisSession.join(", ") || "-"}`,
    `Tasks done: ${a.tasks.done}`,
    `Tasks running: ${a.tasks.running}`,
    `Tasks ready: ${a.tasks.ready}`,
    `Tasks blocked: ${a.tasks.blocked}`,
    "",
    `Claude calls: ${a.calls.claude}`,
    `Gemini calls: ${a.calls.gemini}`,
    `Codex calls: ${a.calls.codex}`,
    ...(a.budget
      ? [
          `Internal budget (conservative internal limits, NOT subscription quotas; measured calls / ${a.budget.windowHours} h): ${Object.entries(a.budget.providers).map(([p, b]) => `${p} ${b.used}${b.limited ? `/${b.cap} ${b.level}` : ""}`).join(" · ")}${a.budget.conserving ? ` — ${a.budget.conserveProvider} CONSERVING (kept off LOW/MEDIUM work)` : ""}`,
          `Workers: ${Object.entries(a.budget.providers).map(([p, b]) => `${p} ${b.workers.active}/${b.workers.cap ?? a.budget.slots}`).join(" · ")} (slots ${a.budget.slots})`,
        ]
      : []),
    "",
    `Retries: ${a.retries}`,
    `Escalations: ${a.escalations}`,
    `Provider cooldowns: ${a.cooldowns.join("; ") || "none"}`,
    "",
    `Latest commit: ${a.latestCommit ?? "-"}`,
    `Integration HEAD: ${a.integrationHead ?? "-"}`,
    "",
    `Current blocker: ${a.blocker ? `[${a.blocker.category}] ${a.blocker.reason}${a.blocker.humanDecision ? ` — decision: ${a.blocker.humanDecision}` : ""}` : "none"}`,
    `Next expected action: ${a.next}`,
    "",
    `Elapsed: ${a.elapsed}`,
    `Working tree safety: ${a.safety}`,
  ].join("\n");
}
