/**
 * @fileoverview Shared Go `realtime-game` process spawning & readiness helpers for W12-GC cross-language tests.
 */

import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export async function execCommandAsync(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    maxBufferBytes?: number;
  },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        cwd: options.cwd,
        env: options.env,
        encoding: "utf8",
        maxBuffer: options.maxBufferBytes ?? 10 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = [stdout?.trim(), stderr?.trim()].filter(Boolean).join("\n");
          reject(new Error(`${error.message}${detail ? `\n${detail}` : ""}`));
          return;
        }
        resolve({ stdout: stdout ?? "", stderr: stderr ?? "" });
      },
    );
  });
}

const FORBIDDEN_ENV_SUFFIX = "DATABASE_URL";
const MAX_CAPTURED_LOG_BYTES = 16_384;

/**
 * Mirrors `services/realtime-game/internal/config/forbidden_env.go`:
 * strips any variable whose trimmed uppercased name ends with `DATABASE_URL`
 * (for example `DATABASE_URL` injected from `.env.local` by Vitest).
 */
export function buildGoChildEnv(
  overrides: Record<string, string | undefined>,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const sanitized: NodeJS.ProcessEnv = { ...baseEnv };
  for (const key of Object.keys(sanitized)) {
    if (key.trim().toUpperCase().endsWith(FORBIDDEN_ENV_SUFFIX)) {
      delete sanitized[key];
    }
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete sanitized[key];
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export async function reserveEphemeralLoopbackPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("failed to allocate loopback port")));
        return;
      }
      const { port } = addr;
      srv.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(port);
      });
    });
  });
}

export function attachBoundedOutputCapture(child: ChildProcess): () => string {
  let buffer = "";
  const append = (label: string, chunk: Buffer | string): void => {
    const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
    buffer += `[${label}] ${text}`;
    if (buffer.length > MAX_CAPTURED_LOG_BYTES) {
      buffer = buffer.slice(buffer.length - MAX_CAPTURED_LOG_BYTES);
    }
  };
  child.stdout?.on("data", (chunk: Buffer | string) => append("stdout", chunk));
  child.stderr?.on("data", (chunk: Buffer | string) => append("stderr", chunk));
  return () => buffer.trim();
}

export async function waitForHttpReady(
  url: string,
  options: {
    timeoutMs?: number;
    child?: ChildProcess;
    getLogs?: () => string;
  } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const deadline = Date.now() + timeoutMs;
  let lastErr = "not started";

  while (Date.now() < deadline) {
    if (options.child && (options.child.exitCode !== null || options.child.signalCode !== null)) {
      const logs = options.getLogs?.() ?? "";
      const detail = logs ? `\nProcess output:\n${logs}` : "";
      throw new Error(
        `Go realtime-game exited before becoming ready at ${url} (code=${options.child.exitCode}, signal=${options.child.signalCode})${detail}`,
      );
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  const logs = options.getLogs?.() ?? "";
  const detail = logs ? `\nProcess output:\n${logs}` : "";
  throw new Error(`Timed out waiting for Go realtime-game readiness at ${url}: ${lastErr}${detail}`);
}

export async function stopChildProcess(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.killed || child.exitCode !== null) return;
  child.kill();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      resolve();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export interface SpawnRealtimeGameOptions {
  binaryPath: string;
  cwd: string;
  tmpRoot: string;
  label: string;
  gameApiUrl: string;
  serviceCaller: string;
  serviceAuthSecret: string;
  jwksPath: string;
  jwtIssuer: string;
  jwtAudience: string;
  perNodeCap: number;
  readyTimeoutMs?: number;
}

export interface SpawnedRealtimeGame {
  port: number;
  httpBaseUrl: string;
  wsUrl: string;
  proc: ChildProcess;
  getLogs: () => string;
}

export async function spawnRealtimeGame(options: SpawnRealtimeGameOptions): Promise<SpawnedRealtimeGame> {
  const port = await reserveEphemeralLoopbackPort();
  const baseDir = path.join(options.tmpRoot, options.label);
  const cpDir = path.join(baseDir, "checkpoints");
  const journalDir = path.join(baseDir, "journal");
  fs.mkdirSync(cpDir, { recursive: true });
  fs.mkdirSync(journalDir, { recursive: true });

  const proc = spawn(options.binaryPath, [], {
    cwd: options.cwd,
    stdio: "pipe",
    windowsHide: true,
    env: buildGoChildEnv({
      REALTIME_GAME_ADDR: `127.0.0.1:${port}`,
      REALTIME_GAME_GAME_API_URL: options.gameApiUrl,
      REALTIME_GAME_SERVICE_CALLER: options.serviceCaller,
      REALTIME_GAME_SERVICE_AUTH_SECRET: options.serviceAuthSecret,
      REALTIME_GAME_JWKS_PATH: options.jwksPath,
      REALTIME_GAME_JWT_ISSUER: options.jwtIssuer,
      REALTIME_GAME_JWT_AUDIENCE: options.jwtAudience,
      REALTIME_GAME_PER_NODE_CAP: String(options.perNodeCap),
      REALTIME_GAME_CHECKPOINT_DIR: cpDir,
      REALTIME_GAME_FINALIZE_JOURNAL_DIR: journalDir,
    }),
  });

  const getLogs = attachBoundedOutputCapture(proc);
  const httpBaseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForHttpReady(`${httpBaseUrl}/health/ready`, {
      timeoutMs: options.readyTimeoutMs,
      child: proc,
      getLogs,
    });
  } catch (err) {
    await stopChildProcess(proc);
    throw err;
  }

  return {
    port,
    httpBaseUrl,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    proc,
    getLogs,
  };
}
