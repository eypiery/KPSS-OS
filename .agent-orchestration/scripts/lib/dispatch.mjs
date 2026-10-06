// Role dispatch with provider fallback. Fallback changes the PROVIDER only — never the prompt's
// scope, never the task. Outages (rate limit / not logged in / transport down) do not burn a
// task attempt.
import path from "node:path";
import { dirs } from "./paths.mjs";
import { readJson, writeJsonAtomic, nowIso } from "./store.mjs";
import { providerStatus, runOnProvider, extractResult } from "./providers.mjs";
import { assertValid, validate } from "./validate.mjs";
import { minutes } from "./config.mjs";
import { logEvent } from "./tasks.mjs";
import * as dk from "./docker.mjs";
import { isRemotePath } from "./proc.mjs";
import { extractPatch, applyPatch } from "./patch.mjs";
import { capable, providerOrder } from "./router.mjs";
import * as G from "./governor.mjs";
import { ensureDir } from "./store.mjs";
import fs from "node:fs";

const healthFile = () => path.join(dirs.state, "provider-health.json");
const readHealth = () => readJson(healthFile(), {});

function markOutage(provider, kind, detail, cfg) {
  const h = readHealth();
  const prev = h[provider] ?? { strikes: 0 };
  const steps = cfg.orch.retry.providerBackoffMinutes;
  const strikes = (prev.strikes ?? 0) + 1;
  let wait = kind === "unsupported" ? 24 * 60 : kind === "auth" ? 30 : steps[Math.min(strikes - 1, steps.length - 1)];
  // Subscription limits say when they reset ("resets 12:40am (Europe/Istanbul)"): sleep until then (max 8 h).
  const reset = kind === "rate_limit" ? String(detail).match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i) : null;
  if (reset) {
    let h = Number(reset[1]) % 12 + (reset[3].toLowerCase() === "pm" ? 12 : 0);
    const target = new Date();
    target.setHours(h, Number(reset[2] ?? 0), 30, 0);
    if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
    const mins = Math.ceil((target.getTime() - Date.now()) / 60_000);
    if (mins > wait && mins <= 8 * 60) wait = mins;
  }
  h[provider] = { kind, detail: String(detail).slice(0, 300), strikes, until: new Date(Date.now() + minutes(wait)).toISOString(), at: nowIso() };
  writeJsonAtomic(healthFile(), h);
  logEvent("provider.outage", { provider, kind, waitMinutes: wait });
  return h[provider];
}

function markHealthy(provider) {
  const h = readHealth();
  if (h[provider]) {
    delete h[provider];
    writeJsonAtomic(healthFile(), h);
  }
}

export function providerCooldown(provider) {
  const e = readHealth()[provider];
  return e && Date.parse(e.until) > Date.now() ? e : null;
}

export const realKeys = (obj) => Object.keys(obj).filter((k) => !k.startsWith("$"));

export function healthReport(cfg) {
  const out = {};
  for (const name of realKeys(cfg.orch.providers)) {
    const s = providerStatus(cfg, name);
    out[name] = { ...s, cooldown: providerCooldown(name) ?? undefined };
  }
  return out;
}

export { providerOrder } from "./router.mjs";

/**
 * @param roleKey  planner | implementer | tester | reviewer | specGuardian
 * @param opts     { cwd, prompt (string | (provider,{patchMode})=>string), mode, timeoutMs, logDir, tag, sensitive, avoid, resultSchema?, signal, requireResult,
 *                   order?: explicit provider order (the router's, for the implementer), depth?: light|standard|deep or (provider) => depth
 *                   (legacy: modelHint), admit?: (provider) => true | { ok, reason?, retryAfterMs? } — the governor / worker pool may
 *                   refuse a fallback provider (a refusal is a wait, never a failed attempt),
 *                   worker?: id or (provider) => id — the worker this call belongs to (ledger, events, per-worker workspace),
 *                   stickyProvider?: a provider that fails to deliver
 *                   keeps the failure (no silent hand-over to the next one), patch?: { allowed, accept, optional } for patch-mode providers }
 * @returns {Promise<{ok:boolean, provider?:string, result?:any, text?:string, outage?:boolean, retryAfterMs?:number, error?:string, errorKind?:string, tried:object[]}>}
 */
