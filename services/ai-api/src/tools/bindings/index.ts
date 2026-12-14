/**
 * @fileoverview W10-K tool bindings entry point (WAVE10_EXECUTION_BRIEF §4 "W10-K" item 4).
 *
 * Exposes the W10-K bound tool definitions (`W10_BOUND_TOOL_DEFINITIONS`) and registry factory
 * (`createBoundToolRegistry`). When no owner Command has shipped (`W10-OWN-4` `CARVED_OUT`), the bound registry is
 * empty and `createToolGateway` keeps tools disabled (D-W10-10).
 */

import { createToolRegistry, type ToolDefinitionInput, type ToolRegistry } from "../registry.js";
import { PLANNER_TOOL_BINDINGS } from "./planner-bindings.js";

export {
  PLANNER_TOOL_BINDINGS,
  W10_TOOL_BINDING_OBLIGATIONS,
  W10_TOOL_BINDING_STATUS,
  type ToolBindingCarveOut,
  type ToolBindingStatus,
} from "./planner-bindings.js";

export const W10_BOUND_TOOL_DEFINITIONS: readonly ToolDefinitionInput[] = PLANNER_TOOL_BINDINGS;

export function createBoundToolRegistry(): ToolRegistry {
  return createToolRegistry(W10_BOUND_TOOL_DEFINITIONS);
}
