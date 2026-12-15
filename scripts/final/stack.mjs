#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import {
  REPO_ROOT,
  SPRING_CONTEXT_ROLES,
  assertLoopbackUrl,
  buildStackTopology,
} from "./stack-topology.mjs";

const STATE_DIR = path.join(REPO_ROOT, ".final-stack");
const STATE_FILE = path.join(STATE_DIR, "state.json");
const LOG_DIR = path.join(STATE_DIR, "logs");

const COMPOSE_ARGS = [
  "compose",
  "-f",
  "docker-compose.services.yml",
  "-f",
  "docker-compose.final.yml",
  "--profile",
  "read-api-worker",
];

const MIGRATED_NODE_SERVICES = [
  "planner",
  "progress",
  "analytics",
  "exams",
  "settings",
  "social",
  "ai",
  "game",
  "notifications",
];

function runSyncOrThrow(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: "inherit",
    shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(cmd) ? true : false,
    ...opts,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${cmd} ${args.join(" ")}`);
  }
}

function runNpmSync(args, extraEnv = {}) {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  runSyncOrThrow(npmCmd, args, {
    env: { ...process.env, ...extraEnv },
    shell: process.platform === "win32",
  });
}

function runNpxSync(args, extraEnv = {}) {
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  runSyncOrThrow(npxCmd, args, {
    env: { ...process.env, ...extraEnv },
    shell: process.platform === "win32",
  });
}

function spawnTrackedProcess(name, cmd, args, extraEnv = {}) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const logPath = path.join(LOG_DIR, `${name}.log`);
  const outFd = fs.openSync(logPath, "a");
  const child = spawn(cmd, args, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", outFd, outFd],
    detached: false,
    shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(cmd),
  });
  fs.closeSync(outFd);
  return {
    name,
    pid: child.pid,
    command: [cmd, ...args],
    logPath,
    child,
  };
}

async function waitForPostgres(url, label, timeoutMs = 60_000) {
  assertLoopbackUrl(url, label);
  const deadline = Date.now() + timeoutMs;
  let lastError = "not attempted";
  while (Date.now() < deadline) {
    const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 3, onnotice: () => {} });
    try {
      await sql`SELECT 1`;
      await sql.end({ timeout: 2 });
      return;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      await sql.end({ timeout: 1 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`Timed out waiting for Postgres (${label}): ${lastError}`);
}

async function waitForHttp(url, expectedStatuses, label, timeoutMs = 60_000) {
  assertLoopbackUrl(url, label);
  const allowed = new Set(Array.isArray(expectedStatuses) ? expectedStatuses : [expectedStatuses]);
  const deadline = Date.now() + timeoutMs;
  let lastStatus = "unreachable";
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (allowed.has(res.status)) return res.status;
      lastStatus = `HTTP ${res.status}`;
    } catch (err) {
      lastStatus = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for HTTP ${label} (${url}): last=${lastStatus}`);
}

async function ensurePlatformBackboneDatabase(eventBackboneUrl) {
  assertLoopbackUrl(eventBackboneUrl, "event-backbone-db");
  const sql = postgres(eventBackboneUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const existing = await sql`SELECT 1 FROM pg_database WHERE datname = 'kpss_platform_backbone'`;
    if (existing.length === 0) {
      await sql.unsafe("CREATE DATABASE kpss_platform_backbone");
    }
    await sql.unsafe("CREATE SCHEMA IF NOT EXISTS event_backbone");
  } finally {
    await sql.end({ timeout: 3 });
  }
}

