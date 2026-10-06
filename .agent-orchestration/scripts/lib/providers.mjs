// Provider availability + execution. Two real transports and one test double:
//   canvas : Agent Server REST API behind Agent Canvas (ACP over pinned local adapters)
//   cli    : direct headless CLI (claude -p / codex exec)
//   agy    : Antigravity CLI (Gemini models), headless stream-json
//   mock   : deterministic in-process handler (selftest only)
//
// Errors are CLASSIFIED so the dispatcher can tell "the provider is unavailable / rate-limited"
// (fall back to another provider, same scope, no attempt burned) from "the agent failed the task".
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { run, remoteSync, isRemotePath } from "./proc.mjs";
import * as dk from "./docker.mjs";
import { agentEnv, aoHome, userHome } from "./env.mjs";
import { ensureDir, readJson, writeJsonAtomic, nowIso } from "./store.mjs";
import { dirs } from "./paths.mjs";
import * as canvas from "../canvas/canvas.mjs";
import * as cl from "../canvas/client.mjs";

export const providersDir = () => path.join(aoHome(), "providers", "node_modules");

// subscription limits come in several wordings ("session limit", "weekly limit", "5-hour limit reached", "hit your … limit",
// Gemini's RESOURCE_EXHAUSTED); any of them is an outage that must not burn a task attempt
const RATE_LIMIT = /rate.?limit|(?:usage|session|weekly|daily|hourly|monthly|\d+[- ]hour)(?: \w+)? limit|limit (?:reached|exceeded)|hit your [\w -]{0,30}limit|resource[_ ]exhausted|quota|\b429\b|too many requests|overloaded|capacity|credit balance|try again (?:later|in)|exceeded your/i;
const AUTH = /not logged in|please (?:log ?in|run .*login)|\blogin required\b|unauthori[sz]ed|\b401\b|authentication (?:failed|required)|invalid api key|no auth|set an auth method|oauth|credentials? (?:not found|missing|expired)|refresh token/i;
const UNAVAILABLE = /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|service unavailable|\b50[234]\b|ACPSpawnError|ACPStartupTimeout|ACPInitError|FileNotFoundError/i;

const UNSUPPORTED = /IneligibleTier|no longer supported|migrate to the Antigravity/i;

export function classifyError(text = "") {
  if (UNSUPPORTED.test(text)) return "unsupported";
  if (RATE_LIMIT.test(text)) return "rate_limit";
  if (AUTH.test(text)) return "auth";
  if (UNAVAILABLE.test(text)) return "unavailable";
  return "agent_error";
}

/* ----------------------------------------------------------- availability ------------ */

const CREDS = {
  claude: () => fs.existsSync(path.join(userHome(), ".claude", ".credentials.json")),
  codex: () => fs.existsSync(path.join(userHome(), ".codex", "auth.json")),
  gemini: () => agyLoggedIn(),
};

export function agyExe() {
  const p = path.join(process.env.LOCALAPPDATA ?? "", "agy", "bin", "agy.EXE");
  return fs.existsSync(p) ? p : null;
}

let agyCache = { at: 0, ok: false, models: [] };
/** agy has no credential file we can stat; ask it (cheap `agy models`), cached for 10 minutes. */
export function agyLoggedIn() {
  const exe = agyExe();
  if (!exe) return false;
  if (Date.now() - agyCache.at < 600_000) return agyCache.ok;
  const r = spawnSync(exe, ["models"], { encoding: "utf8", windowsHide: true, timeout: 25_000, env: agentEnv() });
  const models = (r.stdout ?? "")
    .split("\n")
    .map((l) => l.split(/\s+/)[0])
    .filter((id) => /^[a-z0-9][a-z0-9.-]+$/i.test(id) && id !== "Fetching");
  agyCache = { at: Date.now(), ok: r.status === 0 && /gemini/i.test(r.stdout ?? ""), models };
  return agyCache.ok;
}

/** model IDs the logged-in Antigravity account can use right now (from `agy models`) */
export function agyModels() {
  agyLoggedIn();
  return agyCache.models;
}

