/**
 * @fileoverview W12-S — Graceful drain controller helpers (WAVE12_EXECUTION_BRIEF §2 D-W12-21, §4 "W12-S" test 8).
 */

import type { NodeModelState } from "./types.js";

/** Marks the node as draining without dropping any live sessions or checkpoints. */
export function beginNodeDrain(state: NodeModelState): NodeModelState {
  if (state.draining) return state;
  return {
    ...state,
    draining: true,
  };
}

/** True iff the node is ready to accept new `hello` session starts. */
export function isAcceptingNewSessions(state: NodeModelState): boolean {
  return !state.draining;
}
