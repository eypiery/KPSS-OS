/**
 * @fileoverview W12-S — Evidence accumulation, canonical digest, and Game Core scoring parity helpers
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-3, D-W12-7; §4 "W12-S" tests 3, 4, 9).
 *
 * Imports `calculatePoints` and `summarizeSession` read-only from `services/game-api/src/domain/scoring.ts`.
 */

import { createHash } from "node:crypto";
import { calculatePoints, summarizeSession } from "../../../../services/game-api/src/domain/scoring.js";
import type { ServerGameAnswer, ServerGameResultSummary } from "../../../../services/game-api/src/domain/types.js";
import type {
  GameCoreFinalizeEvidence,
  GameCoreFinalizeEvidenceAnswer,
  GameCoreFinalizeSessionRequest,
  RealtimeGameAnswerVerdict,
  RealtimeGameServerItem,
} from "./types.js";

export const MAX_EVIDENCE_ANSWERS = 200 as const;

/** Canonical JSON: object keys sorted recursively, array order preserved, `undefined` dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function computeEvidenceDigest(evidence: GameCoreFinalizeEvidence): string {
  return createHash("sha256").update(canonicalJson(evidence), "utf8").digest("hex");
}

export function hashResumeToken(resumeToken: string): string {
  return createHash("sha256").update(resumeToken, "utf8").digest("hex");
}

export function emptyEvidence(): GameCoreFinalizeEvidence {
  return { answers: [] };
}

export type AppendEvidenceResult =
  | { ok: true; evidence: GameCoreFinalizeEvidence }
  | { ok: false; code: "DUPLICATE_ANSWER" | "EVIDENCE_LIMIT_EXCEEDED"; message: string };

/**
 * Appends an answer in acceptance order while enforcing unique `itemId` and the W11-C 200-item bound.
 */
export function appendEvidenceAnswer(
  evidence: GameCoreFinalizeEvidence,
  answer: GameCoreFinalizeEvidenceAnswer,
  maxAnswers: number = MAX_EVIDENCE_ANSWERS,
): AppendEvidenceResult {
  if (evidence.answers.some((existing) => existing.itemId === answer.itemId)) {
    return {
      ok: false,
      code: "DUPLICATE_ANSWER",
      message: "Item was already answered in this session.",
    };
  }
  if (evidence.answers.length >= maxAnswers) {
    return {
      ok: false,
      code: "EVIDENCE_LIMIT_EXCEEDED",
      message: `Evidence answers cannot exceed ${maxAnswers} entries.`,
    };
  }
  return {
    ok: true,
    evidence: {
      answers: [
        ...evidence.answers,
        {
          itemId: answer.itemId,
          selectedIndex: answer.selectedIndex,
          elapsedMs: answer.elapsedMs,
        },
      ],
    },
  };
}

export interface ScoredAnswer {
  verdict: RealtimeGameAnswerVerdict;
  isCorrect: boolean;
  comboAfter: number;
  points: number;
}

/**
 * Computes advisory live feedback using Game Core's authoritative `calculatePoints`.
 */
export function scoreAnswer(
  item: RealtimeGameServerItem,
  choiceIndex: number | null,
  currentCombo: number,
): ScoredAnswer {
  const isTimeout = choiceIndex === null;
  const isCorrect = !isTimeout && choiceIndex === item.correctIndex;
  const verdict: RealtimeGameAnswerVerdict = isTimeout ? "timeout" : isCorrect ? "right" : "wrong";
  const comboAfter = isCorrect ? currentCombo + 1 : 0;
  const points = calculatePoints(isCorrect, comboAfter);
  return { verdict, isCorrect, comboAfter, points };
}

/**
 * Computes the authoritative summary over an ordered evidence sequence using Game Core's `summarizeSession`.
 */
export function summarizeEvidenceWithGameCore(
  items: readonly RealtimeGameServerItem[],
  evidence: GameCoreFinalizeEvidence,
  nowMs: number,
): ServerGameResultSummary {
  const itemById = new Map(items.map((item) => [item.itemId, item]));
  let combo = 0;
  const serverAnswers: ServerGameAnswer[] = evidence.answers.map((ans) => {
    const item = itemById.get(ans.itemId);
    if (!item) {
      throw new Error(`Unknown itemId in evidence: ${ans.itemId}`);
    }
    const scored = scoreAnswer(item, ans.selectedIndex, combo);
    combo = scored.comboAfter;
    return {
      itemId: ans.itemId,
      selectedIndex: ans.selectedIndex,
      isCorrect: scored.isCorrect,
      points: scored.points,
      comboAfter: scored.comboAfter,
      elapsedMs: ans.elapsedMs,
      answeredAt: new Date(nowMs),
    };
  });
  return summarizeSession(serverAnswers, items.length);
}

/**
 * Builds a deterministic `gameCore.finalizeSession` v1 request with `finalizationVersion: 1` (D-W12-3).
 */
export function buildFinalizeRequest(
  sessionId: string,
  evidence: GameCoreFinalizeEvidence,
  requestedAtIso: string,
): GameCoreFinalizeSessionRequest {
  return {
    sessionId,
    finalizationVersion: 1,
    source: "realtime-game",
    evidence: {
      answers: evidence.answers.map((a) => ({
        itemId: a.itemId,
        selectedIndex: a.selectedIndex,
        elapsedMs: a.elapsedMs,
      })),
    },
    requestedAt: requestedAtIso,
  };
}
