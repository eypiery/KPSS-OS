/**
 * @fileoverview W4-J-T04 — the end-to-end historical study-session bootstrap for ONE learner.
 *
 * Since W4-L this is the generic per-source orchestrator (`source-bootstrap-orchestrator.ts`) bound to the study-session
 * components; the sequence, the outcomes and this public surface are unchanged:
 *  1. preconditions (T02): the Account owner states the learner eligible, then the Preparation owner names the baseline;
 *  2. snapshot (T03): every page of the learner's Progress snapshot, watermark-consistent, bounded restarts;
 *  3. attachment (T03): one all-or-nothing L4 replace-at-watermark write.
 * Nothing is written to L4 unless steps 1 and 2 both succeeded; every outcome is returned, never thrown (a malformed learner id
 * is a caller bug and throws).
 */

import type { SourceTraceContext } from "../sources/http-source-client.js";
import type { L4SnapshotAttacher } from "./l4-snapshot-attacher.js";
import type { PreconditionResolver } from "./precondition-resolver.js";
import type { ProgressSnapshotFetcher } from "./progress-snapshot-fetcher.js";
import { createSourceBootstrapOrchestrator } from "./source-bootstrap-orchestrator.js";
import type { BootstrapOrchestrationResult } from "./types.js";

export interface StudySessionBootstrapOrchestratorDeps {
  readonly preconditions: PreconditionResolver;
  readonly fetcher: ProgressSnapshotFetcher;
  readonly attacher: L4SnapshotAttacher;
}

export interface StudySessionBootstrapRequest {
  readonly userId: string;
  /** Optional floor forwarded to the snapshot retrieval: a snapshot below this stream sequence is treated as stale. */
  readonly minimumStreamSequence?: number;
  readonly context?: SourceTraceContext;
}

/** The terminal outcome of one bootstrap (the shared W4-J result union). */
export type StudySessionBootstrapResult = BootstrapOrchestrationResult;

export interface StudySessionBootstrapOrchestrator {
  bootstrapLearner(request: StudySessionBootstrapRequest): Promise<StudySessionBootstrapResult>;
}

export function createStudySessionBootstrapOrchestrator(deps: StudySessionBootstrapOrchestratorDeps): StudySessionBootstrapOrchestrator {
  return createSourceBootstrapOrchestrator(deps);
}
