/**
 * @fileoverview W12-S — §RT22 Class-C checkpoint creation, sanitization, restoration, and deterministic state hashing
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-7, §4 "W12-S" test 5).
 */

import { createHash } from "node:crypto";
import { canonicalJson, hashResumeToken } from "./evidence.js";
import type {
  GameCoreReserveRealtimeSessionItem,
  LiveSession,
  RealtimeGameCheckpoint,
  RealtimeGameQuestionItem,
  RealtimeGameServerItem,
} from "./types.js";

/** Strips `correctIndex` so client-visible `question` messages never leak answer keys (§RT14, leak ban). */
export function toQuestionItem(item: RealtimeGameServerItem): RealtimeGameQuestionItem {
  const base: RealtimeGameQuestionItem = {
    itemId: item.itemId,
    subjectSlug: item.subjectSlug,
    subjectLabel: item.subjectLabel,
    topicSlug: item.topicSlug,
    topicTitle: item.topicTitle,
    sectionTitle: item.sectionTitle,
    prompt: item.prompt,
    options: [...item.options],
    shape: item.shape,
    timeLimitMs: item.timeLimitMs,
    href: item.href,
  };
  if (item.questionId !== undefined) {
    base.questionId = item.questionId;
  }
  return base;
}

/** Converts Game Core's reserve items (`serverAnswerKey.correctIndex`) into server-only checkpoint items. */
export function toServerItemsFromReserve(
  items: readonly GameCoreReserveRealtimeSessionItem[],
): RealtimeGameServerItem[] {
  return items.map((item) => {
    const serverItem: RealtimeGameServerItem = {
      itemId: item.itemId,
      subjectSlug: item.subjectSlug,
      subjectLabel: item.subjectLabel,
      topicSlug: item.topicSlug,
      topicTitle: item.topicTitle,
      sectionTitle: item.sectionTitle,
      prompt: item.prompt,
      options: [...item.options],
      correctIndex: item.serverAnswerKey.correctIndex,
      shape: item.shape,
      timeLimitMs: item.timeLimitMs,
      href: item.href,
    };
    if (item.questionId !== undefined) {
      serverItem.questionId = item.questionId;
    }
    return serverItem;
  });
}

/** Creates a §RT22 Class-C `RealtimeGameCheckpoint` snapshot from a live session. */
export function createCheckpoint(session: LiveSession, nowMs: number): RealtimeGameCheckpoint {
  return {
    sessionId: session.sessionId,
    userId: session.userId,
    mode: session.mode,
    scope: { ...session.scope },
    scopeLabel: session.scopeLabel,
    resumeTokenHash: session.resumeTokenHash,
    expiresAt: session.expiresAt,
    checkpointedAt: new Date(nowMs).toISOString(),
    currentIndex: session.currentIndex,
    combo: session.combo,
    score: session.score,
    items: session.items.map((item) => ({ ...item, options: [...item.options] })),
    evidence: {
      answers: session.evidence.answers.map((ans) => ({ ...ans })),
    },
    status: session.status,
  };
}

/** Restores a `LiveSession` on a rebound node from a persisted `RealtimeGameCheckpoint`. */
export function restoreSessionFromCheckpoint(
  checkpoint: RealtimeGameCheckpoint,
  params: {
    connectionId: string | null;
    resumeToken: string;
    nowMs: number;
  },
): LiveSession {
  if (hashResumeToken(params.resumeToken) !== checkpoint.resumeTokenHash) {
    throw new Error("Cannot restore session: resumeToken does not match checkpoint.resumeTokenHash");
  }
  return {
    sessionId: checkpoint.sessionId,
    userId: checkpoint.userId,
    mode: checkpoint.mode,
    scope: { ...checkpoint.scope },
    scopeLabel: checkpoint.scopeLabel,
    resumeToken: params.resumeToken,
    resumeTokenHash: checkpoint.resumeTokenHash,
    expiresAt: checkpoint.expiresAt,
    expiresAtMs: Date.parse(checkpoint.expiresAt),
    items: checkpoint.items.map((item) => ({ ...item, options: [...item.options] })),
    currentIndex: checkpoint.currentIndex,
    combo: checkpoint.combo,
    score: checkpoint.score,
    evidence: {
      answers: checkpoint.evidence.answers.map((ans) => ({ ...ans })),
    },
    answeredItemIds: checkpoint.evidence.answers.map((ans) => ans.itemId),
    status: checkpoint.status,
    connectionId: params.connectionId,
    disconnectedAtMs: params.connectionId === null ? params.nowMs : null,
    currentQuestionShownAtMs: params.nowMs,
    lastClientSeq: null,
    finalizedSent: checkpoint.status === "finalizing" || checkpoint.status === "finished" || checkpoint.status === "expired",
    finalizedConfirmed: checkpoint.status === "finished",
  };
}

/**
 * Deterministic SHA-256 hash of a session's domain state (independent of nodeId/connectionId/checkpointedAt)
 * so checkpoint -> restore on a new node yields an identical state hash (W12-S test 5).
 */
export function hashSessionDomainState(
  source: Pick<
    LiveSession | RealtimeGameCheckpoint,
    | "sessionId"
    | "userId"
    | "mode"
    | "scope"
    | "scopeLabel"
    | "resumeTokenHash"
    | "expiresAt"
    | "currentIndex"
    | "combo"
    | "score"
    | "items"
    | "evidence"
    | "status"
  >,
): string {
  return createHash("sha256")
    .update(
      canonicalJson({
        sessionId: source.sessionId,
        userId: source.userId,
        mode: source.mode,
        scope: source.scope,
        scopeLabel: source.scopeLabel,
        resumeTokenHash: source.resumeTokenHash,
        expiresAt: source.expiresAt,
        currentIndex: source.currentIndex,
        combo: source.combo,
        score: source.score,
        items: source.items,
        evidence: source.evidence,
        status: source.status,
      }),
      "utf8",
    )
    .digest("hex");
}
