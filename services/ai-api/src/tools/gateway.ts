/**
 * @fileoverview W10-T — the AI tool gateway (WAVE10 §4 W10-T, D-W10-8, D-W10-10; §AI4, §AI18, §AI19, §AI28).
 *
 * The chain, behind A1's `ToolGatewayPort`:
 *
 *   propose → lookup (name, version) → scope guard on the raw args → strict args validation → operationId
 *           → `suggest_only`: answered `suggested`, never stored, the owner is NEVER called
 *           → `confirm_required`: a pending proposal (in memory), answered `pending_confirmation`
 *   confirm → the pending proposal → same principal? → the confirmed `ai.toolInvocation` v1
 *           → `OwnerCommandPort.execute` (owner-http POST): 2xx committed, 4xx `OWNER_REJECTED` (no retry),
 *             ambiguous (deadline / connection / 5xx) → EXACTLY ONE retry with the same `operationId`, then
 *             `OWNER_UNAVAILABLE`.
 *
 * Scope is always the SERVER context: `resolveScope` returns the whole `ai.toolInvocation` scope of the
 * service-authenticated learner (its user and, when resolved, its Preparation; none is resolved in Wave 10, W10-OWN-2),
 * and a scope that is malformed or names another learner fails closed (`FOREIGN_SCOPE_REJECTED`). A model cannot name
 * a scope either (`FOREIGN_SCOPE_REJECTED`, see `scope-guard.ts`). The scope guard runs BEFORE the argument
 * validation so a smuggled scope key is reported as a scope refusal, not as an argument error.
 */

import {
  isAiToolInvocationScope,
  isAiToolName,
  type AiToolInvocation,
  type AiToolInvocationScope,
  type ExecutableAiToolInvocation,
} from "@kpss/contracts";

import type {
  ToolConfirmRequest,
  ToolConfirmResult,
  ToolGatewayErrorCode,
  ToolGatewayPort,
  ToolProposalRequest,
  ToolProposalResult,
} from "../orchestration/ports.js";
import { deriveToolOperationId, OperationIdentityError } from "./operation-identity.js";
import type { OwnerCommandPort, OwnerCommandResult } from "./owner-command-port.js";
import type { PendingProposalStore } from "./pending-store.js";
import type { ToolRegistry } from "./registry.js";
import { guardToolArgsScope } from "./scope-guard.js";

/** Exactly ONE retry, with the same `operationId`, after an ambiguous owner outcome (D-W10-10). */
export const TOOL_OWNER_AMBIGUOUS_RETRIES = 1;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The server-resolved scope of a learner (never model-supplied): exactly the `ai.toolInvocation` v1 scope. */
export type ServerToolScope = AiToolInvocationScope;

export interface ToolGatewayDependencies {
  readonly registry: ToolRegistry;
  readonly ownerCommandPort: OwnerCommandPort;
  readonly pendingStore: PendingProposalStore;
  /** Resolves the server-side scope of the authenticated learner (its `userId` must equal the learner's). */
  readonly resolveScope: (userId: string) => Promise<ServerToolScope>;
  readonly now: () => Date;
}

const fail = <C extends ToolGatewayErrorCode>(code: C) => ({ ok: false, code }) as const;

/** The live gateway (the flag check lives in `index.ts`). */
export function createLiveToolGateway(deps: ToolGatewayDependencies): ToolGatewayPort {
  const { registry, ownerCommandPort, pendingStore, resolveScope, now } = deps;

  async function execute(
    invocation: ExecutableAiToolInvocation,
    target: { owner: string; path: string },
  ): Promise<OwnerCommandResult | "threw"> {
    let attempt = 0;
    for (;;) {
      let result: OwnerCommandResult;
      try {
        result = await ownerCommandPort.execute(target, invocation);
      } catch {
        return "threw";
      }
      if (result.kind !== "ambiguous" || attempt >= TOOL_OWNER_AMBIGUOUS_RETRIES) return result;
      attempt += 1;
    }
  }

  return Object.freeze({
    async propose(request: ToolProposalRequest): Promise<ToolProposalResult> {
      if (typeof request.userId !== "string" || !UUID_RE.test(request.userId)) return fail("INVALID_ARGS");
      if (!isAiToolName(request.toolName)) return fail("UNKNOWN_TOOL");
      if (request.toolVersion !== undefined && (!Number.isSafeInteger(request.toolVersion) || request.toolVersion < 1)) {
        return fail("UNKNOWN_TOOL_VERSION");
      }
      const lookup = registry.lookup(request.toolName, request.toolVersion);
      if (!lookup.ok) return fail(lookup.code);
      const tool = lookup.tool;

      // Bounded walk: hostile nesting is refused as INVALID_ARGS (unless a scope offence sits within the bound).
      const scopeCheck = guardToolArgsScope(request.args, tool.uuidArgKeys);
      if (!scopeCheck.ok) return fail(scopeCheck.code === "ARGS_TOO_DEEP" ? "INVALID_ARGS" : "FOREIGN_SCOPE_REJECTED");

      const parsedArgs = tool.argsSchema.safeParse(request.args);
      if (!parsedArgs.success) return fail("INVALID_ARGS");

      let operationId: string;
      try {
        operationId = deriveToolOperationId({
          threadId: request.threadId,
          assistantTurnId: request.assistantTurnId,
          callIndex: request.callIndex,
        });
      } catch (error) {
        if (error instanceof OperationIdentityError) return fail("INVALID_ARGS");
        throw error;
      }

      if (tool.confirmation === "suggest_only") return { ok: true, operationId, status: "suggested" };

      const scope = await resolveScope(request.userId);
      if (!isAiToolInvocationScope(scope) || scope.userId !== request.userId) return fail("FOREIGN_SCOPE_REJECTED");
      const invocation: AiToolInvocation = {
        toolName: tool.name,
        toolVersion: tool.version,
        operationId,
        scope: { ...scope },
        args: parsedArgs.data as Record<string, unknown>,
        confirmation: { mode: "confirm_required", confirmedAt: null },
      };
      const put = pendingStore.put({ userId: request.userId, tool, invocation, createdAtMs: now().getTime() }, now().getTime());
      if (put === "exists_different") return fail("INVALID_ARGS");
      return { ok: true, operationId, status: "pending_confirmation" };
    },

    async confirm(request: ToolConfirmRequest): Promise<ToolConfirmResult> {
      const nowMs = now().getTime();
      const pending = pendingStore.peek(request.operationId, nowMs);
      if (!pending) return fail("PROPOSAL_NOT_FOUND");
      if (pending.userId !== request.userId) return fail("CONFIRMATION_PRINCIPAL_MISMATCH");
      // Taken synchronously after the check: a concurrent second confirmation finds nothing.
      pendingStore.take(request.operationId, nowMs);

      const executable: ExecutableAiToolInvocation = {
        ...pending.invocation,
        confirmation: { mode: "confirm_required", confirmedAt: new Date(nowMs).toISOString() },
      };
      const outcome = await execute(executable, pending.tool.target);
      if (outcome === "threw") return fail("OWNER_UNAVAILABLE");
      if (outcome.kind === "committed") return { ok: true, operationId: executable.operationId, status: "committed" };
      if (outcome.kind === "rejected") return fail("OWNER_REJECTED");
      return fail("OWNER_UNAVAILABLE");
    },
  });
}
