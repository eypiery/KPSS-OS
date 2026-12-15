import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { REPO_ROOT, assertLoopbackUrl } from "../../../../scripts/final/stack-topology.mjs";
import { httpRequest, pollUntil, type StackTopology } from "./stack-client";

export const STACK_STATE_DIR = path.join(REPO_ROOT, ".final-stack");
export const STACK_STATE_FILE = path.join(STACK_STATE_DIR, "state.json");
export const STACK_LOG_DIR = path.join(STACK_STATE_DIR, "logs");

const COMPOSE_BASE_ARGS = [
  "compose",
  "-f",
  "docker-compose.services.yml",
  "-f",
  "docker-compose.final.yml",
  "--profile",
  "read-api-worker",
] as const;

export interface TrackedProcessRecord {
  name: string;
  pid: number;
  command: string[];
  logPath: string;
}

export interface FinalStackStateFile {
  startedAt: string;
  processes: TrackedProcessRecord[];
  urls: {
    core: string;
    stub: string;
    spring: string;
  };
}

export interface InjectionHandle {
  target: string;
  restore: () => Promise<void>;
}

export type FaultInjectionDisposition = "EXECUTABLE_LOCAL" | "DEFERRED_EXTERNAL";

export interface FaultScenarioDescriptor {
  readonly id: string;
  readonly m37Row: 8 | 10;
  readonly target: string;
  readonly disposition: FaultInjectionDisposition;
  readonly expectedInvariant: string;
  readonly reason?: string;
}

export const FAULT_INJECTION_SCENARIOS: readonly FaultScenarioDescriptor[] = Object.freeze([
  {
    id: "relay-stopped",
    m37Row: 8,
    target: "progress-relay",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "§O36 3-inv: learning mutation succeeds while relay is down; committed event reaches backbone after restart",
  },
  {
    id: "backbone-db-stopped",
    m37Row: 8,
    target: "event-backbone-db",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "Study flow on progress-api continues uninterrupted while backbone DB is unavailable",
  },
  {
    id: "read-api-stopped",
    m37Row: 8,
    target: "read-api-server",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "Dashboard read degrades via ReadApiServiceClient null fallback with zero 5xx pages on Core",
  },
  {
    id: "notifications-worker-stopped",
    m37Row: 8,
    target: "notifications-worker",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "Notification record persists while delivery worker is down and is delivered after worker restart",
  },
  {
    id: "spring-platform-stopped",
    m37Row: 8,
    target: "spring-platform-app",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "Core & Node learning flows continue under LEGACY_AUTHORITY while Account Lifecycle / Spring is down",
  },
  {
    id: "db-failover",
    m37Row: 8,
    target: "managed-postgres-failover",
    disposition: "DEFERRED_EXTERNAL",
    expectedInvariant: "Managed multi-AZ / PITR failover has no local failover topology",
    reason: "DEFERRED_EXTERNAL: single-node local Docker PG17 has no standby/failover topology (FP-EXT-PROVIDER-DR)",
  },
  {
    id: "poison-dlq-redrive",
    m37Row: 10,
    target: "notifications-dlq-and-read-api-quarantine",
    disposition: "EXECUTABLE_LOCAL",
    expectedInvariant: "Poison messages land in DLQ / quarantine without halting healthy streams, and redrive applies at most once",
  },
]);

export function readStackState(stateFile: string = STACK_STATE_FILE): FinalStackStateFile | null {
  if (!fs.existsSync(stateFile)) return null;
  try {
    return JSON.parse(fs.readFileSync(stateFile, "utf8")) as FinalStackStateFile;
  } catch {
    return null;
  }
}

export function writeStackState(state: FinalStackStateFile, stateFile: string = STACK_STATE_FILE): void {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function isPidAlive(pid: number): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function terminatePid(pid: number): Promise<void> {
  if (!isPidAlive(pid)) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && isPidAlive(pid)) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (isPidAlive(pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already exited
    }
  }
}

function findSpringBootJar(): string | null {
  const targetDir = path.join(REPO_ROOT, "services", "spring-platform", "platform-app", "target");
  if (!fs.existsSync(targetDir)) return null;
  const candidates = fs
    .readdirSync(targetDir)
    .filter((f) => f.endsWith(".jar") && !f.endsWith("-plain.jar") && !f.startsWith("original-"))
    .sort();
  return candidates.length > 0 ? path.join(targetDir, candidates[0]!) : null;
}

function resolveProcessLaunchSpec(
  processName: string,
  topology: StackTopology,
): { cmd: string; args: string[]; env: Record<string, string>; healthUrl?: string | null } {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";

  const relay = topology.relays.find((r) => r.name === processName);
  if (relay && relay.command && relay.env) {
    return { cmd: npmCmd, args: relay.command.slice(1), env: relay.env };
  }

  const worker = topology.workers.find((w) => w.name === processName);
  if (worker && worker.command && worker.env) {
    return { cmd: npmCmd, args: worker.command.slice(1), env: worker.env };
  }

  if (processName === topology.spring.name) {
    const jarPath = findSpringBootJar();
    if (!jarPath) {
      throw new Error("Spring platform-app fat jar not found; cannot restart spring-platform-app");
    }
    return {
      cmd: "java",
      args: ["-jar", jarPath],
      env: topology.spring.env,
      healthUrl: topology.spring.healthUrl,
    };
  }

  if (processName === topology.stub.name) {
    return {
      cmd: npxCmd,
      args: ["tsx", "scripts/final/identity-stub.ts"],
      env: topology.stub.env,
      healthUrl: topology.stub.jwksUrl,
    };
  }

  if (processName === topology.core.name) {
    return {
      cmd: npxCmd,
      args: topology.core.command?.slice(1) ?? ["next", "start", "-H", "127.0.0.1", "-p", String(topology.core.port)],
      env: topology.core.env,
      healthUrl: topology.core.healthUrl,
    };
  }

  throw new Error(`Unknown Final stack host process: ${processName}`);
}

