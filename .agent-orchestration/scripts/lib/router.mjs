// Task router — which provider implements a task, and when the work moves up to the Lead Engineer.
//
// Authority split (non-negotiable):
//   * The LEAD ENGINEER (Claude) proposes a class per task and triages failures. It is a language model: advisory.
//   * This module is DETERMINISTIC. It computes a risk FLOOR from the task's files/keywords/size. The effective class is
//     max(floor, proposal): a model can raise the class but can never lower it below what the rules demand.
//   * Escalation is mechanical (failure counts per provider); the Lead cannot grant itself extra attempts or skip a gate.
//
// Classes:  LOW → MEDIUM → HIGH → CRITICAL   (+ CODEX_SPECIALIST: narrow, mechanical work for the scarce Codex quota)
import { matchesAny } from "./glob.mjs";
import { nowIso } from "./store.mjs";
import { saveTask } from "./tasks.mjs";
import { isTestFile } from "./scope.mjs";
import * as dk from "./docker.mjs";

export const CLASSES = ["LOW", "MEDIUM", "HIGH", "CRITICAL", "CODEX_SPECIALIST"];
const LADDER = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const rank = (c) => LADDER.indexOf(c);

const routing = (cfg) => cfg.orch.routing ?? null;
const configured = (cfg, p) => !!cfg.orch.providers[p] && cfg.orch.providers[p].enabled !== false;
export const isPatchProvider = (cfg, p) => cfg.orch.providers[p]?.writeMode === "patch";

/* ------------------------------------------------------------------------------ risk floor ------ */

const probe = (g) => g.replace(/[*?{}[\]]+/g, "x"); // a glob stands for "some path of that shape"
const rx = (list = []) => list.map((s) => new RegExp(s, "i"));

/** Narrow enough for Codex: few files, no wildcard directories. */
export function narrowScope(cfg, task) {
  const max = routing(cfg)?.codexSpecialist?.maxAllowedFiles ?? 3;
  return task.allowedFiles.length <= max && task.allowedFiles.every((g) => !g.includes("**"));
}

export function minimumClass(cfg, task) {
  const risk = routing(cfg)?.risk ?? {};
  let level = "LOW";
  const reasons = [];
  const bump = (to, why) => {
    if (rank(to) > rank(level)) level = to;
    if (!reasons.includes(`${to}: ${why}`)) reasons.push(`${to}: ${why}`);
  };
  const paths = task.allowedFiles.map(probe);
  for (const p of paths) {
    if (matchesAny(risk.critical?.paths ?? [], p)) bump("CRITICAL", `file area ${p} is auth/security/migration territory`);
    else if (matchesAny(risk.high?.paths ?? [], p)) bump("HIGH", `file area ${p} is architecture/contract territory`);
  }
  const text = `${task.title}\n${(task.acceptanceCriteria ?? []).join("\n")}`;
  for (const re of rx(risk.critical?.keywords)) if (re.test(text)) bump("CRITICAL", `task text matches /${re.source}/`);
  for (const re of rx(risk.high?.keywords)) if (re.test(text)) bump("HIGH", `task text matches /${re.source}/`);
  // a "module" is the directory (two levels deep at most) a file lives in — never the file name itself
  const unitOf = (p) => {
    const segs = p.split("/");
    return segs.length === 1 ? "." : segs.slice(0, Math.min(2, segs.length - 1)).join("/");
  };
  const units = new Set(paths.map(unitOf));
  if (units.size >= (risk.high?.crossModuleUnits ?? 3)) bump("HIGH", `touches ${units.size} separate modules (cross-module change)`);
  if (task.allowedFiles.length > (risk.high?.allowedFilesOver ?? 12)) bump("HIGH", `${task.allowedFiles.length} allowed files`);
  if (task.complexity === "sensitive") bump("HIGH", "the plan marked the task as sensitive");
  const docsOnly = task.allowedFiles.length > 0 && task.allowedFiles.every((g) => /^docs\/|\.md$/i.test(g));
  return { level, reasons, docsOnly };
}

function codexRuleMatches(cfg, task, floor) {
  const r = routing(cfg)?.codexSpecialist;
  if (!r || r.autoRoute === false || floor !== "LOW" || !narrowScope(cfg, task)) return null;
  if (rx(r.keywords).some((re) => re.test(task.title))) return "the title describes a mechanical change (lint/type fix, rename, small bugfix)";
  if (r.testOnly !== false && task.allowedFiles.every((g) => isTestFile(probe(g)))) return "the task only creates/extends tests in a handful of files";
  return null;
}

