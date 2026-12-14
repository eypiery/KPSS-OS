/**
 * @fileoverview W12-S — Per-node admission capacity checks (WAVE12_EXECUTION_BRIEF §4 "W12-S" test 7).
 */

import type { NodeModelState } from "./types.js";

/** Counts active/finalizing live sessions plus in-flight `reserving` handshakes against `perNodeCap`. */
export function occupiedSlotCount(state: NodeModelState): number {
  const activeSessions = Object.values(state.sessions).filter(
    (s) => s.status === "active" || s.status === "finalizing",
  ).length;
  const reservingConnections = Object.values(state.connections).filter(
    (c) => c.phase === "reserving",
  ).length;
  return activeSessions + reservingConnections;
}

/** True when admitting another session would exceed `state.config.perNodeCap`. */
export function isNodeAtCapacity(state: NodeModelState): boolean {
  return occupiedSlotCount(state) >= state.config.perNodeCap;
}
