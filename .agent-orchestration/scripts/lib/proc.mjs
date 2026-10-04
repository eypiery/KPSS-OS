// Process helpers: run with timeout + full process-tree kill (Windows-safe), no shell string
// interpolation, output captured to a file as well as memory (bounded).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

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
  const { cwd, env, input, timeoutMs = 0, logFile, maxBuffer = 4_000_000, shell = false } = o;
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
