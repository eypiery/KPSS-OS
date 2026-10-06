// Runtime configuration. Only non-secret values come from the environment: the data source, a loopback port,
// and the PATH of the orchestration directory. The bind address is not configurable.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LOOPBACK_HOST = "127.0.0.1";
export const DEFAULT_PORT = 4317;

export type DataSource = "demo" | "local";

export interface OfficeConfig {
  dataSource: DataSource;
  host: typeof LOOPBACK_HOST;
  port: number;
  /** Absolute path of the `.agent-orchestration` directory (local mode only). */
  orchestrationRoot: string | null;
  pollMs: number;
  demoSpeed: number;
  maxEvents: number;
  /** "off" runs the V1 read-only office (no control endpoints at all). */
  control: "on" | "off";
}

export class ConfigError extends Error {}

/**
 * The orchestration directory of the checkout this tool lives in (tools/agent-office → ../../.agent-orchestration).
 * On a branch that carries the supervisor, local mode reads it without any configuration.
 */
export const IN_REPO_ORCHESTRATION_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".agent-orchestration");

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "::1"]);

export function loadConfig(env: NodeJS.ProcessEnv = process.env, inRepoRoot: string | null = IN_REPO_ORCHESTRATION_ROOT): OfficeConfig {
  const dataSource = (env.DATA_SOURCE ?? "demo").trim().toLowerCase();
  if (dataSource !== "demo" && dataSource !== "local") throw new ConfigError(`DATA_SOURCE must be "demo" or "local" (got "${dataSource}")`);

  // HOST exists only so a mistaken attempt to expose the tool fails loudly instead of being silently ignored.
  const host = env.AGENT_OFFICE_HOST?.trim();
  if (host && !LOOPBACK_NAMES.has(host)) throw new ConfigError(`Agent Office binds to ${LOOPBACK_HOST} only; refusing AGENT_OFFICE_HOST=${host}`);

  const port = env.AGENT_OFFICE_PORT ? Number(env.AGENT_OFFICE_PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new ConfigError(`AGENT_OFFICE_PORT must be an integer between 1024 and 65535`);

  let orchestrationRoot: string | null = null;
  if (dataSource === "local") {
    const raw = env.KPSS_ORCHESTRATION_ROOT?.trim() || (inRepoRoot && fs.existsSync(inRepoRoot) ? inRepoRoot : "");
    if (!raw) throw new ConfigError("DATA_SOURCE=local needs KPSS_ORCHESTRATION_ROOT (path of the .agent-orchestration directory); this checkout has none of its own");
    if (raw.includes("\0")) throw new ConfigError("KPSS_ORCHESTRATION_ROOT contains a NUL byte");
    orchestrationRoot = path.resolve(raw);
  }

  const pollMs = clampInt(env.AGENT_OFFICE_POLL_MS, 1500, 250, 60_000);
  const demoSpeed = Math.min(10, Math.max(0.25, Number(env.DEMO_SPEED ?? 1) || 1));
  const maxEvents = clampInt(env.AGENT_OFFICE_MAX_EVENTS, 1000, 50, 5000);
  const controlRaw = (env.AGENT_OFFICE_CONTROL ?? "on").trim().toLowerCase();
  if (controlRaw !== "on" && controlRaw !== "off") throw new ConfigError(`AGENT_OFFICE_CONTROL must be "on" or "off" (got "${controlRaw}")`);
  return { dataSource, host: LOOPBACK_HOST, port, orchestrationRoot, pollMs, demoSpeed, maxEvents, control: controlRaw };
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = raw === undefined ? fallback : Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
