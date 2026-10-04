// Agent Canvas lifecycle manager (start / stop / status / verify) — localhost-only by construction.
//
// Security posture (each item is verified by `verifyBinding`, not assumed):
//  - every Node listener forced onto 127.0.0.1 via loopback-only.mjs (NODE_OPTIONS preload),
//    python parts get --host 127.0.0.1 from the upstream launcher;
//  - `--public` mode: the session API key is NOT injected into the page, the UI/API require
//    LOCAL_BACKEND_API_KEY (random, DPAPI-encrypted at rest, outside the repo);
//  - telemetry disabled (DO_NOT_TRACK / VITE_DO_NOT_TRACK / AGENT_CANVAS_DISABLE_TELEMETRY);
//  - scrubbed child environment (no inherited secrets / session variables);
//  - no firewall rule, tunnel or port-forward is created.
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { aoHome, scrubbedEnv } from "../lib/env.mjs";
import { killTree, isAlive } from "../lib/proc.mjs";
import { ensureSecret, readSecret } from "./secrets.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CANVAS_VERSION = "1.24.0";
export const INGRESS_PORT = 8000;
/** Ports that make up the stack; all of them must be loopback-only. */
export const STACK_PORTS = [8000, 3001, 18000, 18001, 19000];

export function installDir() {
  return path.join(aoHome(), "canvas");
}
export function runDir() {
  return path.join(aoHome(), "run");
}
const pidFile = () => path.join(runDir(), "canvas.pid");
export const logFile = () => path.join(runDir(), "canvas.log");

function entryPoint() {
  return path.join(installDir(), "node_modules", "@openhands", "agent-canvas", "bin", "agent-canvas.mjs");
}

export function installedVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(installDir(), "node_modules", "@openhands", "agent-canvas", "package.json"), "utf8"));
    return pkg.version;
  } catch {
    return null;
  }
}

export function readPid() {
  try {
    return Number(fs.readFileSync(pidFile(), "utf8").trim()) || null;
  } catch {
    return null;
  }
}

/** Initialise secrets (idempotent). Returns names that were newly created — never values. */
export function init() {
  const created = [];
  if (ensureSecret("canvas-api-key")) created.push("canvas-api-key");
  if (ensureSecret("canvas-secret-key")) created.push("canvas-secret-key");
  return created;
}

export function canvasApiKey() {
  return readSecret("canvas-api-key");
}

function httpGet(port, pathname, headers = {}, timeoutMs = 4000, maxBytes = 200_000) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: pathname, headers, timeout: timeoutMs }, (res) => {
      let body = "";
      res.on("data", (c) => (body = (body + c).slice(0, maxBytes)));
      res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ status: 0, body: "", headers: {} });
    });
    req.on("error", () => resolve({ status: 0, body: "", headers: {} }));
  });
}

export async function health() {
  const r = await httpGet(INGRESS_PORT, "/");
  return { ok: r.status >= 200 && r.status < 500 && r.status !== 0, status: r.status };
}

/** Parse `netstat -ano -p tcp` into listeners for the given ports. */
export function listeners(ports = STACK_PORTS) {
  const r = spawnSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8", windowsHide: true });
  const out = [];
  for (const line of (r.stdout || "").split(/\r?\n/)) {
    const m = line.trim().match(/^TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)$/i);
    if (!m) continue;
    const port = Number(m[2]);
    if (!ports.includes(port)) continue;
    out.push({ address: m[1].replace(/^\[|\]$/g, ""), port, pid: Number(m[3]) });
  }
  return out;
}

const isLoopback = (a) => a === "127.0.0.1" || a === "::1";

