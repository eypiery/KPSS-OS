/**
 * @fileoverview W10-A1 — the STUB tool gateway factory (WAVE10 §3.3).
 *
 * `createToolGateway(config)` is the symbol W10-A2 wires. In R1 it always returns a gateway that answers
 * `TOOLS_DISABLED` to every call and never reaches an owner. W10-T owns `tools/**` from R2 and replaces this body behind
 * the same symbol (off unless `AI_TOOLS_ENABLED`; the shipped registry is empty, D-W10-10), so A2's wiring never
 * depends on T's working tree compiling.
 */

import type { AiOrchestrationConfig } from "../config.js";
import type { ToolConfirmResult, ToolGatewayPort, ToolProposalResult } from "../orchestration/ports.js";

const DISABLED_PROPOSAL: ToolProposalResult = Object.freeze({ ok: false, code: "TOOLS_DISABLED" } as const);
const DISABLED_CONFIRM: ToolConfirmResult = Object.freeze({ ok: false, code: "TOOLS_DISABLED" } as const);

export function createToolGateway(_config: Pick<AiOrchestrationConfig, "toolsEnabled">): ToolGatewayPort {
  void _config;
  return Object.freeze({
    async propose(): Promise<ToolProposalResult> {
      return DISABLED_PROPOSAL;
    },
    async confirm(): Promise<ToolConfirmResult> {
      return DISABLED_CONFIRM;
    },
  });
}
