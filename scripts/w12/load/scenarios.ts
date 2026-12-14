/**
 * @fileoverview W12-L scenario definitions (WAVE12_EXECUTION_BRIEF §4 "W12-L", REALTIME_GAME_LOAD_PLAN.md).
 */

export type LoadScenarioName = "connection-storm" | "steady-soak" | "cap-saturation" | "drain-under-load";

export interface ConnectionStormConfig {
  scenario: "connection-storm";
  concurrency: number;
  itemsPerSession: number;
}

export interface SteadySoakConfig {
  scenario: "steady-soak";
  concurrency: number;
  roundsPerWorker: number;
  itemsPerSession: number;
  memorySampleIntervalMs: number;
}

export interface CapSaturationConfig {
  scenario: "cap-saturation";
  totalConnections: number;
  perNodeCap: number;
  itemsPerSession: number;
}

export interface DrainUnderLoadConfig {
  scenario: "drain-under-load";
  inFlightSessions: number;
  postDrainAttempts: number;
  itemsPerSession: number;
}

export type LoadScenarioConfig =
  | ConnectionStormConfig
  | SteadySoakConfig
  | CapSaturationConfig
  | DrainUnderLoadConfig;

export const DEFAULT_LOCAL_SCENARIOS: Readonly<Record<LoadScenarioName, LoadScenarioConfig>> = {
  "connection-storm": {
    scenario: "connection-storm",
    concurrency: 16,
    itemsPerSession: 3,
  },
  "steady-soak": {
    scenario: "steady-soak",
    concurrency: 4,
    roundsPerWorker: 4,
    itemsPerSession: 3,
    memorySampleIntervalMs: 10,
  },
  "cap-saturation": {
    scenario: "cap-saturation",
    totalConnections: 12,
    perNodeCap: 5,
    itemsPerSession: 3,
  },
  "drain-under-load": {
    scenario: "drain-under-load",
    inFlightSessions: 6,
    postDrainAttempts: 4,
    itemsPerSession: 3,
  },
};