/**
 * Stops a tracked host process (`progress-relay`, `notifications-worker`, `spring-platform-app`, etc.)
 * recorded in `.final-stack/state.json` and returns an idempotent `restore()` handle that respawns
 * the process with its exact topology environment and updates `.final-stack/state.json`.
 */
export async function stopHostProcess(
  processName: string,
  topology: StackTopology,
): Promise<InjectionHandle> {
  const state = readStackState();
  const entry = state?.processes.find((p) => p.name === processName);
  if (entry && isPidAlive(entry.pid)) {
    await terminatePid(entry.pid);
  }

  let restored = false;
  return {
    target: processName,
    async restore() {
      if (restored) return;
      restored = true;
      const spec = resolveProcessLaunchSpec(processName, topology);
      fs.mkdirSync(STACK_LOG_DIR, { recursive: true });
      const logPath = path.join(STACK_LOG_DIR, `${processName}.log`);
      const outFd = fs.openSync(logPath, "a");
      const child = spawn(spec.cmd, spec.args, {
        cwd: REPO_ROOT,
        env: { ...process.env, ...spec.env },
        stdio: ["ignore", outFd, outFd],
        detached: true,
        windowsHide: true,
        shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(spec.cmd),
      });
      child.unref();
      fs.closeSync(outFd);

      const currentState = readStackState();
      if (currentState && child.pid) {
        const nextProcesses = currentState.processes.map((p) =>
          p.name === processName ? { ...p, pid: child.pid! } : p,
        );
        writeStackState({ ...currentState, processes: nextProcesses });
      }

      if (spec.healthUrl) {
        await pollUntil(
          `${processName} health (${spec.healthUrl})`,
          async () => {
            const res = await httpRequest(spec.healthUrl!, { timeoutMs: 2_500 });
            return res.status === 200 ? true : null;
          },
          60_000,
          500,
        );
      } else {
        await new Promise((r) => setTimeout(r, 750));
      }
    },
  };
}

function runDockerCompose(args: string[]): void {
  const res = spawnSync("docker", [...COMPOSE_BASE_ARGS, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`docker ${args.join(" ")} failed (${res.status}): ${res.stderr || res.stdout}`);
  }
}

async function waitForPostgresReady(url: string, label: string, timeoutMs = 45_000): Promise<void> {
  assertLoopbackUrl(url, label);
  await pollUntil(
    `postgres(${label})`,
    async () => {
      const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 2, onnotice: () => {} });
      try {
        await sql`SELECT 1`;
        return true;
      } finally {
        await sql.end({ timeout: 1 }).catch(() => undefined);
      }
    },
    timeoutMs,
    400,
  );
}

/**
 * Stops a Docker Compose service from the Final stack (`event-backbone-db`, `read-api-server`, etc.)
 * and returns an idempotent `restore()` handle that restarts it and waits for readiness.
 */
export async function stopComposeService(
  serviceName: string,
  options: { waitHttpUrl?: string; waitPostgresUrl?: string } = {},
): Promise<InjectionHandle> {
  runDockerCompose(["stop", serviceName]);

  let restored = false;
  return {
    target: serviceName,
    async restore() {
      if (restored) return;
      restored = true;
      runDockerCompose(["start", serviceName]);
      if (options.waitPostgresUrl) {
        await waitForPostgresReady(options.waitPostgresUrl, serviceName);
      }
      if (options.waitHttpUrl) {
        await pollUntil(
          `${serviceName} readiness (${options.waitHttpUrl})`,
          async () => {
            const res = await httpRequest(options.waitHttpUrl!, { timeoutMs: 2_500 });
            return res.status === 200 ? true : null;
          },
          45_000,
          400,
        );
      }
    },
  };
}

/**
 * Acquires an ephemeral closed loopback TCP port (bind 0 -> read -> close) so unit/local
 * tests can verify deterministic connection-refused degradation without a running stack.
 */
export async function closedLoopbackUrl(pathSuffix = ""): Promise<string> {
  const port = await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const bound = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => (bound > 0 ? resolve(bound) : reject(new Error("failed to bind loopback port"))));
    });
  });
  return `http://127.0.0.1:${port}${pathSuffix}`;
}

export function buildPoisonNotificationBackboneRow(eventId: string) {
  return {
    eventId,
    eventType: "notification.created",
    canonicalEnvelope: "{\"malformed_poison\":true",
    envelope: { poison: true, missingRequiredFields: true },
  };
}

export function buildPoisonStudySessionMessage(eventId: string, userId: string, sequence = 1) {
  const envelope = {
    eventId,
    type: "study.session.changed",
    version: "2.0.0",
    occurredAt: new Date().toISOString(),
    traceId: `fp-x-poison-${eventId.slice(0, 8)}`,
    producer: "kpss-progress-api",
    aggregateType: "study-session",
    aggregateId: userId,
    sequence,
    payload: {
      // Deliberately missing required fields to trigger quarantine
      corruptPoisonMarker: "FP-X-POISON",
    },
  };
  const envelopeHash = createHash("sha256").update(JSON.stringify(envelope), "utf8").digest("hex");
  return {
    eventId,
    eventType: "study.session.changed",
    contractVersion: "2.0.0",
    producer: "kpss-progress-api",
    aggregateType: "study-session",
    aggregateId: userId,
    envelope,
    envelopeHash,
  };
}
