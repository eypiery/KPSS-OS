/**
 * @fileoverview W10-A1 — the orchestration seams (WAVE10 §3.3). Committed in R1 so every later consumer (W10-D's
 * retrieval index, W10-T's tool gateway, W10-A2's projection source and wiring) builds on committed code.
 *
 *   LearnerContextSource.load(userId, today, profile)   owner source (A1, `context-builder.ts`) | projection source (A2)
 *   RetrievalPort.search({ text, limit })               null port here; the published-plane index is W10-D's
 *   ToolGatewayPort.propose(...) / confirm(...)         disabled gateway here (`tools/index.ts`); the real one is W10-T's
 *
 * `profile` mirrors Core's two context profiles: `deep` (DEEP_CONTEXT, `buildAiCoachContext`) for the deep routes and
 * `fast` (FAST/VISION_CONTEXT, `buildFastAiCoachContext`) for the fast and vision routes; each profile reads exactly the
 * owners Core reads for it.
 */

import type { AiCoachContext, FastAiCoachContext } from "./types.js";

// ---------------------------------------------------------------------------
// Learner context
// ---------------------------------------------------------------------------

export type CoachContextProfile = "deep" | "fast";

export type LoadedLearnerContext =
  | { readonly profile: "deep"; readonly context: AiCoachContext }
  | { readonly profile: "fast"; readonly context: FastAiCoachContext };

export interface LearnerContextSource {
  /**
   * Loads the learner's context for `userId` on the Europe/Istanbul date `today` (YYYY-MM-DD). Never throws for an
   * owner failure: an unavailable owner degrades its fields exactly as Core does.
   */
  load(userId: string, today: string, profile: CoachContextProfile): Promise<LoadedLearnerContext>;
}

// ---------------------------------------------------------------------------
// Retrieval (published plane only; W10-D)
// ---------------------------------------------------------------------------

export interface RetrievalHit {
  /** The content-api delivery generation the hit was indexed from. */
  readonly generationId: string;
  /** The public READY artifact the snippet comes from (sha256 content key). */
  readonly artifactKey: string;
  readonly snippet: string;
}

export type RetrievalDegradedReason = "NO_INDEX" | "SOURCE_UNAVAILABLE";

export type RetrievalSearchResult =
  | { readonly hits: readonly RetrievalHit[]; readonly degraded?: undefined }
  | { readonly degraded: RetrievalDegradedReason; readonly hits?: undefined };

export interface RetrievalSearchRequest {
  /** Free query text. It is matched in-process; it is never sent to any upstream. */
  readonly text: string;
  readonly limit: number;
}

export interface RetrievalPort {
  search(request: RetrievalSearchRequest): Promise<RetrievalSearchResult>;
}

/** The null retrieval port: there is no index, so every search answers `NO_INDEX` and the prompt gets nothing. */
export const NULL_RETRIEVAL_PORT: RetrievalPort = Object.freeze({
  async search(): Promise<RetrievalSearchResult> {
    return { degraded: "NO_INDEX" } as const;
  },
});

// ---------------------------------------------------------------------------
// Tools (W10-T)
// ---------------------------------------------------------------------------

/** A provider-neutral tool proposal as parsed from model output (`{"tool", "args"}`); scope is server-derived. */
export interface ToolProposalRequest {
  readonly userId: string;
  readonly threadId: string;
  readonly assistantTurnId: string;
  readonly callIndex: number;
  readonly toolName: string;
  readonly toolVersion?: number;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface ToolConfirmRequest {
  /** The principal confirming; must equal the proposing user. */
  readonly userId: string;
  readonly operationId: string;
}

export type ToolGatewayErrorCode =
  | "TOOLS_DISABLED"
  | "UNKNOWN_TOOL"
  | "UNKNOWN_TOOL_VERSION"
  | "INVALID_ARGS"
  | "FOREIGN_SCOPE_REJECTED"
  | "CONFIRMATION_PRINCIPAL_MISMATCH"
  | "PROPOSAL_NOT_FOUND"
  | "OWNER_REJECTED"
  | "OWNER_UNAVAILABLE";

export type ToolProposalResult =
  | { readonly ok: true; readonly operationId: string; readonly status: "pending_confirmation" | "suggested" }
  | { readonly ok: false; readonly code: ToolGatewayErrorCode };

export type ToolConfirmResult =
  | { readonly ok: true; readonly operationId: string; readonly status: "committed" }
  | { readonly ok: false; readonly code: ToolGatewayErrorCode };

export interface ToolGatewayPort {
  propose(request: ToolProposalRequest): Promise<ToolProposalResult>;
  confirm(request: ToolConfirmRequest): Promise<ToolConfirmResult>;
}
