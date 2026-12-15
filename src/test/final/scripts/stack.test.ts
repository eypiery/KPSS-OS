import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  COMPOSE_YAML_SCHEMA,
  FINAL_DECLARED_PORTS,
  LOCAL_SECRETS,
  REPO_ROOT,
  assertLoopbackUrl,
  buildStackTopology,
  extractHostPort,
  parseComposeFile,
} from "../../../../scripts/final/stack-topology.mjs";
import { buildDockerComposeEnv } from "../../../../scripts/final/stack.mjs";
import { FINAL_FLAG_MATRIX } from "../../../../scripts/final/flags";
import { CURRENT_LOGICAL_DATABASES } from "../../migration/restore/database-inventory";

function collectAllUrls(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    if (/^(https?|postgresql?|jdbc:postgresql):\/\//i.test(value)) {
      out.push(value);
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllUrls(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    for (const val of Object.values(value)) collectAllUrls(val, out);
  }
  return out;
}

interface ComposeServiceDef {
  ports?: Array<string | number | { published?: number }>;
  environment?: string[] | Record<string, string | number | boolean | null>;
}

interface ComposeFileDoc {
  services: Record<string, ComposeServiceDef>;
}

function parseComposeEnvMap(envDef: ComposeServiceDef["environment"]): Record<string, string> {
  if (!envDef) return {};
  if (!Array.isArray(envDef)) {
    return Object.fromEntries(Object.entries(envDef).map(([k, v]) => [k, String(v ?? "")]));
  }
  const out: Record<string, string> = {};
  for (const item of envDef) {
    const idx = item.indexOf("=");
    if (idx === -1) continue;
    out[item.slice(0, idx)] = item.slice(idx + 1);
  }
  return out;
}

describe("FP-A1: Final Phase stack topology and CLI", () => {
  it("env --dry-run --json lists compose services, override services, relays, notifications worker, Spring, stub, and Core", () => {
    const res = spawnSync(
      process.execPath,
      ["scripts/final/stack.mjs", "env", "--dry-run", "--json"],
      { cwd: REPO_ROOT, encoding: "utf8" },
    );

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      composeServices: Array<{ name: string }>;
      overrideServices: Array<{ name: string }>;
      relays: Array<{ name: string }>;
      notificationsWorker: { name: string };
      workers: Array<{ name: string }>;
      spring: { name: string };
      stub: { name: string };
      core: { name: string };
      processes: Array<{ name: string }>;
    };

    const baseCompose = parseComposeFile("docker-compose.services.yml") as ComposeFileDoc;
    const finalCompose = parseComposeFile("docker-compose.final.yml") as ComposeFileDoc;
    const expectedCompose = Object.keys(baseCompose.services).sort();
    const expectedOverride = Object.keys(finalCompose.services)
      .filter((name) => !expectedCompose.includes(name))
      .sort();

    expect(parsed.composeServices.map((s) => s.name).sort()).toEqual(expectedCompose);
    expect(parsed.overrideServices.map((s) => s.name).sort()).toEqual(expectedOverride);
    expect(parsed.overrideServices.map((s) => s.name).sort()).toEqual([
      "core-db",
      "event-backbone-db",
      "spring-db",
    ]);

    expect(parsed.relays.map((r) => r.name).sort()).toEqual([
      "analytics-relay",
      "exams-relay",
      "game-relay",
      "planner-relay",
      "progress-relay",
      "social-relay",
    ]);
    expect(parsed.notificationsWorker.name).toBe("notifications-worker");
    expect(parsed.workers.map((w) => w.name)).toContain("notifications-worker");
    expect(parsed.spring.name).toBe("spring-platform-app");
    expect(parsed.stub.name).toBe("identity-stub");
    expect(parsed.core.name).toBe("core-next");

    // `processes` includes the exact union of all components
    const processNames = new Set(parsed.processes.map((p) => p.name));
    for (const name of [...expectedCompose, ...expectedOverride]) {
      expect(processNames.has(name)).toBe(true);
    }
    for (const relay of parsed.relays) expect(processNames.has(relay.name)).toBe(true);
    for (const worker of parsed.workers) expect(processNames.has(worker.name)).toBe(true);
    expect(processNames.has("spring-platform-app")).toBe(true);
    expect(processNames.has("identity-stub")).toBe(true);
    expect(processNames.has("core-next")).toBe(true);
  });

  it("ensures every URL in topology is loopback and refuses non-loopback overrides", () => {
    const topology = buildStackTopology({});
    const urls = collectAllUrls(topology);
    expect(urls.length).toBeGreaterThan(20);
    for (const u of urls) {
      expect(() => assertLoopbackUrl(u)).not.toThrow();
    }

    expect(() =>
      buildStackTopology({ KPSS_FINAL_SUPABASE_URL: "https://kqovzwfxnwrjhzqddpoc.supabase.co" }),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);

    expect(() =>
      buildStackTopology({ KPSS_FINAL_CORE_DB_URL: "postgresql://postgres:pw@db.example.com:5432/postgres" }),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);

    const cliFail = spawnSync(
      process.execPath,
      ["scripts/final/stack.mjs", "env", "--dry-run", "--json"],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
        env: {
          ...process.env,
          KPSS_FINAL_SUPABASE_URL: "https://remote.supabase.co",
        },
      },
    );
    expect(cliFail.status).not.toBe(0);
    expect(cliFail.stderr).toContain("FINAL_STACK_NON_LOOPBACK");
  });

  it("declares no Final Phase port equal to 54371, 3000, or any port in docker-compose.services.yml", () => {
    const baseCompose = parseComposeFile("docker-compose.services.yml") as ComposeFileDoc;
    const finalCompose = parseComposeFile("docker-compose.final.yml") as ComposeFileDoc;

    const basePorts = new Set<number>();
    for (const svc of Object.values(baseCompose.services ?? {})) {
      for (const p of svc.ports ?? []) {
        const hostPort = extractHostPort(p);
        if (hostPort !== null) basePorts.add(hostPort);
      }
    }

    const finalComposePorts: number[] = [];
    for (const svc of Object.values(finalCompose.services ?? {})) {
      for (const p of svc.ports ?? []) {
        const hostPort = extractHostPort(p);
        if (hostPort !== null) finalComposePorts.push(hostPort);
      }
    }

    const allDeclaredFinalPorts = [...new Set([...FINAL_DECLARED_PORTS, ...finalComposePorts])];
    expect(allDeclaredFinalPorts.length).toBeGreaterThan(0);

    for (const port of allDeclaredFinalPorts) {
      expect(port).not.toBe(54371);
      expect(port).not.toBe(3000);
      expect(basePorts.has(port)).toBe(false);
    }
    expect(COMPOSE_YAML_SCHEMA).toBeDefined();
  });

  it("verifies every relay and worker command names an existing workspace script", () => {
    const topology = buildStackTopology({});
    const relayAndWorkers = [...topology.relays, ...topology.workers];
    expect(relayAndWorkers.length).toBeGreaterThanOrEqual(7);

    for (const item of relayAndWorkers) {
      const dirName = item.workspace.replace(/^@kpss\//, "");
      const pkgPath = path.join(REPO_ROOT, "services", dirName, "package.json");
      expect(fs.existsSync(pkgPath)).toBe(true);
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      expect(pkg.name).toBe(item.workspace);
      expect(typeof pkg.scripts?.[item.script]).toBe("string");
      expect(item.command).toEqual(["npm", "run", item.script, "-w", item.workspace]);
    }
  });

  it("covers every DB in database-inventory.ts union compose *-db union override DBs", () => {
    const topology = buildStackTopology({});
    const topologyDbIds = new Set(topology.databases.map((d) => d.id));

    const baseCompose = parseComposeFile("docker-compose.services.yml");
    const finalCompose = parseComposeFile("docker-compose.final.yml");

    const expectedIds = new Set([
      ...CURRENT_LOGICAL_DATABASES.map((d) => d.id),
      ...Object.keys(baseCompose.services).filter((name) => name.endsWith("-db")),
      ...Object.keys(finalCompose.services).filter((name) => name.endsWith("-db")),
    ]);

    for (const id of expectedIds) {
      expect(topologyDbIds.has(id)).toBe(true);
    }
  });

  it("wires planner-relay W8-T platform relay env (PLANNER_PLATFORM_RELAY_ENABLED + PLATFORM_EVENT_BACKBONE_DATABASE_URL)", () => {
    const topology = buildStackTopology({});
    const plannerRelay = topology.relays.find((r) => r.name === "planner-relay");
    expect(plannerRelay).toBeDefined();
    expect(plannerRelay?.env.PLANNER_PLATFORM_RELAY_ENABLED).toBe("true");
    expect(plannerRelay?.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL).toContain(
      "@127.0.0.1:43111/kpss_platform_backbone",
    );
    expect(plannerRelay?.env.EVENT_BACKBONE_DATABASE_URL).toContain(
      "@127.0.0.1:43111/kpss_event_backbone",
    );
    expect(plannerRelay?.env.PLANNER_DATABASE_URL).toContain("@127.0.0.1:5437/kpss_planner_db");
  });

  it("wires core.env Spring Selected-Preparation adapter and Core AI forwarding flags accurately", () => {
    const topology = buildStackTopology({});
    expect(topology.core.env.SELECTED_PREPARATION_ADAPTER).toBe("on");
    expect(topology.core.env.SPRING_PLATFORM_BASE_URL).toBe(topology.apiUrls.spring);
    expect(topology.core.env.SPRING_PLATFORM_CORE_SERVICE_SECRET).toBe(LOCAL_SECRETS.coreToPlatform);
    expect(topology.core.env.KPSS_PLATFORM_API_BASE_URL).toBe(topology.apiUrls.spring);
    expect(topology.core.env.KPSS_PLATFORM_SERVICE_SECRET).toBe(LOCAL_SECRETS.coreToPlatform);
    expect(topology.core.env.AI_COACH_ORCHESTRATION_IN_AI_API).toBe("1");
  });

  it("isolates docker compose env from host 127.0.0.1 URLs and uses container DNS / host.docker.internal", () => {
    const topology = buildStackTopology({});
    const composeEnv = buildDockerComposeEnv(topology, {
      KPSS_FINAL_SUPABASE_URL: "http://127.0.0.1:43101",
      KPSS_PLATFORM_API_BASE_URL: "http://127.0.0.1:43102",
      EVENT_BACKBONE_DATABASE_URL:
        "postgresql://kpss_backbone_user:kpss_backbone_password@127.0.0.1:43111/kpss_event_backbone",
    });

    expect(composeEnv.KPSS_FINAL_SUPABASE_URL).toBeUndefined();
    expect(composeEnv.KPSS_PLATFORM_API_BASE_URL).toBeUndefined();
    expect(composeEnv.EVENT_BACKBONE_DATABASE_URL).toBeUndefined();
    expect(composeEnv.DOCKER_KPSS_FINAL_SUPABASE_URL).toBe("http://host.docker.internal:43101");
    expect(composeEnv.DOCKER_KPSS_PLATFORM_API_BASE_URL).toBe("http://host.docker.internal:43102");
    expect(composeEnv.DOCKER_EVENT_BACKBONE_DATABASE_URL).toBe(
      "postgresql://kpss_backbone_user:kpss_backbone_password@event-backbone-db:5432/kpss_event_backbone",
    );

    const baseCompose = parseComposeFile("docker-compose.services.yml") as ComposeFileDoc;
    const finalCompose = parseComposeFile("docker-compose.final.yml") as ComposeFileDoc;

    const apiAndWorkerServices = [
      "game-api",
      "ai-api",
      "social-api",
      "content-api",
      "progress-api",
      "analytics-api",
      "exams-api",
      "settings-api",
      "planner-api",
      "read-api-server",
      "read-api-worker",
      "notifications-api",
    ];

    for (const svcName of apiAndWorkerServices) {
      const mergedEnv = {
        ...parseComposeEnvMap(baseCompose.services[svcName]?.environment),
        ...parseComposeEnvMap(finalCompose.services[svcName]?.environment),
      };
      for (const [key, val] of Object.entries(mergedEnv)) {
        if (key.endsWith("DATABASE_URL") || key.endsWith("_URL") || key.endsWith("BASE_URL")) {
          expect(val, `${svcName}.${key} must not contain 127.0.0.1 or localhost`).not.toMatch(
            /127\.0\.0\.1|localhost/,
          );
        }
      }
    }

    const aiEnv = parseComposeEnvMap(finalCompose.services["ai-api"]?.environment);
    expect(aiEnv.AI_COACH_ORCHESTRATION_IN_AI_API).toBeUndefined();
    for (const entry of FINAL_FLAG_MATRIX.filter((f) => f.consumer === "ai-api")) {
      expect(aiEnv[entry.flag]).toBe(entry.finalStackValue);
    }
    expect(aiEnv.AI_API_READ_API_BASE_URL).toBe("http://read-api-server:3010");
    expect(aiEnv.AI_API_PROGRESS_BASE_URL).toBe("http://progress-api:3005");
    expect(aiEnv.AI_API_SETTINGS_BASE_URL).toBe("http://settings-api:3008");
    expect(aiEnv.AI_API_CONTENT_BASE_URL).toBe("http://content-api:3004");

    const readServerEnv = parseComposeEnvMap(finalCompose.services["read-api-server"]?.environment);
    expect(readServerEnv.READ_API_AI_LEARNER_CONTEXT_ENABLED).toBe("1");
    expect(readServerEnv.READ_API_SERVICE_AUTH_CALLERS_JSON).toContain('"core"');
    expect(readServerEnv.READ_API_SERVICE_AUTH_CALLERS_JSON).toContain('"ai-api"');

    const gameEnv = parseComposeEnvMap(finalCompose.services["game-api"]?.environment);
    expect(gameEnv.GAME_FINALIZE_COMMAND_ENABLED).toBe("1");

    const workerEnv = parseComposeEnvMap(finalCompose.services["read-api-worker"]?.environment);
    expect(workerEnv.EVENT_BACKBONE_DATABASE_URL).toContain("DOCKER_EVENT_BACKBONE_DATABASE_URL");
    expect(workerEnv.EVENT_BACKBONE_DATABASE_URL).toContain("@event-backbone-db:5432/kpss_event_backbone");
    expect(workerEnv.KPSS_PLATFORM_API_BASE_URL).toContain("DOCKER_KPSS_PLATFORM_API_BASE_URL");
    expect(workerEnv.KPSS_PLATFORM_API_BASE_URL).toContain("http://host.docker.internal:");
  });

  it("defines SUPABASE_EXPECTED_ISSUER for all 8 Dockerized Node APIs in docker-compose.final.yml", () => {
    const finalCompose = parseComposeFile("docker-compose.final.yml") as ComposeFileDoc;
    const nodeApiServices = [
      "game-api",
      "ai-api",
      "social-api",
      "progress-api",
      "analytics-api",
      "exams-api",
      "settings-api",
      "planner-api",
    ];

    for (const svcName of nodeApiServices) {
      const svcEnv = parseComposeEnvMap(finalCompose.services[svcName]?.environment);
      expect(
        svcEnv.SUPABASE_EXPECTED_ISSUER,
        `${svcName} must define SUPABASE_EXPECTED_ISSUER`,
      ).toBe("http://127.0.0.1:${KPSS_FINAL_STUB_PORT:-43101}/auth/v1");
    }
  });
});