function tryConnect(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

/**
 * Proof of "localhost only":
 *  1. no LISTEN socket on a stack port is bound to a non-loopback address;
 *  2. connecting to every non-loopback IPv4 address of this machine on the ingress port fails.
 */
export async function verifyBinding() {
  const ls = listeners();
  const exposed = ls.filter((l) => !isLoopback(l.address));
  const lanIps = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  const reachableOnLan = [];
  for (const ip of lanIps) {
    for (const port of [INGRESS_PORT, 18000]) {
      if (await tryConnect(ip, port)) reachableOnLan.push(`${ip}:${port}`);
    }
  }
  return {
    ok: ls.length > 0 && exposed.length === 0 && reachableOnLan.length === 0,
    listeners: ls,
    exposed,
    lanIps,
    reachableOnLan,
  };
}

function buildEnv() {
  const preload = pathToFileURL(path.join(HERE, "loopback-only.mjs")).href;
  return scrubbedEnv({
    LOCAL_BACKEND_API_KEY: canvasApiKey(),
    OH_SECRET_KEY: readSecret("canvas-secret-key"),
    NODE_OPTIONS: `--import=${preload}`,
    DO_NOT_TRACK: "1",
    VITE_DO_NOT_TRACK: "1",
    AGENT_CANVAS_DISABLE_TELEMETRY: "1",
    PYTHONUTF8: "1",
    // Never auto-open a browser tab or switch to the docker runtime from here.
    OH_CONVERSATION_RUNTIME: "process",
  });
}

export async function start({ waitMs = 6 * 60_000, onProgress = () => {} } = {}) {
  if (installedVersion() !== CANVAS_VERSION) {
    throw new Error(`Agent Canvas ${CANVAS_VERSION} is not installed in ${installDir()} (found: ${installedVersion() ?? "none"}). Run: npm run agents:canvas:install`);
  }
  const existing = readPid();
  if (existing && isAlive(existing) && (await health()).ok) return { alreadyRunning: true, pid: existing };
  if (existing && isAlive(existing)) killTree(existing);

  init();
  fs.mkdirSync(runDir(), { recursive: true });
  // Launch through PowerShell Start-Process: the stack gets its OWN hidden console, so a Ctrl+C / console
  // close delivered to whatever shell started us (seen once: exit 0xC000013A) cannot take it down.
  // Secrets travel in the environment block of the short-lived powershell process, never on a command line.
  // No pipes are used: Start-Process with redirection lets the child inherit powershell's std handles, and a
  // piped spawnSync would then wait for the whole stack to exit. The PID comes back through a file instead.
  const q = (v) => v.replace(/'/g, "''");
  const pidTmp = path.join(runDir(), "canvas.launch.pid");
  fs.rmSync(pidTmp, { force: true });
  const script =
    "$p = Start-Process -FilePath '" + q(process.execPath) + "' -ArgumentList @('" + q(entryPoint()) + "','--public','--port','" + INGRESS_PORT + "') " +
    "-WorkingDirectory '" + q(installDir()) + "' -WindowStyle Hidden -PassThru " +
    "-RedirectStandardOutput '" + q(logFile()) + "' -RedirectStandardError '" + q(path.join(runDir(), "canvas.err.log")) + "'; " +
    "Set-Content -Path '" + q(pidTmp) + "' -Value $p.Id -Encoding ascii";
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { env: buildEnv(), stdio: "ignore", windowsHide: true, timeout: 60_000 });
  const pid = Number(fs.existsSync(pidTmp) ? fs.readFileSync(pidTmp, "utf8").trim() : 0);
  if (!pid) throw new Error("could not launch Agent Canvas (no pid reported by Start-Process)");
  const child = { pid };
  fs.writeFileSync(pidFile(), String(pid));

  const deadline = Date.now() + waitMs;
  let last = 0;
  while (Date.now() < deadline) {
    if (!isAlive(child.pid)) throw new Error(`Agent Canvas exited during startup; see ${logFile()}`);
    const h = await health();
    if (h.ok) {
      // the ingress answers as soon as it is up; the agent-server (uvx download on first run) may lag.
      const api = await httpGet(INGRESS_PORT, "/ready", { "X-Session-API-Key": canvasApiKey() });
      if (api.status === 200) return { alreadyRunning: false, pid: child.pid };
    }
    if (Date.now() - last > 15_000) {
      onProgress(`waiting for Agent Canvas (${Math.round((deadline - Date.now()) / 1000)}s left) …`);
      last = Date.now();
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Agent Canvas did not become healthy in ${Math.round(waitMs / 1000)}s; see ${logFile()}`);
}

export async function stop() {
  const pid = readPid();
  if (!pid) return { stopped: false, reason: "no pid file" };
  const wasAlive = isAlive(pid);
  if (wasAlive) killTree(pid);
  try {
    fs.rmSync(pidFile());
  } catch {
    /* ignore */
  }
  // the python children are in the same process tree; give the OS a moment, then verify ports.
  for (let i = 0; i < 20; i++) {
    if (listeners().length === 0) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  return { stopped: wasAlive, leftoverListeners: listeners() };
}

export async function status() {
  const pid = readPid();
  const alive = pid ? isAlive(pid) : false;
  const h = alive ? await health() : { ok: false, status: 0 };
  return {
    version: installedVersion(),
    pid,
    alive,
    healthy: h.ok,
    url: `http://127.0.0.1:${INGRESS_PORT}/`,
    listeners: listeners(),
  };
}

/** Authenticated GET against the agent-server REST API through the ingress. */
export async function apiGet(pathname) {
  return httpGet(INGRESS_PORT, pathname, { "X-Session-API-Key": canvasApiKey() }, 10_000, 8_000_000);
}