export function effectiveClass(cfg, task) {
  const rt = routing(cfg);
  const { level: floor, reasons, docsOnly } = minimumClass(cfg, task);
  const raw = task.classification?.proposed ?? null;
  let proposed = raw && CLASSES.includes(raw) ? raw : null;
  const source = proposed ? task.classification?.source ?? "lead" : "rules";
  const notes = [...reasons];
  if (!proposed) {
    const why = codexRuleMatches(cfg, task, floor);
    if (why) {
      proposed = "CODEX_SPECIALIST";
      notes.push(`CODEX_SPECIALIST (rule): ${why}`);
    } else proposed = docsOnly ? "LOW" : rt?.defaultClass ?? "MEDIUM";
  } else if (task.classification?.reason) notes.push(`${source} says ${proposed}: ${task.classification.reason}`);
  let cls = proposed;
  if (proposed === "CODEX_SPECIALIST") {
    if (floor !== "LOW" || !narrowScope(cfg, task)) {
      cls = rank(floor) > rank("MEDIUM") ? floor : "MEDIUM";
      notes.push(`CODEX_SPECIALIST refused (${floor !== "LOW" ? `risk floor ${floor}` : "scope too wide for a mechanical task"}) → ${cls}`);
    }
  } else if (rank(cls) < rank(floor)) {
    notes.push(`raised ${cls} → ${floor} by the deterministic risk floor (a model cannot lower it)`);
    cls = floor;
  }
  return { class: cls, proposed: raw, source, floor, reasons: notes };
}

/* ------------------------------------------------------------------------------ executions ------ */

export function beginExecution(task, attempt, provider, cls, extra = {}) {
  task.executions = (task.executions ?? []).filter((e) => e.attempt !== attempt);
  task.executions.push({ attempt, provider, class: cls, outcome: "running", at: nowIso(), ...extra });
  saveTask(task);
}
export function endExecution(task, attempt, outcome) {
  const e = (task.executions ?? []).find((x) => x.attempt === attempt);
  if (e) {
    e.outcome = outcome;
    saveTask(task);
  }
}
/** an outage / stop is not the provider's failure: forget the attempt */
export function dropExecution(task, attempt) {
  if (!task.executions) return;
  task.executions = task.executions.filter((e) => e.attempt !== attempt);
  saveTask(task);
}
export function failuresByProvider(task) {
  const out = {};
  for (const e of task.executions ?? []) if (e.outcome === "failed") out[e.provider] = (out[e.provider] ?? 0) + 1;
  return out;
}

/* ------------------------------------------------------------------------------ routing ---------- */

/**
 * @returns {{class:string, source:string, floor:string, reasons:string[], order:string[], escalated:object|null, modelHint:string, notes:string[]}}
 */
export function routeTask(cfg, task, { noPatch = false } = {}) {
  const rt = routing(cfg);
  const cls = effectiveClass(cfg, task);
  const notes = [];
  const roleList = cfg.orch.roles.implementer.providers.filter((p) => configured(cfg, p));
  const table = rt?.implementer?.[cls.class];
  let order = (table ?? roleList).filter((p) => configured(cfg, p));
  if (table && !order.length) {
    // A class table is an allowlist, even when all its providers are disabled. In particular,
    // LOW/MEDIUM must never recover through a generic Codex fallback; the pipeline blocks an empty order.
    notes.push(`no configured provider for class ${cls.class} (${table.join(", ")}) — no provider outside the class is substituted`);
  }

  // the Claude Manager's worker choice reorders INSIDE the class allowlist only (the governor rejected anything else at plan time)
  const want = task.dispatch?.worker ?? null;
  if (want && order.includes(want) && order[0] !== want) {
    order = [want, ...order.filter((p) => p !== want)];
    notes.push(`Claude Manager assigned ${want}`);
  }

  const to = task.takeover?.to ?? "claude";
  if (task.takeover) {
    // A takeover is an authority escalation, not a preference hint. If the Lead provider is
    // unavailable, keep the task queued for it instead of silently handing the work back down
    // (and if it is not configured at all, the empty order BLOCKS the task for a human).
    order = configured(cfg, to) ? [to] : [];
    notes.push(`Lead Engineer took the task over (${task.takeover.reason ?? "triage"})`);
  }
  let escalated = null;
  const fails = failuresByProvider(task);
  for (const [prov, rule] of Object.entries(rt?.escalation ?? {})) {
    if (prov.startsWith("$") || !rule?.afterFailures || !rule.to) continue;
    if ((fails[prov] ?? 0) >= rule.afterFailures) {
      // Two real implementation failures transfer the task to the configured authority for the
      // rest of the task. An outage refunds the attempt and waits; it must not downgrade again.
      // If that authority is not configured at all the order is empty (BLOCKED) — never a third try by `prov`.
      order = configured(cfg, rule.to) ? [rule.to] : [];
      escalated = { from: prov, to: rule.to, failures: fails[prov] };
      notes.push(`${prov} failed ${fails[prov]}× → escalated to ${rule.to}`);
    }
  }
  if (noPatch) {
    const before = order.length;
    order = order.filter((p) => !isPatchProvider(cfg, p));
    if (!order.length) order = [rt?.escalation?.gemini?.to ?? "claude"].filter((p) => configured(cfg, p));
    if (order.length !== before) notes.push("files too large to show a provider without tools → tool-using provider");
  }
  return { class: cls.class, source: cls.source, floor: cls.floor, reasons: cls.reasons, order, escalated, modelHint: cls.class === "LOW" ? "light" : "standard", notes };
}

