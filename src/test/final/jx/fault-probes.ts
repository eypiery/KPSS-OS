import fs from "node:fs";
import path from "node:path";
import {
  FAULT_INJECTION_SCENARIOS,
  type FaultScenarioDescriptor,
} from "../support/inject";
import {
  PER_WAVE_E2E_SUITES,
  REPO_ROOT,
  type PerWaveE2ESuiteSpec,
} from "../support/stack-client";

export type FaultProbeOutcome = "PASS_LOCAL" | "DEFERRED_EXTERNAL" | "FAIL";

export interface FaultScenarioResult {
  readonly id: string;
  readonly m37Row: 8 | 10;
  readonly target: string;
  readonly outcome: FaultProbeOutcome;
  readonly expectedInvariant: string;
  readonly detail: string;
  readonly durationMs: number;
}

export interface FailureInjectionReport {
  readonly schemaVersion: "kpss.final.fp-x.failure-injection.v1";
  readonly ok: boolean;
  readonly recordedAt: string;
  readonly scenarios: readonly FaultScenarioResult[];
  readonly lagSamplesMs: {
    readonly freshnessMs: readonly number[];
    readonly projectionLagMs: readonly number[];
  };
}

export interface PerWaveSuiteInventoryEntry {
  readonly id: string;
  readonly wave: string;
  readonly file: string;
  readonly fileExists: boolean;
  readonly javaDrivers: readonly { readonly path: string; readonly exists: boolean }[];
  readonly javaMavenCommand: string | null;
}

export const REQUIRED_FAULT_SCENARIO_IDS = [
  "relay-stopped",
  "backbone-db-stopped",
  "read-api-stopped",
  "notifications-worker-stopped",
  "spring-platform-stopped",
  "db-failover",
  "poison-dlq-redrive",
] as const;

export function inspectFaultScenarioCatalog(
  catalog: readonly FaultScenarioDescriptor[] = FAULT_INJECTION_SCENARIOS,
): {
  readonly complete: boolean;
  readonly missingIds: readonly string[];
  readonly deferredIds: readonly string[];
  readonly executableIds: readonly string[];
} {
  const byId = new Map(catalog.map((s) => [s.id, s]));
  const missingIds = REQUIRED_FAULT_SCENARIO_IDS.filter((id) => !byId.has(id));
  const deferredIds = catalog
    .filter((s) => s.disposition === "DEFERRED_EXTERNAL")
    .map((s) => s.id);
  const executableIds = catalog
    .filter((s) => s.disposition === "EXECUTABLE_LOCAL")
    .map((s) => s.id);

  return {
    complete: missingIds.length === 0,
    missingIds,
    deferredIds,
    executableIds,
  };
}

export function inspectPerWaveE2ESuites(
  repoRoot: string = REPO_ROOT,
  suites: readonly PerWaveE2ESuiteSpec[] = PER_WAVE_E2E_SUITES,
): readonly PerWaveSuiteInventoryEntry[] {
  return suites.map((suite) => {
    const absFile = path.join(repoRoot, suite.file);
    const javaDrivers = (suite.javaDrivers ?? []).map((driverPath) => ({
      path: driverPath,
      exists: fs.existsSync(path.join(repoRoot, driverPath)),
    }));
    const simpleClassNames = javaDrivers.map((d) => path.basename(d.path, ".java"));
    const javaMavenCommand =
      simpleClassNames.length > 0
        ? `node C:/Projects/_tools/kpss/mvn-locked.mjs -f services/spring-platform/pom.xml -pl platform-app -Dit.test=${simpleClassNames.join(",")} verify`
        : null;

    return {
      id: suite.id,
      wave: suite.wave,
      file: suite.file,
      fileExists: fs.existsSync(absFile),
      javaDrivers,
      javaMavenCommand,
    };
  });
}

export function buildFailureInjectionReport(options: {
  scenarios: readonly FaultScenarioResult[];
  freshnessMs: readonly number[];
  projectionLagMs: readonly number[];
  recordedAt?: string;
}): FailureInjectionReport {
  const hasFailure = options.scenarios.some((s) => s.outcome === "FAIL");
  const coveredIds = new Set(options.scenarios.map((s) => s.id));
  const allCovered = REQUIRED_FAULT_SCENARIO_IDS.every((id) => coveredIds.has(id));

  return {
    schemaVersion: "kpss.final.fp-x.failure-injection.v1",
    ok: !hasFailure && allCovered,
    recordedAt: options.recordedAt ?? new Date().toISOString(),
    scenarios: options.scenarios,
    lagSamplesMs: {
      freshnessMs: options.freshnessMs,
      projectionLagMs: options.projectionLagMs,
    },
  };
}

export function buildProjectionLagPayload(options: {
  freshnessMs: readonly number[];
  projectionLagMs: readonly number[];
  recordedAt?: string;
}) {
  return {
    schemaVersion: "kpss.final.fp-x.projection-lag.v1",
    recordedAt: options.recordedAt ?? new Date().toISOString(),
    freshnessMs: options.freshnessMs,
    projectionLagMs: options.projectionLagMs,
  };
}
