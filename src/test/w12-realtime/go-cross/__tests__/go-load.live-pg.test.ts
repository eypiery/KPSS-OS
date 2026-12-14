/**
 * @fileoverview W12-GC — Go cross-language load/soak test over Node 24 WebSocket adapter against real `game-api` + PG17
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-11/13/20, §4 "W12-GC"; REALTIME_GAME_LOAD_PLAN.md).
 *
 * Builds `services/realtime-game/cmd/realtime-game` to a temp directory, spawns the Go binary, drives
 * `connection-storm`, `steady-soak`, `cap-saturation`, and `drain-under-load` via `scripts/w12/load/`,
 * records measured latency/memory numbers into `$W12_L_EVIDENCE_DIR/w12-load-report.json` when set,
 * and evaluates only §O36 row 11 finalize p95 <= 5000 ms (all other thresholds remain measured, not judged).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w12-realtime/go-cross/__tests__/go-load.live-pg.test.ts
 */

import { execFileSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  W12_LIVE_PG_REQUIRED,
  W12_LIVE_PG_URL,
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "../../../../../services/game-api/src/__tests__/support/w12-live-pg.js";
import { runLoadScenario } from "../../../../../scripts/w12/load/driver.js";
import { O36_ROW_11_FINALIZE_P95_MAX_MS, type RealtimeLoadReport } from "../../../../../scripts/w12/load/report.js";
import {
  DEFAULT_LOCAL_SCENARIOS,
  type LoadScenarioConfig,
  type LoadScenarioName,
} from "../../../../../scripts/w12/load/scenarios.js";
import { createWebSocketTransport } from "../../../../../scripts/w12/load/transport.js";
import { launchStack, type LaunchedStack } from "../../harness/launch-stack.js";
import { spawnRealtimeGame, stopChildProcess } from "../go-process.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const GO_SERVICE_DIR = path.join(REPO_ROOT, "services", "realtime-game");
const SHOULD_RUN = Boolean(W12_LIVE_PG_URL) || W12_LIVE_PG_REQUIRED;

const L_EVIDENCE_DIR_ENV = "W12_L_EVIDENCE_DIR";
const W12L_REPORT_SCHEMA = "kpss.w12l-load-suite.v1";
const W12L_REPORT_FILE = "w12-load-report.json";

function assertScenario<K extends LoadScenarioName>(
  cfg: LoadScenarioConfig,
  expected: K,
): asserts cfg is Extract<LoadScenarioConfig, { scenario: K }> {
  if (cfg.scenario !== expected) {
    throw new Error(`Expected scenario "${expected}", got "${cfg.scenario}"`);
  }
}

async function spawnGoServer(params: {
  binaryPath: string;
  tmpRoot: string;
  label: string;
  stack: LaunchedStack;
  perNodeCap: number;
}): Promise<{ port: number; wsUrl: string; httpBaseUrl: string; proc: ChildProcess }> {
  const spawned = await spawnRealtimeGame({
    binaryPath: params.binaryPath,
    cwd: GO_SERVICE_DIR,
    tmpRoot: params.tmpRoot,
    label: params.label,
    gameApiUrl: params.stack.gameApiUrl,
    serviceCaller: params.stack.serviceAuth.callerId,
    serviceAuthSecret: params.stack.serviceAuth.credential,
    jwksPath: params.stack.jwksPath,
    jwtIssuer: params.stack.issuer,
    jwtAudience: params.stack.audience,
    perNodeCap: params.perNodeCap,
  });
  return {
    port: spawned.port,
    wsUrl: spawned.wsUrl,
    httpBaseUrl: spawned.httpBaseUrl,
    proc: spawned.proc,
  };
}

function writeLoadEvidenceReport(scenarios: Partial<Record<LoadScenarioName, RealtimeLoadReport>>): void {
  const dir = process.env[L_EVIDENCE_DIR_ENV];
  if (!dir || dir.trim().length === 0) return;
  fs.mkdirSync(dir, { recursive: true });
  const report = {
    schema: W12L_REPORT_SCHEMA,
    generatedAt: new Date().toISOString(),
    transportKind: "websocket",
    scenarios,
  };
  fs.writeFileSync(path.join(dir, W12L_REPORT_FILE), `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

describe.skipIf(!SHOULD_RUN)("W12-GC Go cross-language load/soak — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let stack: LaunchedStack;
  let tmpDir: string;
  let goBinaryPath: string;
  const activeChildren: ChildProcess[] = [];

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12gc_load");
    stack = await launchStack({ db, dbPrefix: "w12gcl" });

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "w12-gc-load-"));
    const binName = process.platform === "win32" ? "realtime-game.exe" : "realtime-game";
    goBinaryPath = path.join(tmpDir, binName);

    execFileSync("go", ["build", "-o", goBinaryPath, "./cmd/realtime-game"], {
      cwd: GO_SERVICE_DIR,
      stdio: "pipe",
    });
  }, 90_000);

  afterAll(async () => {
    await Promise.all(activeChildren.map((c) => stopChildProcess(c)));
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    await stack?.stop();
    if (db) await db.drop();
  });

  it("executes connection-storm, steady-soak, cap-saturation, and drain-under-load over WebSocket and records measured metrics", async () => {
    const token = await stack.mint(randomUUID());
    const scenarios: Partial<Record<LoadScenarioName, RealtimeLoadReport>> = {};

    // 1. connection-storm + steady-soak on a high-cap Go instance.
    const mainNode = await spawnGoServer({
      binaryPath: goBinaryPath,
      tmpRoot: tmpDir,
      label: "main-node",
      stack,
      perNodeCap: 100,
    });
    activeChildren.push(mainNode.proc);

    try {
      const wsTransport = createWebSocketTransport({ connectTimeoutMs: 5000 });

      const stormBase = DEFAULT_LOCAL_SCENARIOS["connection-storm"];
      assertScenario(stormBase, "connection-storm");
      const stormCfg = {
        ...stormBase,
        itemsPerSession: 10,
      };
      const stormReport = await runLoadScenario({
        url: mainNode.wsUrl,
        token,
        transport: wsTransport,
        config: stormCfg,
        messageTimeoutMs: 10_000,
      });
      scenarios["connection-storm"] = stormReport;
      expect(stormReport.counts.errors).toBe(0);
      expect(stormReport.counts.inFlightLost).toBe(0);
      expect(stormReport.counts.completed).toBe(stormCfg.concurrency);
      expect(stormReport.latenciesMs.finalize.p95).toBeLessThanOrEqual(O36_ROW_11_FINALIZE_P95_MAX_MS);

      const soakBase = DEFAULT_LOCAL_SCENARIOS["steady-soak"];
      assertScenario(soakBase, "steady-soak");
      const soakCfg = {
        ...soakBase,
        itemsPerSession: 10,
      };
      const soakReport = await runLoadScenario({
        url: mainNode.wsUrl,
        token,
        transport: wsTransport,
        config: soakCfg,
        messageTimeoutMs: 10_000,
      });
      scenarios["steady-soak"] = soakReport;
      expect(soakReport.counts.errors).toBe(0);
      expect(soakReport.counts.inFlightLost).toBe(0);
      expect(soakReport.counts.completed).toBe(soakCfg.concurrency * soakCfg.roundsPerWorker);
      expect(soakReport.memory.samples.length).toBeGreaterThanOrEqual(2);
      expect(soakReport.latenciesMs.finalize.p95).toBeLessThanOrEqual(O36_ROW_11_FINALIZE_P95_MAX_MS);
    } finally {
      await stopChildProcess(mainNode.proc);
    }

    // 2. cap-saturation on a Go node configured with perNodeCap = 5.
    const capBase = DEFAULT_LOCAL_SCENARIOS["cap-saturation"];
    assertScenario(capBase, "cap-saturation");
    const capCfg = {
      ...capBase,
      itemsPerSession: 10,
    };
    const capNode = await spawnGoServer({
      binaryPath: goBinaryPath,
      tmpRoot: tmpDir,
      label: "cap-node",
      stack,
      perNodeCap: capCfg.perNodeCap,
    });
    activeChildren.push(capNode.proc);

    try {
      const wsTransport = createWebSocketTransport({ connectTimeoutMs: 5000 });
      const capReport = await runLoadScenario({
        url: capNode.wsUrl,
        token,
        transport: wsTransport,
        config: capCfg,
        messageTimeoutMs: 10_000,
      });
      scenarios["cap-saturation"] = capReport;
      expect(capReport.counts.errors).toBe(0);
      expect(capReport.counts.admitted).toBe(capCfg.perNodeCap);
      expect(capReport.counts.completed).toBe(capCfg.perNodeCap);
      expect(capReport.counts.rejectedOverloaded).toBe(capCfg.totalConnections - capCfg.perNodeCap);
      expect(capReport.latenciesMs.finalize.p95).toBeLessThanOrEqual(O36_ROW_11_FINALIZE_P95_MAX_MS);
    } finally {
      await stopChildProcess(capNode.proc);
    }

    // 3. drain-under-load triggering drain via HTTP control hook on the spawned Go node.
    const drainBase = DEFAULT_LOCAL_SCENARIOS["drain-under-load"];
    assertScenario(drainBase, "drain-under-load");
    const drainCfg = {
      ...drainBase,
      itemsPerSession: 10,
    };
    const drainNode = await spawnGoServer({
      binaryPath: goBinaryPath,
      tmpRoot: tmpDir,
      label: "drain-node",
      stack,
      perNodeCap: 50,
    });
    activeChildren.push(drainNode.proc);

    try {
      const baseWs = createWebSocketTransport({ connectTimeoutMs: 5000 });
      const drainTransport = {
        ...baseWs,
        beginDrain() {
          void fetch(`${drainNode.httpBaseUrl}/internal/drain`, { method: "POST" }).catch(() => undefined);
        },
      };
      const drainReport = await runLoadScenario({
        url: drainNode.wsUrl,
        token,
        transport: drainTransport,
        config: drainCfg,
        messageTimeoutMs: 10_000,
      });
      scenarios["drain-under-load"] = drainReport;
      expect(drainReport.counts.errors).toBe(0);
      expect(drainReport.counts.inFlightLost).toBe(0);
      expect(drainReport.counts.completed).toBe(drainCfg.inFlightSessions);
      expect(drainReport.counts.rejectedDraining).toBe(drainCfg.postDrainAttempts);
      expect(drainReport.latenciesMs.finalize.p95).toBeLessThanOrEqual(O36_ROW_11_FINALIZE_P95_MAX_MS);
    } finally {
      await stopChildProcess(drainNode.proc);
    }

    writeLoadEvidenceReport(scenarios);
  }, 120_000);
});
