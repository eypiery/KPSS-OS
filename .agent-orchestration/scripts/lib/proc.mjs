// Process helpers: run with timeout + full process-tree kill (Windows-safe), no shell string
// interpolation, output captured to a file as well as memory (bounded).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Remote execution (Docker sandbox). When a working directory lives under `prefix` (e.g. "/slots/"), the
 * command is NOT run on the host: it is run inside the sandbox container through `docker exec`. Callers keep
 * using run()/git() unchanged — the routing is decided purely by the path.
 */
let remote = null;
export function setRemote(r) {
  remote = r;
}
export const isRemotePath = (p) => !!remote && typeof p === "string" && p.startsWith(remote.prefix);
export const remoteInfo = () => remote;

function dockerExecArgs(cwd, argv, { env = {}, input = false, timeoutMs = 0 } = {}) {
  const args = ["exec"];
  if (input) args.push("-i");
  args.push("-w", cwd);
  for (const [k, v] of Object.entries(env)) if (v !== undefined && v !== null) args.push("-e", `${k}=${v}`);
  args.push(remote.container);
  // docker never kills an exec'd process when the client dies, so the time limit lives inside the container
  if (timeoutMs > 0) args.push("timeout", "-k", "20", String(Math.ceil(timeoutMs / 1000)));
  args.push(...argv);
  return args;
}

/** Synchronous exec inside the sandbox container (used for short git/file operations). */
export function remoteSync(cwd, argv, { input, env, timeoutMs = 120_000, binary = false } = {}) {
  const r = spawnSync("docker", dockerExecArgs(cwd, argv, { env, input: input !== undefined, timeoutMs }), {
    encoding: binary ? null : "utf8",
    input,
    windowsHide: true,
    maxBuffer: 256 * 1024 * 1024,
  });
  return r;
}

export function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    /* already gone */
  }
}

export function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/**
 * Run a command to completion.
 * @param {string} cmd   executable (no shell). For .cmd/.bat shims pass shell:true explicitly.
 * @param {string[]} args
 * @param {object} o     { cwd, env, input, timeoutMs, logFile, maxBuffer, shell }
 * @returns {Promise<{code:number|null, signal:string|null, timedOut:boolean, stdout:string, stderr:string, durationMs:number}>}
 */
export function run(cmd, args = [], o = {}) {
  let { cwd, env, input, timeoutMs = 0, logFile, maxBuffer = 4_000_000, shell = false } = o;
  if (isRemotePath(cwd)) {
    // execute inside the sandbox container; host env is deliberately NOT forwarded
    args = dockerExecArgs(cwd, [cmd, ...args], { env: o.remoteEnv ?? {}, input: input !== undefined, timeoutMs });
    cmd = "docker";
    cwd = undefined;
    env = process.env;
    shell = false;
  }
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let log;
    if (logFile) {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      log = fs.createWriteStream(logFile, { flags: "a" });
    }
    const child = spawn(cmd, args, {
      cwd,
      env,
      shell,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const append = (kind, chunk) => {
      const text = chunk.toString("utf8");
      log?.write(text);
      if (kind === "out") stdout = (stdout + text).slice(-maxBuffer);
      else stderr = (stderr + text).slice(-maxBuffer);
    };
    child.stdout.on("data", (c) => append("out", c));
    child.stderr.on("data", (c) => append("err", c));
    let timer;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        killTree(child.pid);
      }, timeoutMs);
    }
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      log?.end();
      resolve({ code: null, signal: null, timedOut, stdout, stderr: stderr + String(err.message), durationMs: Date.now() - started });
    });
    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      log?.end();
      resolve({ code, signal, timedOut, stdout, stderr, durationMs: Date.now() - started });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

/** Synchronous git helper (git is fast and we want strict ordering around worktree ops). */
export function git(cwd, args, { allowFail = false, input } = {}) {
  if (isRemotePath(cwd)) {
    // hooks and fsmonitor are neutralised for every orchestrator-run git command inside a slot
    const gargs = ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "-c", "protocol.ext.allow=never", ...args];
    const rr = remoteSync(cwd, gargs, { input });
    if (rr.status !== 0 && !allowFail) {
      throw new Error(`git ${args.join(" ")} failed (${rr.status}) in ${cwd}: ${(rr.stderr || rr.stdout || "").trim()}`);
    }
    return { code: rr.status, stdout: (rr.stdout || "").trimEnd(), stderr: (rr.stderr || "").trimEnd() };
  }
  const r = spawnSync("git", ["-c", "core.longpaths=true", "-c", "core.quotepath=false", ...args], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(" ")} failed (${r.status}) in ${cwd}: ${(r.stderr || r.stdout || "").trim()}`);
  }
  return { code: r.status, stdout: (r.stdout || "").trimEnd(), stderr: (r.stderr || "").trimEnd() };
}