/** explicit tester/reviewer preference per implementer provider (config.routing.byImplementer[role][implementer]) */
export function preferredByImplementer(cfg, roleKey, implementer) {
  return routing(cfg)?.byImplementer?.[roleKey]?.[implementer] ?? null;
}

/** The Gemini/agy engine cannot be containerised: inside the sandbox policy it only runs read-only roles, or write roles through PATCH mode. */
export function capable(cfg, role, list) {
  if (dk.isDocker(cfg) && role.mode !== "read") return list.filter((p) => cfg.orch.providers[p]?.engine !== "agy" || cfg.orch.providers[p]?.writeMode === "patch");
  return list;
}

/** Provider order for a role; with `avoid` (the implementer) a different provider goes first and the implementer's own stays last. */
export function providerOrder(cfg, roleKey, { sensitive = false, avoid = null } = {}) {
  const role = cfg.orch.roles[roleKey];
  const base = sensitive && role.providersSensitive ? role.providersSensitive : role.providers;
  let list = capable(cfg, role, base.filter((p) => cfg.orch.providers[p]?.enabled !== false));
  if (avoid && role.preferDifferentFromImplementer) {
    // another provider than the one that wrote the code goes first (explicit preference map when configured);
    // the implementer's own provider stays LAST — allowed only when nobody else is healthy, and then flagged DEGRADED
    const pref = preferredByImplementer(cfg, roleKey, avoid);
    const head = pref ? pref.filter((p) => list.includes(p)) : [];
    const rest = list.filter((p) => !head.includes(p) && p !== avoid);
    list = [...head, ...rest, ...list.filter((p) => p === avoid)];
  }
  return list;
}

/* ------------------------------------------------------------------------------ audit ------------ */

/** Static policy checks used by preflight/preautopilot: the routing table must say what the owner decided. */
export function validateRouting(cfg) {
  const rt = routing(cfg);
  const out = [];
  const add = (ok, name, detail = "") => out.push({ ok: !!ok, name, detail });
  if (!rt) return [{ ok: false, name: "routing table present", detail: "config.routing is missing" }];
  const roles = cfg.orch.roles;
  const first = (r) => roles[r]?.providers?.[0];
  add(first("lead") === "claude", "Lead Engineer = Claude", `lead providers: ${(roles.lead?.providers ?? []).join(" → ")}`);
  add(first("planner") === "gemini", "Planner primary = Gemini", (roles.planner?.providers ?? []).join(" → "));
  add(first("reviewer") === "gemini" && roles.reviewer.providers[1] === "claude" && roles.reviewer.providers.at(-1) === "codex", "Reviewer: Gemini → Claude → (Codex last resort)", roles.reviewer.providers.join(" → "));
  add(first("specGuardian") === "gemini" && roles.specGuardian.providers[1] === "claude" && roles.specGuardian.providers.at(-1) === "codex", "Spec Guardian: Gemini → Claude → (Codex last resort)", roles.specGuardian.providers.join(" → "));
  add(roles.implementer.providers.join(",") === "gemini,claude", "General implementer fallback: Gemini → Claude (no Codex)", roles.implementer.providers.join(" → "));
  for (const c of ["LOW", "MEDIUM"]) add(rt.implementer?.[c]?.join(",") === "gemini,claude", `${c} → Gemini → Claude only`, (rt.implementer?.[c] ?? []).join(" → "));
  for (const c of ["HIGH", "CRITICAL"]) add(rt.implementer?.[c]?.join(",") === "claude", `${c} → Claude only`, (rt.implementer?.[c] ?? []).join(" → "));
  add(rt.implementer?.CODEX_SPECIALIST?.join(",") === "codex,gemini,claude", "CODEX_SPECIALIST → Codex → Gemini → Claude", (rt.implementer?.CODEX_SPECIALIST ?? []).join(" → "));
  add(["LOW", "MEDIUM", "HIGH", "CRITICAL"].every((c) => !rt.implementer?.[c]?.includes("codex")), "Codex implements only CODEX_SPECIALIST tasks");
  add(rt.escalation?.gemini?.to === "claude" && rt.escalation.gemini.afterFailures === 2, "Gemini fails twice → Claude takes over");
  add(rt.escalation?.codex?.to === "claude" && rt.escalation.codex.afterFailures === 2, "Codex fails twice → Claude takes over");
  for (const [impl, want] of [["gemini", "claude"], ["claude", "gemini"], ["codex", "claude"]]) {
    const list = rt.byImplementer?.tester?.[impl] ?? [];
    add(list[0] === want && !list.includes(impl), `Tester when ${impl} implemented → ${want} first`, list.join(" → "));
  }
  const names = new Set([...Object.values(roles).flatMap((r) => r.providers ?? []), ...Object.values(rt.implementer ?? {}).flat()]);
  for (const p of names) add(configured(cfg, p), `provider "${p}" referenced by routing is configured and enabled`);
  add(isPatchProvider(cfg, "gemini"), "Gemini writes through patch mode (provider has no slot access)");
  const g = cfg.orch.providers.gemini?.agy;
  add(!!g?.models?.standard && !!g?.models?.light && g.model === g.models.standard, "Gemini 3.8 model IDs are pinned", `${g?.models?.standard} / ${g?.models?.light}`);
  return out;
}

