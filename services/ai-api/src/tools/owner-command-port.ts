/**
 * @fileoverview W10-T — the owner Command port of the AI tool gateway (WAVE10 §4 W10-T; §AI4, §AI18).
 *
 * The ONLY module under `tools/**` that reaches an owner, and it does so exclusively through W10-A1's
 * `sources/owner-http.ts` POST (caller `ai-api` plus the owner's pair credential; no end-user token is ever sent). It
 * sends exactly one `ai.toolInvocation` v1 document per attempt and classifies the answer:
 *  - 2xx → `committed` (the owner committed, or had already committed this `operationId`: it deduplicates by it);
 *  - 3xx / 4xx → `rejected` (a definitive refusal: never retried);
 *  - 5xx, a deadline or a connection failure → `ambiguous` (the command may or may not have committed; the gateway
 *    retries exactly once with the SAME `operationId`, so the owner's deduplication keeps it to one effect).
 * A response body is never surfaced (only the status class), so no owner detail leaks into the model or the learner.
 */

import { isExecutableAiToolInvocation, type ExecutableAiToolInvocation } from "@kpss/contracts";

import type { OwnerHttpClient } from "../sources/owner-http.js";
import type { OwnerCommandTarget } from "./registry.js";

export type OwnerCommandResult =
  | { readonly kind: "committed" }
  | { readonly kind: "rejected"; readonly status: number }
  | { readonly kind: "ambiguous"; readonly reason: "timeout" | "network" | "server_error" };

export interface OwnerCommandPort {
  /** True when this port can reach `owner` (the gateway refuses to start with a tool whose owner it cannot reach). */
  supports(owner: string): boolean;
  execute(target: OwnerCommandTarget, invocation: ExecutableAiToolInvocation): Promise<OwnerCommandResult>;
}

/** A programming error (an unconfirmed invocation or an unknown owner reached the port). Never carries user content. */
export class OwnerCommandPortError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OwnerCommandPortError";
  }
}

/** The port of a gateway without any owner: it supports no owner, so no tool can be registered against it. */
export const NO_OWNER_COMMAND_PORT: OwnerCommandPort = Object.freeze({
  supports(): boolean {
    return false;
  },
  async execute(): Promise<OwnerCommandResult> {
    throw new OwnerCommandPortError("No owner Command is reachable from this gateway.");
  },
});

/** Builds the port over one service-authenticated owner client per owner name. */
export function createOwnerCommandPort(clients: Readonly<Record<string, Pick<OwnerHttpClient, "post">>>): OwnerCommandPort {
  const byOwner = new Map(Object.entries(clients));
  return Object.freeze({
    supports(owner: string): boolean {
      return byOwner.has(owner);
    },
    async execute(target: OwnerCommandTarget, invocation: ExecutableAiToolInvocation): Promise<OwnerCommandResult> {
      // Defence in depth: only a confirmed, scope-clean invocation ever leaves the gateway.
      if (!isExecutableAiToolInvocation(invocation)) throw new OwnerCommandPortError("Only a confirmed tool invocation may reach an owner.");
      const client = byOwner.get(target.owner);
      if (!client) throw new OwnerCommandPortError("The tool's owner is not reachable from this gateway.");
      const result = await client.post({ path: target.path, body: invocation });
      if (result.kind === "failed") return { kind: "ambiguous", reason: result.reason };
      if (result.status >= 200 && result.status < 300) return { kind: "committed" };
      if (result.status >= 500) return { kind: "ambiguous", reason: "server_error" };
      return { kind: "rejected", status: result.status };
    },
  });
}