export async function runRole(cfg, roleKey, opts) {
  try {
    return await runRoleInner(cfg, roleKey, opts);
  } finally {
    if (isRemotePath(opts.cwd)) dk.sanitizeSlot(opts.cwd); // agent code just ran in this slot: re-assert trust in its .git
  }
}

/**
 * Judge ONE provider reply: result block (schema-checked) and, for patch-mode providers, the patch (applied to the slot,
 * all-or-nothing). Returns { result, patch, problem, resultMissing }; a problem means "ask the same provider again".
 */
function settle(opts, roleKey, provider, r, patchMode, resultRequired) {
  let result = null;
  let resultProblem = null;
  if (opts.resultSchema) {
    const ex = extractResult(r.text);
    if (ex.ok) {
      const errs = validate(opts.resultSchema, ex.value);
      if (errs.length) resultProblem = `the AO_RESULT JSON does not match the required schema: ${errs.slice(0, 3).join("; ")}`;
      else result = ex.value;
    } else resultProblem = ex.error;
  }
  if (resultProblem && resultRequired) return { problem: `your previous reply did not end with a valid AO_RESULT_BEGIN … AO_RESULT_END JSON block (${resultProblem}). End with exactly that block.` };

  let patch = null;
  if (patchMode && result?.status !== "blocked") {
    const px = extractPatch(r.text);
    if (px.raw !== undefined && opts.logDir) {
      try {
        ensureDir(opts.logDir);
        fs.writeFileSync(path.join(opts.logDir, `${roleKey}-${provider}.patch.txt`), px.raw);
      } catch {
        /* the patch file is an audit aid only */
      }
    }
    const optional = !!opts.patch?.optional;
    if (!px.ok && (px.present || !optional)) return { problem: `your reply contains no usable patch (${px.error}). Send the changes as ONE AO_PATCH_BEGIN … AO_PATCH_END block in the exact format described above.` };
    if (px.ok && px.ops.length === 0 && !optional) return { problem: "the patch block is empty — send the changes as FILE / NEWFILE / DELETE blocks." };
    if (px.ok && px.ops.length) {
      const ap = applyPatch(opts.cwd, px.ops, { allowed: opts.patch?.allowed, accept: opts.patch?.accept });
      if (!ap.ok) return { problem: `your patch was rejected and NOTHING was applied:\n- ${ap.errors.join("\n- ")}\nSend the COMPLETE corrected patch.` };
      patch = { applied: ap.applied };
    }
  }
  return { result, patch, resultMissing: !!resultProblem };
}