/* ------------------------------------------------------------------------------ usage forecast --- */

// Rough size of one call in ~10k-token units: a tool-using implementation of a hard task is many times a review.
const UNITS = {
  implementer: { LOW: 3, MEDIUM: 4, HIGH: 12, CRITICAL: 14, CODEX_SPECIALIST: 4 },
  testerTools: 5, // runs tests, writes tests
  testerPatch: 2, // reads diff + tests, answers with a patch
  reviewer: 2.5,
  specGuardian: 3,
  planner: 4,
  leadPlan: 4,
  leadTriage: 3,
  triageRate: 0.15,
};
export const DEFAULT_MIX = { LOW: 2, MEDIUM: 4, HIGH: 2, CRITICAL: 1, CODEX_SPECIALIST: 1 };
/** KPSS-OS-like program work: auth / authority / migration heavy, so most tasks are risk-floored to HIGH or CRITICAL */
export const SECURITY_HEAVY_MIX = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 3, CODEX_SPECIALIST: 1 };

/**
 * Expected share of model work per provider for a task mix, assuming healthy providers and the routing table above.
 * Retries add ~30% to the implement/test/review chain. This is an ESTIMATE of limit consumption, not a measurement.
 * NOTE (inherent to the independence rule): every task Gemini implements is tested/reviewed/guarded by another provider,
 * i.e. Claude; so the more LOW/MEDIUM work there is, the higher Claude's share of CHECKING work becomes.
 */
export function forecastUsage(cfg, mix = DEFAULT_MIX, retryFactor = 1.3) {
  const rt = routing(cfg);
  const use = { claude: 0, gemini: 0, codex: 0 };
  const add = (p, u) => {
    if (p in use) use[p] += u;
  };
  const roleFirst = (role, impl) => {
    const pref = rt?.byImplementer?.[role]?.[impl];
    if (pref?.length) return pref[0];
    return cfg.orch.roles[role].providers.find((p) => p !== impl) ?? cfg.orch.roles[role].providers[0];
  };
  let tasks = 0;
  for (const [cls, n] of Object.entries(mix)) {
    tasks += n;
    const impl = rt?.implementer?.[cls]?.[0] ?? cfg.orch.roles.implementer.providers[0];
    const tester = roleFirst("tester", impl);
    for (let k = 0; k < n; k++) {
      add(impl, UNITS.implementer[cls] * retryFactor);
      add(tester, (isPatchProvider(cfg, tester) ? UNITS.testerPatch : UNITS.testerTools) * retryFactor);
      add(roleFirst("reviewer", impl), UNITS.reviewer * retryFactor);
      add(roleFirst("specGuardian", impl), UNITS.specGuardian * retryFactor);
    }
  }
  add(cfg.orch.roles.planner.providers[0], UNITS.planner);
  add(cfg.orch.roles.lead?.providers?.[0] ?? "claude", UNITS.leadPlan + tasks * UNITS.triageRate * UNITS.leadTriage);
  const total = Object.values(use).reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(Object.entries(use).map(([k, v]) => [k, Math.round((v / total) * 100)]));
}
