/**
 * @fileoverview W10-K item 4 — Planner Command tool bindings (WAVE10_EXECUTION_BRIEF §4 "W10-K" item 4, §6).
 *
 * At G0-R3, Wave 8 (`platform-planner`) ships backfill, parity CLI, and composition wiring only, with no AI-callable
 * Planner Command endpoint. Per §4 W10-K item 4, real tool binding is therefore `CARVED_OUT` under `W10-OWN-4`,
 * `CJ-AI-TOOL-MUTATION` stays `FUTURE_CONTEXT_REQUIRED`, and the bound Planner tool list remains empty (`[]`).
 */

import type { ToolDefinitionInput } from "../registry.js";

export type ToolBindingStatus = "CARVED_OUT";

export interface ToolBindingCarveOut {
  readonly key: string;
  readonly obligation: string;
  readonly status: ToolBindingStatus;
  readonly reason: string;
}

export const W10_TOOL_BINDING_STATUS: ToolBindingStatus = "CARVED_OUT";

export const W10_TOOL_BINDING_OBLIGATIONS: readonly ToolBindingCarveOut[] = Object.freeze([
  Object.freeze({
    key: "planner.ai-command",
    obligation: "W10-OWN-4",
    status: "CARVED_OUT",
    reason: "Wave 8 platform-planner shipped no AI-callable Planner Command endpoint; CJ-AI-TOOL-MUTATION stays FUTURE_CONTEXT_REQUIRED.",
  }),
]);

/** Bound Planner tool definitions for W10-K (empty until a real owner Command ships under W10-OWN-4). */
export const PLANNER_TOOL_BINDINGS: readonly ToolDefinitionInput[] = Object.freeze([]);