async function runRoleInner(cfg, roleKey, opts) {
  const role = cfg.orch.roles[roleKey];
  const readOnly = role.mode === "read";
  const order = opts.order
    ? capable(cfg, role, opts.order.filter((p) => cfg.orch.providers[p]?.enabled !== false))
    : providerOrder(cfg, roleKey, { sensitive: opts.sensitive, avoid: opts.avoid });
  const tried = [];
  const resultRequired = readOnly || !!opts.requireResult;
  let soonest = Infinity;

  for (const provider of order) {
    const cool = providerCooldown(provider);
    if (cool) {
      tried.push({ provider, skipped: `cooldown until ${cool.until} (${cool.kind})` });
      soonest = Math.min(soonest, Date.parse(cool.until) - Date.now());
      continue;
    }
    // the Budget/Limit Governor: a refused call is a wait (outage semantics), never a failed attempt
    const budget = G.admitCall(cfg, provider, roleKey);
    if (!budget.ok) {
      tried.push({ provider, skipped: budget.reason });
      soonest = Math.min(soonest, budget.retryAfterMs);
      continue;
    }
    // the implementer's worker may only move to another provider when the governor allows it (worker cap; Claude is not
    // spent on LOW/MEDIUM work because a cheaper worker is briefly cooling down) — a refusal is a wait, never an attempt
    if (opts.admit) {
      const adm = opts.admit(provider);
      if (adm !== true && !adm?.ok) {
        tried.push({ provider, skipped: adm?.reason ?? `no free ${provider} worker (worker cap)` });
        soonest = Math.min(soonest, adm?.retryAfterMs ?? 60_000);
        continue;
      }
    }
    const status = providerStatus(cfg, provider);
    if (!status.available) {
      tried.push({ provider, skipped: status.reason });
      continue;
    }
    const depth = typeof opts.depth === "function" ? opts.depth(provider) : opts.depth ?? opts.modelHint ?? null;
    const worker = typeof opts.worker === "function" ? opts.worker(provider) : opts.worker ?? null;
    // a provider WITHOUT slot access (Gemini/agy) writes through patch mode: it is called read-only and its patch is applied here
    const patchMode = cfg.orch.providers[provider].writeMode === "patch" && !readOnly;
    // up to 3 tries per provider for a missing/invalid result block (read roles) or an unusable patch (patch mode)
    const formatTries = resultRequired || patchMode ? 3 : 1;
    let reminder = "";
    let lastProblem = "";
    let lastText = "";
    let wentDown = false; // left the loop because the provider is unavailable — that is an outage, never a failed attempt
    for (let i = 0; i < formatTries; i++) {
      const base = typeof opts.prompt === "function" ? opts.prompt(provider, { patchMode }) : opts.prompt;
      const t0 = Date.now();
      const r = await runOnProvider(cfg, provider, {
        cwd: opts.cwd,
        prompt: i === 0 ? base : `${base}\n\nREMINDER: ${reminder}`,
        mode: patchMode || readOnly ? "read" : opts.mode ?? "write",
        timeoutMs: opts.timeoutMs,
        logDir: opts.logDir,
        tag: { ...opts.tag, role: roleKey, ...(worker ? { worker } : {}) },
        signal: opts.signal,
        modelHint: depth,
        depth,
      });
      tried.push({ provider, ok: r.ok, errorKind: r.errorKind, transport: r.transport, error: r.error?.slice(0, 200) });
      logEvent("provider.call", { provider, role: roleKey, ok: r.ok, errorKind: r.errorKind ?? null, ms: Date.now() - t0, patchMode, ...(opts.tag?.task ? { task: opts.tag.task } : {}), ...(worker ? { worker } : {}), ...(depth ? { depth } : {}) });
      G.recordCall({ provider, role: roleKey, ok: r.ok, errorKind: r.errorKind ?? null, task: opts.tag?.task ?? null, worker, depth });
      if (!r.ok) {
        if (r.errorKind === "aborted") return { ok: false, errorKind: "aborted", error: r.error, tried };
        if (["rate_limit", "auth", "unavailable", "unsupported"].includes(r.errorKind)) {
          const o = markOutage(provider, r.errorKind, r.error, cfg);
          soonest = Math.min(soonest, Date.parse(o.until) - Date.now());
          wentDown = true;
          break; // next provider
        }
        if (readOnly) break; // timeout / agent error on a read role: try another provider
        return { ok: false, provider, errorKind: r.errorKind, error: r.error, text: r.text, tried, depth, worker, model: r.model ?? null };
      }
      markHealthy(provider);
      lastText = r.text;
      const j = settle(opts, roleKey, provider, r, patchMode, resultRequired);
      const independent = opts.avoid ? provider !== opts.avoid : null;
      if (!j.problem) return { ok: true, provider, result: j.result, text: r.text, tried, transport: r.transport, patch: j.patch ?? null, independent, depth, worker, model: r.model ?? null, ...(j.resultMissing ? { resultMissing: true } : {}) };
      lastProblem = j.problem;
      reminder = j.problem;
      tried.push({ provider, formatProblem: j.problem.slice(0, 200) });
    }
    if (opts.stickyProvider && patchMode && !wentDown && lastProblem) {
      // the implementer could not deliver a usable patch: that is ITS failed attempt (counts towards escalation), not a reason to
      // silently spend another provider's quota inside the same attempt
      return { ok: false, provider, errorKind: "agent_error", error: `${provider} did not deliver a usable result after 3 tries: ${lastProblem}`.slice(0, 800), text: lastText, tried, depth: typeof opts.depth === "function" ? opts.depth(provider) : opts.depth ?? null, worker: typeof opts.worker === "function" ? opts.worker(provider) : opts.worker ?? null };
    }
  }
  const everyOutage = tried.every((t) => t.skipped || ["rate_limit", "auth", "unavailable", "unsupported"].includes(t.errorKind));
  if (everyOutage) {
    return { ok: false, outage: true, retryAfterMs: Number.isFinite(soonest) ? Math.max(soonest, 60_000) : minutes(5), error: "no provider available for role " + roleKey, tried };
  }
  return { ok: false, errorKind: "agent_error", error: "all providers failed to produce a valid result for role " + roleKey, tried };
}
