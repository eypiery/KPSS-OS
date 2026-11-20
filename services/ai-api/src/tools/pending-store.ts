/**
 * @fileoverview W10-T — the pending-proposal store of the AI tool gateway (WAVE10 §4 W10-T, D-W10-10).
 *
 * A `confirm_required` proposal waits here, keyed by its `operationId`, until the SAME principal confirms it. The store
 * is IN MEMORY (one process; a restart forgets every pending proposal, which then simply has to be proposed again — no
 * effect was committed). A durable store is TBD. Entries expire after {@link TOOL_PROPOSAL_TTL_MS}, so it cannot grow
 * without bound, and capacity is shared fairly:
 *  - one learner holds at most {@link TOOL_PENDING_MAX_PER_USER} proposals; a new proposal beyond that evicts THAT
 *    learner's own oldest one, never another learner's;
 *  - the whole process holds at most {@link TOOL_PENDING_MAX_ENTRIES}; only when that backstop is full (which needs many
 *    distinct learners, never one) is the oldest proposal of the learner holding the MOST entries evicted.
 * An evicted proposal has no effect: its confirmation answers `PROPOSAL_NOT_FOUND` and it can be proposed again.
 *
 * `take` removes the entry synchronously before the caller awaits anything, so two concurrent confirmations of one
 * proposal can never both reach the owner.
 */

import type { AiToolInvocation } from "@kpss/contracts";

import type { ToolDefinition } from "./registry.js";

/** How long a proposal waits for its confirmation. */
export const TOOL_PROPOSAL_TTL_MS = 10 * 60 * 1000;
/** The most pending proposals one process holds. */
export const TOOL_PENDING_MAX_ENTRIES = 1_000;
/** The most pending proposals one learner holds. */
export const TOOL_PENDING_MAX_PER_USER = 16;

export interface PendingToolProposal {
  /** The proposing principal; only this user may confirm. */
  readonly userId: string;
  readonly tool: ToolDefinition;
  /** The unconfirmed invocation (`confirmation.confirmedAt` is null). */
  readonly invocation: AiToolInvocation;
  readonly createdAtMs: number;
}

export type PendingPutResult = "stored" | "exists_same" | "exists_different";

export interface PendingProposalStore {
  put(proposal: PendingToolProposal, nowMs: number): PendingPutResult;
  peek(operationId: string, nowMs: number): PendingToolProposal | undefined;
  /** Removes and returns the live entry (an expired one is dropped and not returned). */
  take(operationId: string, nowMs: number): PendingToolProposal | undefined;
  size(nowMs: number): number;
}

const sameInvocation = (a: AiToolInvocation, b: AiToolInvocation): boolean => JSON.stringify(a) === JSON.stringify(b);

export function createInMemoryPendingProposalStore(
  options: { readonly ttlMs?: number; readonly maxEntries?: number; readonly maxEntriesPerUser?: number } = {},
): PendingProposalStore {
  const ttlMs = options.ttlMs ?? TOOL_PROPOSAL_TTL_MS;
  const maxEntries = options.maxEntries ?? TOOL_PENDING_MAX_ENTRIES;
  const maxEntriesPerUser = Math.min(options.maxEntriesPerUser ?? TOOL_PENDING_MAX_PER_USER, maxEntries);
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || !Number.isSafeInteger(maxEntriesPerUser) || maxEntriesPerUser < 1) {
    throw new RangeError("pending-store capacities must be positive integers.");
  }
  // Insertion-ordered: the first entry of a map is the oldest.
  const entries = new Map<string, PendingToolProposal>();
  const perUser = new Map<string, Set<string>>();

  const remove = (id: string): void => {
    const entry = entries.get(id);
    if (!entry) return;
    entries.delete(id);
    const ids = perUser.get(entry.userId);
    ids?.delete(id);
    if (ids && ids.size === 0) perUser.delete(entry.userId);
  };

  const evictOldestOf = (userId: string): void => {
    const ids = perUser.get(userId);
    if (!ids) return;
    const oldest = ids.values().next().value as string;
    remove(oldest);
  };

  const live = (entry: PendingToolProposal | undefined, nowMs: number): entry is PendingToolProposal =>
    entry !== undefined && nowMs - entry.createdAtMs < ttlMs;

  const prune = (nowMs: number): void => {
    for (const [id, entry] of entries) if (!live(entry, nowMs)) remove(id);
  };

  return {
    put(proposal, nowMs) {
      prune(nowMs);
      const id = proposal.invocation.operationId;
      const existing = entries.get(id);
      if (existing) return existing.userId === proposal.userId && sameInvocation(existing.invocation, proposal.invocation) ? "exists_same" : "exists_different";
      while ((perUser.get(proposal.userId)?.size ?? 0) >= maxEntriesPerUser) evictOldestOf(proposal.userId);
      while (entries.size >= maxEntries) {
        let heaviest: string | undefined;
        let heaviestCount = 0;
        for (const [userId, ids] of perUser) {
          if (ids.size > heaviestCount) {
            heaviest = userId;
            heaviestCount = ids.size;
          }
        }
        evictOldestOf(heaviest as string);
      }
      entries.set(id, proposal);
      let ids = perUser.get(proposal.userId);
      if (!ids) {
        ids = new Set<string>();
        perUser.set(proposal.userId, ids);
      }
      ids.add(id);
      return "stored";
    },
    peek(operationId, nowMs) {
      const entry = entries.get(operationId);
      if (live(entry, nowMs)) return entry;
      remove(operationId);
      return undefined;
    },
    take(operationId, nowMs) {
      const entry = entries.get(operationId);
      remove(operationId);
      return live(entry, nowMs) ? entry : undefined;
    },
    size(nowMs) {
      prune(nowMs);
      return entries.size;
    },
  };
}
