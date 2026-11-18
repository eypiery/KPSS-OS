/**
 * @fileoverview W10-A1 — the coach orchestration's fixed limits, ported verbatim from Core
 * (`src/application/ai/config.ts` and the AI rows of `src/application/input-limits.ts`).
 *
 * These are code constants, never environment-driven (env is read only in `config.ts`, D-W10-6). A Core change to any
 * of them must update this file in the same commit (WAVE10 §3.7 risk 2); `src/test/w10-orchestration-parity.test.ts`
 * pins the equality.
 */

export const KPSS_COACH_PROMPT_VERSION = "v1" as const;

/** Shared default temperature of Core's text providers (`AI_COACH_DEFAULT_TEMPERATURE`). */
export const AI_COACH_DEFAULT_TEMPERATURE = 0.6;

/** Synthesis step budget of the critic pipeline (`AI_SYNTHESIS_MAX_OUTPUT_TOKENS`). */
export const AI_SYNTHESIS_MAX_OUTPUT_TOKENS = 1_024;

/** Per-user rate limits. */
export const AI_RATE_LIMIT_PER_MINUTE = 5;
export const AI_RATE_LIMIT_PER_HOUR = 30;

/** Route-based history windows (the current user message is always the last row of the window). */
export const AI_COACH_FAST_HISTORY_MESSAGE_LIMIT = 4;
export const AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT = 12;

/**
 * The LEGACY label of the study summary (D-W10-19): carried verbatim as `recentStudySummary.periodDays`. The sums are
 * all-time (progress-api sums every session, C20); there is no 14-day window anywhere.
 */
export const AI_COACH_CONTEXT_DAYS = 14;
export const AI_COACH_CONTEXT_MAX_EXAMS = 5;
export const AI_COACH_CONTEXT_MAX_WEAK_TOPICS = 7;
export const AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS = 3;

/** Input limits (`MAX_AI_MESSAGE_LENGTH`, `MAX_AI_THREAD_TITLE_LENGTH`, `MAX_AI_IMAGE_BYTES`). */
export const MAX_AI_MESSAGE_LENGTH = 1_000;
export const MAX_AI_THREAD_TITLE_LENGTH = 100;
export const MAX_AI_IMAGE_BYTES = 4 * 1024 * 1024;

/**
 * W10-A1 — retrieval snippet slot bounds (new in ai-api; no Core counterpart). At most this many hits are placed in the
 * prompt, each cut to the character bound.
 */
export const AI_RETRIEVAL_SNIPPET_LIMIT = 3;
export const AI_RETRIEVAL_SNIPPET_MAX_CHARS = 600;