async function provisionSpringRoles(springDbUrl) {
  assertLoopbackUrl(springDbUrl, "spring-db");
  const sql = postgres(springDbUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    for (const entry of SPRING_CONTEXT_ROLES) {
      const safeRole = entry.role.replace(/[^a-z0-9_]/g, "");
      const safePw = entry.password.replace(/'/g, "''");
      const existing = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${safeRole}`;
      if (existing.length === 0) {
        await sql.unsafe(`CREATE ROLE ${safeRole} LOGIN PASSWORD '${safePw}'`);
      } else {
        await sql.unsafe(`ALTER ROLE ${safeRole} WITH LOGIN PASSWORD '${safePw}'`);
      }
    }
  } finally {
    await sql.end({ timeout: 3 });
  }
}

function findSpringBootJar() {
  const targetDir = path.join(REPO_ROOT, "services", "spring-platform", "platform-app", "target");
  if (!fs.existsSync(targetDir)) return null;
  const candidates = fs
    .readdirSync(targetDir)
    .filter((f) => f.endsWith(".jar") && !f.endsWith("-plain.jar") && !f.startsWith("original-"))
    .sort();
  return candidates.length > 0 ? path.join(targetDir, candidates[0]) : null;
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function stopPid(pid) {
  if (!isPidAlive(pid)) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && isPidAlive(pid)) {
    // brief busy-wait up to 5s during teardown
  }
  if (isPidAlive(pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // already exited
    }
  }
}

function writeState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

function readState() {
  if (!fs.existsSync(STATE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Builds container-safe environment variables for `docker compose up -d`.
 * Strips host-side `127.0.0.1` URLs and exports `DOCKER_*` interpolation vars
 * targeting `host.docker.internal` and `event-backbone-db:5432`.
 *
 * @param {ReturnType<typeof buildStackTopology>} topology
 * @param {Record<string, string | undefined>} [baseEnv]
 * @returns {Record<string, string | undefined>}
 */
export function buildDockerComposeEnv(topology, baseEnv = process.env) {
  const env = { ...baseEnv };
  // Never leak host loopback URLs into docker compose container interpolation
  delete env.KPSS_FINAL_SUPABASE_URL;
  delete env.KPSS_PLATFORM_API_BASE_URL;
  delete env.EVENT_BACKBONE_DATABASE_URL;

  const stubPort = new URL(topology.stub.baseUrl).port || String(topology.stub.port);
  const springPort = new URL(topology.apiUrls.spring).port || String(topology.spring.port);

  env.KPSS_FINAL_STUB_PORT = stubPort;
  env.KPSS_FINAL_SPRING_PORT = springPort;
  env.DOCKER_KPSS_FINAL_SUPABASE_URL = `http://host.docker.internal:${stubPort}`;
  env.DOCKER_KPSS_PLATFORM_API_BASE_URL = `http://host.docker.internal:${springPort}`;
  env.DOCKER_EVENT_BACKBONE_DATABASE_URL =
    "postgresql://kpss_backbone_user:kpss_backbone_password@event-backbone-db:5432/kpss_event_backbone";
  return env;
}

export function buildEnvJsonPayload(envOverrides = process.env) {
  const topology = buildStackTopology(envOverrides);
  return {
    portBlock: topology.portBlock,
    declaredPorts: topology.declaredPorts,
    databases: topology.databases,
    composeServices: topology.composeServices,
    overrideServices: topology.overrideServices,
    relays: topology.relays,
    notificationsWorker: topology.notificationsWorker,
    workers: topology.workers,
    spring: topology.spring,
    stub: topology.stub,
    core: topology.core,
    processes: topology.processes,
  };
}

async function handleEnv(flags) {
  const payload = buildEnvJsonPayload(process.env);
  if (flags.has("--json")) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    `KPSS Final Stack Topology (${payload.processes.length} processes, ${payload.databases.length} DBs)\n`,
  );
  for (const proc of payload.processes) {
    process.stdout.write(`  - [${proc.kind}] ${proc.name}${proc.port ? ` :${proc.port}` : ""}\n`);
  }
}

async function handleUp(flags) {
  const dryRun = flags.has("--dry-run");
  const skipBuild = flags.has("--skip-build");
  const skipSpringBuild = flags.has("--skip-spring-build") || process.env.KPSS_FINAL_SKIP_SPRING_BUILD === "1";

  const topology = buildStackTopology(process.env);

  if (dryRun) {
    process.stdout.write(
      `${JSON.stringify({ dryRun: true, action: "up", processes: topology.processes.map((p) => p.name) }, null, 2)}\n`,
    );
    return;
  }

  const dbById = Object.fromEntries(topology.databases.map((d) => [d.id, d]));

  // 1. Start compose services + overrides
  runSyncOrThrow("docker", [...COMPOSE_ARGS, "up", "-d"], {
    env: buildDockerComposeEnv(topology, process.env),
  });

  // 2. Wait for all Postgres databases
  for (const db of topology.databases) {
    if (db.id === "platform-backbone-db") continue;
    await waitForPostgres(db.url, db.id);
  }

  // 3. Provision platform backbone DB + Spring per-context operator roles
  await ensurePlatformBackboneDatabase(dbById["event-backbone-db"].url);
  await provisionSpringRoles(dbById["spring-db"].url);

  // 4. Bootstrap Core DB (shim + 55 migrations)
  runSyncOrThrow("node", ["scripts/final/core-db-bootstrap.mjs", "--skip-seed"], {
    env: {
      ...process.env,
      KPSS_FINAL_LOCAL: "1",
      KPSS_FINAL_CORE_DB_URL: dbById["core-db"].url,
    },
  });

  // 5. Migrate Node service DBs + read-api
  for (const svc of MIGRATED_NODE_SERVICES) {
    const dbEntry = dbById[`${svc}-db`];
    runNpxSync(["tsx", "scripts/migrate-service-db.ts", svc], {
      [dbEntry.envVar]: dbEntry.url,
    });
  }
  runNpmSync(["run", "db:migrate", "-w", "@kpss/read-api"], {
    READ_API_DATABASE_URL: dbById["read-api-db"].url,
  });

  const tracked = [];
  try {
    // 6. Start identity stub
    const stubProc = spawnTrackedProcess(
      topology.stub.name,
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["tsx", "scripts/final/identity-stub.ts"],
      topology.stub.env,
    );
    tracked.push(stubProc);
    await waitForHttp(topology.stub.jwksUrl, [200], "identity-stub");

    // 7. Build & start Spring platform-app
    if (!skipSpringBuild || !findSpringBootJar()) {
      runSyncOrThrow("node", ["scripts/spring.mjs", "build"]);
    }
    const jarPath = findSpringBootJar();
    if (!jarPath) {
      throw new Error("Spring platform-app fat jar not found after build.");
    }
    const springProc = spawnTrackedProcess(
      topology.spring.name,
      "java",
      ["-jar", jarPath],
      topology.spring.env,
    );
    tracked.push(springProc);
    await waitForHttp(topology.spring.healthUrl, [200], "spring-platform-app", 90_000);

    // 8. Start the 6 relays + notifications consumer & worker
    const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
    for (const relay of topology.relays) {
      tracked.push(spawnTrackedProcess(relay.name, npmCmd, relay.command.slice(1), relay.env));
    }
    for (const worker of topology.workers) {
      tracked.push(spawnTrackedProcess(worker.name, npmCmd, worker.command.slice(1), worker.env));
    }

    // 9. Seed learners + dynamic route fixtures
    runSyncOrThrow("node", ["scripts/final/seed-final.mjs"], {
      env: {
        ...process.env,
        KPSS_FINAL_LOCAL: "1",
        KPSS_FINAL_CORE_DB_URL: dbById["core-db"].url,
        KPSS_FINAL_SPRING_DB_URL: dbById["spring-db"].url,
        KPSS_FINAL_SUPABASE_URL: topology.stub.baseUrl,
        KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN: topology.stub.env.KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN,
        SETTINGS_API_BASE_URL: topology.apiUrls.settings,
        PLANNER_API_BASE_URL: topology.apiUrls.planner,
        EXAMS_API_BASE_URL: topology.apiUrls.exams,
        SOCIAL_API_BASE_URL: topology.apiUrls.social,
        PROGRESS_API_BASE_URL: topology.apiUrls.progress,
      },
    });

    // 10. Build & start Core Next.js
    if (!skipBuild) {
      runNpxSync(["next", "build"], topology.core.env);
    }
    const coreProc = spawnTrackedProcess(
      topology.core.name,
      process.platform === "win32" ? "npx.cmd" : "npx",
      topology.core.command.slice(1),
      topology.core.env,
    );
    tracked.push(coreProc);
    await waitForHttp(topology.core.healthUrl, [200], "core-next", 90_000);

    // 11. Verify readiness of compose APIs
    for (const svc of topology.composeServices) {
      if (svc.healthUrl) {
        await waitForHttp(svc.healthUrl, [200], svc.name, 45_000);
      }
    }

    writeState({
      startedAt: new Date().toISOString(),
      processes: tracked.map(({ name, pid, command, logPath }) => ({ name, pid, command, logPath })),
      urls: {
        core: topology.core.baseUrl,
        stub: topology.stub.baseUrl,
        spring: `http://127.0.0.1:${topology.spring.port}`,
      },
    });
    process.stdout.write(`KPSS Final Stack UP (Core: ${topology.core.baseUrl})\n`);
  } catch (err) {
    for (const proc of tracked.reverse()) {
      stopPid(proc.pid);
    }
    throw err;
  }
}

async function handleStatus(flags) {
  const topology = buildStackTopology(process.env);
  const state = readState();
  const hostStatuses = (state?.processes ?? []).map((p) => ({
    name: p.name,
    pid: p.pid,
    alive: isPidAlive(p.pid),
  }));

  const endpointChecks = [
    { name: "identity-stub", url: topology.stub.jwksUrl },
    { name: "spring-platform-app", url: topology.spring.healthUrl },
    { name: "core-next", url: topology.core.healthUrl },
    ...topology.composeServices
      .filter((s) => Boolean(s.healthUrl))
      .map((s) => ({ name: s.name, url: s.healthUrl })),
  ];

  const httpStatuses = await Promise.all(
    endpointChecks.map(async (ep) => {
      try {
        const res = await fetch(ep.url, { signal: AbortSignal.timeout(2500) });
        return { name: ep.name, url: ep.url, status: res.status, ok: res.status === 200 };
      } catch (err) {
        return {
          name: ep.name,
          url: ep.url,
          status: null,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );

  const report = {
    startedAt: state?.startedAt ?? null,
    hostProcesses: hostStatuses,
    endpoints: httpStatuses,
  };

  if (flags.has("--json")) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  for (const h of hostStatuses) {
    process.stdout.write(`  [proc] ${h.name} (pid=${h.pid}): ${h.alive ? "RUNNING" : "STOPPED"}\n`);
  }
  for (const ep of httpStatuses) {
    process.stdout.write(`  [http] ${ep.name}: ${ep.ok ? `OK (${ep.status})` : `DOWN (${ep.status ?? ep.error})`}\n`);
  }
}

async function handleDown() {
  const state = readState();
  if (state?.processes) {
    for (const proc of [...state.processes].reverse()) {
      stopPid(proc.pid);
    }
  }
  if (fs.existsSync(STATE_FILE)) {
    fs.unlinkSync(STATE_FILE);
  }
  runSyncOrThrow("docker", [...COMPOSE_ARGS, "down"]);
  process.stdout.write("KPSS Final Stack DOWN.\n");
}

async function main() {
  const [, , subcommand, ...rest] = process.argv;
  const flags = new Set(rest);

  switch (subcommand) {
    case "env":
      await handleEnv(flags);
      break;
    case "up":
      await handleUp(flags);
      break;
    case "status":
      await handleStatus(flags);
      break;
    case "down":
      await handleDown();
      break;
    default:
      process.stderr.write("Usage: node scripts/final/stack.mjs <up|down|status|env> [--json] [--dry-run]\n");
      process.exit(2);
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[final:stack] ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