/** the pinned model for a call: config.providers.<name>.agy.models[hint] → .model */
export function pinnedModel(cfg, name, hint) {
  const p = cfg.orch.providers[name];
  const m = p?.agy ?? p?.cli;
  return m?.models?.[hint] ?? m?.model ?? null;
}

const PROFILE_DEPTHS = ["light", "standard", "deep"];

/**
 * Depth (light | standard | deep, decided by the Claude Manager and clamped by the governor) → the concrete model and
 * reasoning effort of one provider. Gemini/agy: the effort is part of the model id (agy.models[depth]; no deep model
 * pinned → standard). Claude/Codex: cli.model with cli.profiles[depth] = { model?, effort? } (null effort = the CLI default).
 */
export function profileFor(cfg, name, depth) {
  const p = cfg.orch.providers[name] ?? {};
  const d = PROFILE_DEPTHS.includes(depth) ? depth : "standard";
  if (p.agy) {
    const m = p.agy.models ?? {};
    return { depth: d, model: m[d] ?? m.standard ?? p.agy.model ?? null, effort: null };
  }
  const prof = p.cli?.profiles?.[d] ?? {};
  return { depth: d, model: prof.model ?? p.cli?.model ?? null, effort: prof.effort ?? null };
}

/* ---- which optional flags the installed CLIs understand (written by preflight; unknown = do not pass them) ---- */

const capsFile = () => path.join(dirs.state, "provider-caps.json");
export const cliCaps = () => readJson(capsFile(), {});

