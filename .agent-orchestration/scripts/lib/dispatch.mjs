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

export function providerOrder(cfg, roleKey, { sensitive = false, avoid = null } = {}) {
  const role = cfg.orch.roles[roleKey];
  const base = sensitive && role.providersSensitive ? role.providersSensitive : role.providers;
  let list = base.filter((p) => cfg.orch.providers[p]?.enabled !== false);
  // the Gemini/agy engine cannot be containerised: inside the sandbox policy it only ever takes READ-ONLY roles
  if (dk.isDocker(cfg) && role.mode !== "read") list = list.filter((p) => cfg.orch.providers[p]?.engine !== "agy");
  if (avoid && role.preferDifferentFromImplementer) {
    list = [...list.filter((p) => p !== avoid), ...list.filter((p) => p === avoid)];
  }
  return list;
}

/**
 * @param roleKey  planner | implementer | tester | reviewer | specGuardian
 * @param opts     { cwd, prompt, mode, timeoutMs, logDir, tag, sensitive, avoid, resultSchema?, signal, requireResult }
 * @returns {Promise<{ok:boolean, provider?:string, result?:any, text?:string, outage?:boolean, retryAfterMs?:number, error?:string, errorKind?:string, tried:object[]}>}
 */
export async function runRole(cfg, roleKey, opts) {
  try {
    return await runRoleInner(cfg, roleKey, opts);
  } finally {
    if (isRemotePath(opts.cwd)) dk.sanitizeSlot(opts.cwd); // agent code just ran in this slot: re-assert trust in its .git
  }
}

async function runRoleInner(cfg, roleKey, opts) {
  const order = providerOrder(cfg, roleKey, { sensitive: opts.sensitive, avoid: opts.avoid });
  const tried = [];
  const readOnly = cfg.orch.roles[roleKey].mode === "read";
  let soonest = Infinity;

  for (const provider of order) {
    const cool = providerCooldown(provider);
    if (cool) {
      tried.push({ provider, skipped: `cooldown until ${cool.until} (${cool.kind})` });
      soonest = Math.min(soonest, Date.parse(cool.until) - Date.now());
      continue;
    }
    const status = providerStatus(cfg, provider);
    if (!status.available) {
      tried.push({ provider, skipped: status.reason });
      continue;
    }
    // up to 3 tries per provider for "no valid result block" on read-only roles
    const formatTries = readOnly || opts.requireResult ? 3 : 1;
    for (let i = 0; i < formatTries; i++) {
      const r = await runOnProvider(cfg, provider, {
        cwd: opts.cwd,
        prompt: i === 0 ? opts.prompt : `${opts.prompt}\n\nREMINDER: your previous reply did not end with a valid AO_RESULT_BEGIN … AO_RESULT_END JSON block. End with exactly that block.`,
        mode: readOnly ? "read" : opts.mode ?? "write",
        timeoutMs: opts.timeoutMs,
        logDir: opts.logDir,
        tag: { ...opts.tag, role: roleKey },
        signal: opts.signal,
      });
      tried.push({ provider, ok: r.ok, errorKind: r.errorKind, transport: r.transport, error: r.error?.slice(0, 200) });
      if (!r.ok) {
        if (r.errorKind === "aborted") return { ok: false, errorKind: "aborted", error: r.error, tried };
        if (["rate_limit", "auth", "unavailable", "unsupported"].includes(r.errorKind)) {
          const o = markOutage(provider, r.errorKind, r.error, cfg);
          soonest = Math.min(soonest, Date.parse(o.until) - Date.now());
          break; // next provider
        }
        if (readOnly) break; // timeout / agent error on a read role: try another provider
        return { ok: false, provider, errorKind: r.errorKind, error: r.error, text: r.text, tried };
      }
      markHealthy(provider);
      if (!opts.resultSchema) return { ok: true, provider, text: r.text, tried, transport: r.transport, independent: opts.avoid ? provider !== opts.avoid : null };
      const ex = extractResult(r.text);
      if (ex.ok) {
        const errs = validate(opts.resultSchema, ex.value);
        if (!errs.length) return { ok: true, provider, result: ex.value, text: r.text, tried, transport: r.transport, independent: opts.avoid ? provider !== opts.avoid : null };
        tried.push({ provider, resultInvalid: errs.slice(0, 3) });
      } else tried.push({ provider, resultInvalid: ex.error });
      if (!(readOnly || opts.requireResult)) {
        // write role: the git diff is the evidence; a missing/invalid result block is not fatal
        return { ok: true, provider, result: null, text: r.text, tried, transport: r.transport, resultMissing: true, independent: opts.avoid ? provider !== opts.avoid : null };
      }
    }
  }
  const everyOutage = tried.every((t) => t.skipped || ["rate_limit", "auth", "unavailable", "unsupported"].includes(t.errorKind));
  if (everyOutage) {
    return { ok: false, outage: true, retryAfterMs: Number.isFinite(soonest) ? Math.max(soonest, 60_000) : minutes(5), error: "no provider available for role " + roleKey, tried };
  }
  return { ok: false, errorKind: "agent_error", error: "all providers failed to produce a valid result for role " + roleKey, tried };
}
