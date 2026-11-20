/**
 * @fileoverview W10-T — the tool gateway factory (WAVE10 §3.3, §4 W10-T, D-W10-10).
 *
 * `createToolGateway(config)` is the symbol W10-A1 created as a stub and W10-A2 wires; W10-T replaced its body behind the
 * same symbol and signature (the optional second argument is for tests and for W10-K's binding).
 *
 *  - `AI_TOOLS_ENABLED` off (the default): a gateway that answers `TOOLS_DISABLED` to every call and never reaches an
 *    owner — byte-for-byte the R1 stub's behaviour.
 *  - On, with an EMPTY registry: still the disabled gateway. The SHIPPED registry is empty in every configuration until a
 *    real owner Command exists, so a shipped configuration with the flag on has no tool to offer and answers
 *    `TOOLS_DISABLED` exactly like the R1 stub (no owner is ever reachable).
 *  - On, with at least one registered tool (a test registry, or W10-K's binding): the live gateway (`gateway.ts`) with
 *    the given owner Command port (none by default), an in-memory pending store and a scope without a resolved
 *    Preparation (W10-OWN-2). No configuration key is added (D-W10-6).
 *
 * Startup fails closed when a registered tool targets an owner the given port cannot reach.
 */

import { unresolvedAiToolScope } from "@kpss/contracts";

import type { AiOrchestrationConfig } from "../config.js";
import type { ToolConfirmResult, ToolGatewayPort, ToolProposalResult } from "../orchestration/ports.js";
import { createLiveToolGateway, type ServerToolScope, type ToolGatewayDependencies } from "./gateway.js";
import { NO_OWNER_COMMAND_PORT } from "./owner-command-port.js";
import { createInMemoryPendingProposalStore } from "./pending-store.js";
import { createToolRegistry, SHIPPED_TOOL_DEFINITIONS, ToolRegistryError } from "./registry.js";

const DISABLED_PROPOSAL: ToolProposalResult = Object.freeze({ ok: false, code: "TOOLS_DISABLED" } as const);
const DISABLED_CONFIRM: ToolConfirmResult = Object.freeze({ ok: false, code: "TOOLS_DISABLED" } as const);

/** The gateway of a configuration with tools off: every call is `TOOLS_DISABLED`; no owner is ever reached. */
export const DISABLED_TOOL_GATEWAY: ToolGatewayPort = Object.freeze({
  async propose(): Promise<ToolProposalResult> {
    return DISABLED_PROPOSAL;
  },
  async confirm(): Promise<ToolConfirmResult> {
    return DISABLED_CONFIRM;
  },
});

/** No Preparation is resolved for tool scope in Wave 10 (W10-OWN-2): the scope names the learner only. */
const UNRESOLVED_SCOPE = async (userId: string): Promise<ServerToolScope> => unresolvedAiToolScope(userId);

export function createToolGateway(
  config: Pick<AiOrchestrationConfig, "toolsEnabled">,
  overrides: Partial<ToolGatewayDependencies> = {},
): ToolGatewayPort {
  if (!config.toolsEnabled) return DISABLED_TOOL_GATEWAY;
  const deps: ToolGatewayDependencies = {
    registry: overrides.registry ?? createToolRegistry(SHIPPED_TOOL_DEFINITIONS),
    ownerCommandPort: overrides.ownerCommandPort ?? NO_OWNER_COMMAND_PORT,
    pendingStore: overrides.pendingStore ?? createInMemoryPendingProposalStore(),
    resolveScope: overrides.resolveScope ?? UNRESOLVED_SCOPE,
    now: overrides.now ?? (() => new Date()),
  };
  if (deps.registry.definitions.length === 0) return DISABLED_TOOL_GATEWAY;
  for (const tool of deps.registry.definitions) {
    if (!deps.ownerCommandPort.supports(tool.target.owner)) {
      throw new ToolRegistryError(`tool ${JSON.stringify(tool.name)} v${tool.version} targets an owner this gateway cannot reach.`);
    }
  }
  return createLiveToolGateway(deps);
}

export type { ServerToolScope, ToolGatewayDependencies } from "./gateway.js";
export { createOwnerCommandPort, NO_OWNER_COMMAND_PORT, type OwnerCommandPort, type OwnerCommandResult } from "./owner-command-port.js";
export { createInMemoryPendingProposalStore, type PendingProposalStore } from "./pending-store.js";
export { parseToolCallOutput, parseToolCallValue, type ParsedToolCall, type ToolCallParseResult } from "./proposal-parser.js";
export { createToolRegistry, SHIPPED_TOOL_DEFINITIONS, ToolRegistryError, type OwnerCommandTarget, type ToolDefinition, type ToolRegistry } from "./registry.js";
export { deriveToolOperationId, TOOL_OPERATION_NAMESPACE } from "./operation-identity.js";