/** Probe `--help` of the provider CLIs once (preflight). An effort flag is only ever passed when its CLI documents it. */
export function detectCliCaps(cfg) {
  const help = (argv) => {
    try {
      const r = dk.isDocker(cfg)
        ? dk.docker(["exec", cfg.orch.sandbox.container, ...argv], { timeoutMs: 30_000 })
        : spawnSync(argv[0] === "claude" ? claudeExe() : process.execPath, argv[0] === "claude" ? argv.slice(1) : [cliEntry("codex"), ...argv.slice(1)], { encoding: "utf8", windowsHide: true, timeout: 30_000, env: agentEnv() });
      return `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    } catch {
      return "";
    }
  };
  const caps = { checkedAt: nowIso() };
  if (cfg.orch.providers.claude?.enabled !== false && cfg.orch.providers.claude?.transport !== "mock") caps.claude = { effort: /--effort\b/.test(help(["claude", "--help"])) };
  if (cfg.orch.providers.codex?.enabled !== false && cfg.orch.providers.codex?.transport !== "mock" && (dk.isDocker(cfg) || cliEntry("codex"))) caps.codex = { reasoningEffort: /(?:-c,\s*)?--config\b/.test(help(["codex", "exec", "--help"])) };
  writeJsonAtomic(capsFile(), caps);
  return caps;
}

/**
 * Argument vector (without the executable) for one headless CLI call. Pure: the self-test checks exactly what a worker gets.
 * claude: --model always explicit, --effort only when the profile sets one AND the installed CLI supports it.
 * codex:  -m always explicit, -c model_reasoning_effort="…" under the same two conditions.
 */
export function cliArgs(cfg, name, { read = false, depth = "standard", cwd = ".", outFile = null, container = false, caps = cliCaps() } = {}) {
  const prof = profileFor(cfg, name, depth);
  if (name === "claude") {
    const a = ["-p", "--output-format", "json", "--no-session-persistence", "--permission-mode", read ? "plan" : "bypassPermissions"];
    if (prof.model) a.push("--model", prof.model);
    if (prof.effort && caps?.claude?.effort) a.push("--effort", prof.effort);
    return a;
  }
  if (name === "codex") {
    const a = container ? ["exec", "-C", cwd, "--skip-git-repo-check", "--dangerously-bypass-approvals-and-sandbox", "-o", outFile] : ["exec", "-C", cwd, "-s", read ? "read-only" : "workspace-write", "--skip-git-repo-check", "-o", outFile];
    if (prof.model) a.push("-m", prof.model);
    if (prof.effort && caps?.codex?.reasoningEffort) a.push("-c", `model_reasoning_effort="${prof.effort}"`);
    a.push("-");
    return a;
  }
  throw new Error(`no CLI argument builder for ${name}`);
}

function adapterEntry(spec) {
  return path.join(providersDir(), ...spec.package.split("/"), spec.entry);
}

function cliEntry(name) {
  if (name === "codex") {
    const g = path.join(process.env.APPDATA ?? "", "npm", "node_modules", "@openai", "codex", "bin", "codex.js");
    return fs.existsSync(g) ? g : null;
  }
  return null; // claude: native exe on PATH
}

function claudeExe() {
  const p = path.join(userHome(), ".local", "bin", "claude.exe");
  return fs.existsSync(p) ? p : "claude";
}

let loginCache = { at: 0, v: null };
function containerLogins(cfg) {
  if (Date.now() - loginCache.at > 30_000) loginCache = { at: Date.now(), v: dk.loginState(cfg) };
  return loginCache.v;
}

/**
 * Where a Gemini (agy) call runs when the sandbox is on: an EMPTY workspace on the host, read-only mode. One directory per
 * worker/role, emptied before every call, so parallel Gemini workers never share a context and nothing carries over.
 */
export function policyWorkspace(key = "shared") {
  const dir = path.join(aoHome(), "sandbox", "empty-ws", String(key).replace(/[^A-Za-z0-9-]+/g, "-").slice(0, 60) || "shared");
  fs.rmSync(dir, { recursive: true, force: true });
  return ensureDir(dir);
}

export function providerStatus(cfg, name) {
  const p = cfg.orch.providers[name];
  if (!p) return { name, available: false, reason: "not configured" };
  if (p.transport === "mock") return { name, available: true, transport: "mock" };
  if (!p.enabled) return { name, available: false, reason: "disabled in config" };
  if (dk.isDocker(cfg)) {
    if (p.engine === "agy") {
      // agy keeps its login in the Windows Credential Manager, so it cannot live in the Linux container. It is
      // used for READ-ONLY roles only, from an empty workspace, headless (tool permissions auto-denied).
      return agyLoggedIn()
        ? { name, available: true, transports: ["agy"], engine: "agy", isolation: "policy (headless plan mode, empty workspace; no slot access — writes go through patch mode)", writeMode: "patch", readOnlyOnly: true }
        : { name, available: false, reason: "agy (Antigravity) is not logged in on the host", needsLogin: true };
    }
    const ok = !!containerLogins(cfg)?.[name];
    return ok
      ? { name, available: true, transports: ["cli"], isolation: "docker container" }
      : { name, available: false, reason: "not logged in inside the sandbox container — run: npm run agents:sandbox:login -- " + name, needsLogin: true };
  }
  const loggedIn = CREDS[name]?.() ?? false;
  if (!loggedIn) return { name, available: false, reason: "not logged in (subscription login missing)", needsLogin: true };
  if (p.engine === "agy") return { name, available: true, transports: ["agy"], engine: "agy" };
  const out = { name, available: false, transports: [] };
  const acpOk = fs.existsSync(adapterEntry(p.acp));
  const cliOk = name === "claude" ? true : !!cliEntry(name) && fs.existsSync(cliEntry(name));
  if (acpOk) out.transports.push("canvas");
  if (cliOk) out.transports.push("cli");
  out.available = out.transports.length > 0;
  if (!out.available) out.reason = "no pinned adapter / CLI found";
  return out;
}

/* ----------------------------------------------------------- result extraction ------- */

export const RESULT_BEGIN = "AO_RESULT_BEGIN";
export const RESULT_END = "AO_RESULT_END";

export function extractResult(text = "") {
  const re = new RegExp(`${RESULT_BEGIN}\\s*([\\s\\S]*?)\\s*${RESULT_END}`, "g");
  let m;
  let last = null;
  while ((m = re.exec(text))) last = m[1];
  const candidate = last ?? [...text.matchAll(/```json\s*([\s\S]*?)```/g)].pop()?.[1] ?? null;
  if (!candidate) return { ok: false, error: `no ${RESULT_BEGIN}…${RESULT_END} block in the agent's final message` };
  const cleaned = candidate.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  try {
    return { ok: true, value: JSON.parse(cleaned) };
  } catch (e) {
    return { ok: false, error: `result block is not valid JSON: ${e.message}` };
  }
}

/* ----------------------------------------------------------- transports --------------- */

function modeFor(cfg, name, mode) {
  const kind = mode === "read" ? "read" : "write";
  const spec = cfg.orch.providers[name];
  return spec.acp?.modes?.[kind] ?? null;
}

async function viaCanvas(cfg, name, { cwd, prompt, mode, timeoutMs, tag, logDir, signal }) {
  const p = cfg.orch.providers[name];
  const h = await canvas.health();
  if (!h.ok) return { ok: false, errorKind: "unavailable", error: "Agent Canvas is not healthy" };
  const entry = adapterEntry(p.acp);
  const command = entry.endsWith(".exe") ? [entry] : [process.execPath, entry, ...(p.acp.args ?? [])];
  const agent = {
    acp_server: p.acp.server,
    acp_command: command,
    acp_startup_timeout: 180,
    acp_prompt_timeout: Math.max(300, Math.round(timeoutMs / 1000)),
    ...(p.acp.model ? { acp_model: p.acp.model } : {}),
    ...(modeFor(cfg, name, mode) ? { acp_session_mode: modeFor(cfg, name, mode) } : {}),
  };
  const started = Date.now();
  let conv;
  try {
    conv = await cl.createConversation({ workingDir: cwd, agent, prompt, tags: { source: "agent-orchestration", ...tag } });
  } catch (e) {
    return { ok: false, errorKind: classifyError(String(e.message)), error: String(e.message).slice(0, 600) };
  }
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    cl.pause(conv.id).catch(() => {});
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await cl.waitUntilSettled(conv.id, { timeoutMs, startGraceMs: 240_000 });
    const events = await cl.listEvents(conv.id, 500);
    if (logDir) {
      ensureDir(logDir);
      fs.writeFileSync(path.join(logDir, `${tag?.role ?? "agent"}-${name}-events.json`), JSON.stringify(events.items ?? [], null, 1));
    }
    const fin = await cl.finalResponse(conv.id);
    const text = (fin.ok ? fin.response : "") ?? "";
    const errEvents = (events.items ?? []).filter((e) => /ConversationErrorEvent/.test(e.kind));
    const errText = errEvents.map((e) => `${e.code}: ${e.detail}`).join(" | ");
    if (aborted) return { ok: false, errorKind: "aborted", error: "aborted by graceful stop", text };
    if (res.timedOut) {
      cl.pause(conv.id).catch(() => {});
      return { ok: false, errorKind: "timeout", error: `agent exceeded ${Math.round(timeoutMs / 60000)} min`, text, conversationId: conv.id };
    }
    if (res.status === "error" || res.status === "never_started" || res.status === "stuck" || errEvents.length) {
      // codex-acp reports provider-side refusals inside the message text; classify both.
      const kind = classifyError(`${errText}\n${text}`);
      return { ok: false, errorKind: kind, error: (errText || text || res.status).slice(0, 800), text, conversationId: conv.id };
    }
    // Provider-side failures can also arrive as a "successful" run whose message is just an error JSON.
    if (/"type"\s*:\s*"error"/.test(text) && !text.includes(RESULT_BEGIN)) {
      return { ok: false, errorKind: classifyError(text), error: text.slice(0, 600), text, conversationId: conv.id };
    }
    return { ok: true, text, transport: "canvas", durationMs: Date.now() - started, conversationId: conv.id };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    keepRecent(conv.id, cfg);
  }
}

const created = [];
function keepRecent(id, cfg) {
  const keep = cfg.orch.canvas?.keepConversations ?? 10;
  created.push(id);
  while (created.length > keep) cl.deleteConversation(created.shift()).catch(() => {});
}

export async function disposeConversations() {
  while (created.length) await cl.deleteConversation(created.shift()).catch(() => {});
}

/** claude / codex CLI inside the sandbox container (the container IS the sandbox; permission prompts are off). */
async function viaCliContainer(cfg, name, args) {
  const { cwd, prompt, mode, timeoutMs, logDir, tag } = args;
  const read = mode === "read";
  const started = Date.now();
  let argv;
  let parse;
  let last = null;
  if (name === "claude") {
    argv = ["claude", ...cliArgs(cfg, name, { read, depth: args.depth ?? args.modelHint, container: true })];
    parse = (r) => {
      try {
        const j = JSON.parse(r.stdout);
        return { text: j.result ?? "", isError: !!j.is_error };
      } catch {
        return r.stdout;
      }
    };
  } else if (name === "codex") {
    last = "/tmp/codex-last-" + process.pid + "-" + Date.now() + ".txt";
    argv = ["codex", ...cliArgs(cfg, name, { read, depth: args.depth ?? args.modelHint, cwd, outFile: last, container: true })];
    parse = () => remoteSync(cwd, ["cat", last]).stdout || "";
  } else {
    return { ok: false, errorKind: "unavailable", error: "no container CLI transport for " + name };
  }
  const [file, ...rest] = argv;
  const r = await run(file, rest, {
    cwd,
    remoteEnv: { HOME: "/home/agent", NO_COLOR: "1", CI: "1", DISABLE_AUTOUPDATER: "1", AO_AGENT_PROCESS: "1" },
    input: prompt,
    timeoutMs,
    logFile: logDir ? path.join(logDir, (tag?.role ?? "agent") + "-" + name + "-container.log") : undefined,
  });
  if (r.timedOut) return { ok: false, errorKind: "timeout", error: "agent exceeded " + Math.round(timeoutMs / 60000) + " min" };
  const parsed = parse(r);
  if (last) remoteSync(cwd, ["rm", "-f", last]);
  const text = typeof parsed === "string" ? parsed : parsed.text;
  const failed = r.code !== 0 || (typeof parsed === "object" && parsed.isError);
  if (failed) return { ok: false, errorKind: classifyError(r.stderr + "\n" + text), error: (r.stderr + "\n" + text).trim().slice(0, 800), text };
  return { ok: true, text, transport: "container-cli", durationMs: Date.now() - started };
}

async function viaCli(cfg, name, { cwd, prompt, mode, timeoutMs, logDir, tag, modelHint, depth }) {
  if (isRemotePath(cwd)) return viaCliContainer(cfg, name, { cwd, prompt, mode, timeoutMs, logDir, tag, modelHint, depth });
  const read = mode === "read";
  const started = Date.now();
  let file;
  let args;
  let parse = (r) => r.stdout;
  if (name === "claude") {
    file = claudeExe();
    args = cliArgs(cfg, name, { read, depth: depth ?? modelHint });
    parse = (r) => {
      try {
        const j = JSON.parse(r.stdout);
        return { text: j.result ?? "", isError: !!j.is_error };
      } catch {
        return r.stdout;
      }
    };
  } else if (name === "codex") {
    const entry = cliEntry("codex");
    file = process.execPath;
    const out = path.join(ensureDir(logDir ?? path.join(aoHome(), "run")), `codex-last-${process.pid}-${Date.now()}.txt`);
    args = [entry, ...cliArgs(cfg, name, { read, depth: depth ?? modelHint, cwd, outFile: out })];
    parse = () => (fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "");
  } else {
    return { ok: false, errorKind: "unavailable", error: `no CLI transport for ${name}` };
  }
  const r = await run(file, args, { cwd, env: agentEnv(), input: prompt, timeoutMs, logFile: logDir ? path.join(logDir, `${tag?.role ?? "agent"}-${name}-cli.log`) : undefined });
  if (r.timedOut) return { ok: false, errorKind: "timeout", error: `agent exceeded ${Math.round(timeoutMs / 60000)} min` };
  const parsed = parse(r);
  const text = typeof parsed === "string" ? parsed : parsed.text;
  const failed = r.code !== 0 || (typeof parsed === "object" && parsed.isError);
  if (failed) return { ok: false, errorKind: classifyError(`${r.stderr}\n${text}`), error: `${r.stderr}\n${text}`.trim().slice(0, 800), text };
  return { ok: true, text, transport: "cli", durationMs: Date.now() - started };
}

/** Antigravity CLI (Gemini models), headless, prompt delivered as one stream-json message on stdin. */
async function viaAgy(cfg, name, { cwd, prompt, mode, timeoutMs, logDir, tag, modelHint, depth }) {
  const p = cfg.orch.providers[name];
  const exe = agyExe();
  if (!exe) return { ok: false, errorKind: "unavailable", error: "agy (Antigravity CLI) not installed" };
  const read = mode === "read";
  if (dk.isDocker(cfg)) {
    if (!read) return { ok: false, errorKind: "unavailable", error: "agy is read-only inside the sandbox policy (its login lives in the Windows Credential Manager, so it cannot be containerised)" };
    cwd = policyWorkspace(`${tag?.worker ?? tag?.task ?? tag?.plan ?? tag?.lead ?? "ao"}-${tag?.role ?? "agent"}`); // an EMPTY directory per worker/role: nothing of the repo, the host or another worker is in it
  }
  const args = ["--input-format", "stream-json", "--output-format", "stream-json", "--print=", "--mode", read ? "plan" : "accept-edits"];
  if (!read) args.push("--dangerously-skip-permissions"); // headless cannot ask; the slot is isolated and scope-guarded
  const model = profileFor(cfg, name, depth ?? modelHint).model;
  if (model) args.push("--model", model);
  const started = Date.now();
  const r = await run(exe, args, {
    cwd,
    env: agentEnv(),
    input: JSON.stringify({ event: "user", message: { role: "user", content: prompt } }) + "\n",
    timeoutMs,
    logFile: logDir ? path.join(logDir, `${tag?.role ?? "agent"}-${name}-agy.log`) : undefined,
  });
  if (r.timedOut) return { ok: false, errorKind: "timeout", error: `agent exceeded ${Math.round(timeoutMs / 60000)} min` };
  const events = r.stdout.split("\n").filter(Boolean).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return {};
    }
  });
  const res = events.find((e) => e.event === "result")?.result;
  const text = res?.response ?? "";
  if (!res || res.status !== "SUCCESS") {
    const msg = `${res?.error ?? ""}\n${r.stderr}`.trim();
    return { ok: false, errorKind: classifyError(msg), error: (msg || "agy returned no result").slice(0, 800), text };
  }
  if (!text.trim()) return { ok: false, errorKind: "agent_error", error: `agy produced no output (${r.stderr.trim().slice(0, 300)})` };
  return { ok: true, text, transport: "agy", durationMs: Date.now() - started };
}

async function viaMock(cfg, name, args) {
  const handler = cfg.mockHandlers?.[name];
  if (!handler) return { ok: false, errorKind: "unavailable", error: `no mock handler for ${name}` };
  try {
    const text = await handler({ ...args, provider: name, profile: profileFor(cfg, name, args.depth ?? args.modelHint) });
    return { ok: true, text, transport: "mock", durationMs: 1 };
  } catch (e) {
    return { ok: false, errorKind: e.kind ?? "agent_error", error: String(e.message) };
  }
}

/** Run one agent turn on ONE provider (no fallback here — see dispatch.mjs). */
export async function runOnProvider(cfg, name, args) {
  const spec = cfg.orch.providers[name];
  const prof = profileFor(cfg, name, args.depth ?? args.modelHint);
  if (spec.transport === "mock") return { provider: name, model: prof.model, effort: prof.effort, ...(await viaMock(cfg, name, args)) };
  const status = providerStatus(cfg, name);
  if (!status.available) return { provider: name, ok: false, errorKind: status.needsLogin ? "auth" : "unavailable", error: status.reason };
  const order = dk.isDocker(cfg) ? [spec.engine === "agy" ? "agy" : "cli"] : [spec.transport, spec.fallbackTransport].filter(Boolean);
  let last;
  for (const t of order) {
    if (!status.transports.includes(t)) continue;
    const r = t === "canvas" ? await viaCanvas(cfg, name, args) : t === "agy" ? await viaAgy(cfg, name, args) : await viaCli(cfg, name, args);
    last = { provider: name, model: prof.model, effort: prof.effort, ...r };
    if (r.ok) return last;
    // only fall through to the other transport for infrastructure-type failures
    if (!["unavailable", "timeout"].includes(r.errorKind) || r.errorKind === "timeout") return last;
  }
  return last ?? { provider: name, ok: false, errorKind: "unavailable", error: "no usable transport" };
}
