/**
 * @fileoverview W4-R — causal client / session read-your-writes for the LearnerHome read path
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6, §R7; MIGRATION_ROADMAP §M14 step 4).
 *
 *  - A command route that changes a dashboard input returns, ADDITIVELY, `causal: { stream, streamSequence }`: the
 *    read-api source (`projection_checkpoints.source_name`, one of {@link LEARNER_HOME_SOURCE_NAMES}) whose stream
 *    (`source_stream` = the acting learner) the transaction appended to, and the producer sequence (`aggregateVersion`) of
 *    the LAST event the transaction committed. A command that emitted nothing carries no `causal` field.
 *  - The BFF keeps a per-session causal HIGHWATER (per source the max sequence) and passes it to the read route as the
 *    `causal` query parameter ({@link formatLearnerHomeCausalHighwater}, strict {@link parseLearnerHomeCausalHighwater}).
 *  - read-api reports, per source of the highwater, whether its applied watermark covers it (`causalCoverage`,
 *    {@link computeLearnerHomeCausalCoverage}); a tile with a source that is not covered is BEHIND
 *    ({@link isLearnerHomeTileBehind}) and the BFF serves it from one selective authoritative fallback.
 *
 * These are additive extensions of the existing owner responses and of `readApi.getLearnerHome` v1 (tolerant reader):
 * the parity-locked neutral types are NOT changed; an owner response is `WithCausalWrite<T>`, the read response is
 * `LearnerHomeResponse` plus an optional `causalCoverage`.
 */

import {
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_SOURCES,
  type LearnerHomeResponse,
  type LearnerHomeSourceFreshness,
  type LearnerHomeSourceName,
  type LearnerHomeTileName,
} from "./learner-home-read-model.js";

/** The read route's optional query parameter that carries the caller's causal highwater. */
export const LEARNER_HOME_CAUSAL_QUERY_PARAM = "causal" as const;

/** Upper bound of the formatted highwater (five sources, each `name:sequence`). */
export const LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH = 256 as const;

/** The stream position of the last event one command committed. */
export interface CausalWriteToken {
  /** The read-api source whose learner stream the command appended to. */
  stream: LearnerHomeSourceName;
  /** The producer sequence (`aggregateVersion`) of the command's last committed event, >= 1. */
  streamSequence: number;
}

/** An owner command response with the additive causal field (absent when the command emitted nothing). */
export type WithCausalWrite<T> = T & { causal?: CausalWriteToken };

/** A causal highwater: at most one token per source, in {@link LEARNER_HOME_SOURCE_NAMES} order. */
export type LearnerHomeCausalHighwater = readonly CausalWriteToken[];

/** Whether the read model's applied watermark of `source` covers the caller's highwater for it. */
export interface LearnerHomeCausalCoverage {
  source: LearnerHomeSourceName;
  /** The caller's highwater for the source. */
  highwater: number;
  /** `true` iff the applied watermark is at or past `highwater`. */
  covered: boolean;
}

/** `readApi.getLearnerHome` v1 plus the W4-R coverage report (present iff the request carried a highwater). */
export type LearnerHomeCausalResponse = LearnerHomeResponse & { causalCoverage?: LearnerHomeCausalCoverage[] };

const SOURCE_SET: ReadonlySet<string> = new Set<string>(LEARNER_HOME_SOURCE_NAMES);

function isSourceName(v: unknown): v is LearnerHomeSourceName {
  return typeof v === "string" && SOURCE_SET.has(v);
}

function isStreamSequence(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** True iff `value` is a valid {@link CausalWriteToken} (extra fields tolerated). */
export function isCausalWriteToken(value: unknown): value is CausalWriteToken {
  return isRecord(value) && isSourceName(value.stream) && isStreamSequence(value.streamSequence);
}

/** The valid causal token of an owner response body, or `undefined` (absent or malformed: never trusted). */
export function causalWriteOf(body: unknown): CausalWriteToken | undefined {
  if (!isRecord(body) || !isCausalWriteToken(body.causal)) return undefined;
  return { stream: body.causal.stream, streamSequence: body.causal.streamSequence };
}

// ---------------------------------------------------------------------------------------------------------------------
// Owner side: the per-command recorder
// ---------------------------------------------------------------------------------------------------------------------

/** Collects the stream position of the events ONE command's transaction committed. */
export interface CausalWriteRecorder {
  /** Records one committed event; a later stream replaces an earlier one, the same stream keeps the max. */
  record(stream: LearnerHomeSourceName, streamSequence: number): void;
  /** Records the emitted events of one emission step (their `aggregateVersion`); an empty list records nothing. */
  recordEvents(stream: LearnerHomeSourceName, events: readonly { readonly aggregateVersion?: unknown }[]): void;
  /** The last committed position, or `undefined` when nothing was recorded. */
  token(): CausalWriteToken | undefined;
}

/** A fresh recorder for one command. Owner routes create one per request and hand it to the repository. */
export function createCausalWriteRecorder(): CausalWriteRecorder {
  let current: CausalWriteToken | undefined;
  const record = (stream: LearnerHomeSourceName, streamSequence: number): void => {
    if (!isSourceName(stream) || !isStreamSequence(streamSequence)) return;
    if (current !== undefined && current.stream === stream && current.streamSequence >= streamSequence) return;
    current = { stream, streamSequence };
  };
  return {
    record,
    recordEvents(stream, events) {
      for (const event of events) if (isStreamSequence(event.aggregateVersion)) record(stream, event.aggregateVersion);
    },
    token() {
      return current === undefined ? undefined : { ...current };
    },
  };
}

/**
 * `body` with the recorder's token as `causal` — or `body` itself, unchanged, when the command emitted nothing. A
 * pre-existing `causal` key of the body is never overwritten by `undefined`.
 */
export function withCausalWrite<T extends object>(body: T, recorder: CausalWriteRecorder | undefined): WithCausalWrite<T> {
  const token = recorder?.token();
  return token === undefined ? body : { ...body, causal: token };
}

// ---------------------------------------------------------------------------------------------------------------------
// The highwater (BFF) and its wire form (read route query parameter)
// ---------------------------------------------------------------------------------------------------------------------

/** Canonical form: one token per source (the max), in {@link LEARNER_HOME_SOURCE_NAMES} order; invalid tokens dropped. */
export function normalizeCausalHighwater(tokens: Iterable<unknown>): CausalWriteToken[] {
  const max = new Map<LearnerHomeSourceName, number>();
  for (const t of tokens) {
    if (!isCausalWriteToken(t)) continue;
    const prev = max.get(t.stream);
    if (prev === undefined || t.streamSequence > prev) max.set(t.stream, t.streamSequence);
  }
  return LEARNER_HOME_SOURCE_NAMES.filter((s) => max.has(s)).map((stream) => ({ stream, streamSequence: max.get(stream)! }));
}

/** The highwater after one more committed command (per source the max). */
export function mergeCausalHighwater(highwater: LearnerHomeCausalHighwater, token: CausalWriteToken | undefined): CausalWriteToken[] {
  return normalizeCausalHighwater(token === undefined ? highwater : [...highwater, token]);
}

/** `planner.days:12,progress.review_items:4` (canonical order); `""` for an empty highwater. */
export function formatLearnerHomeCausalHighwater(highwater: LearnerHomeCausalHighwater): string {
  return normalizeCausalHighwater(highwater)
    .map((t) => `${t.stream}:${t.streamSequence}`)
    .join(",");
}

const ENTRY_RE = /^([a-z_.]{1,64}):([1-9][0-9]{0,15})$/;

/**
 * Strict parse of the wire form: 1–5 comma-separated `source:sequence` entries, each a known source at most once, each
 * sequence a safe integer >= 1, at most {@link LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH} characters. Anything else is `null`.
 */
export function parseLearnerHomeCausalHighwater(text: unknown): CausalWriteToken[] | null {
  if (typeof text !== "string" || text.length === 0 || text.length > LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH) return null;
  const entries = text.split(",");
  if (entries.length > LEARNER_HOME_SOURCE_NAMES.length) return null;
  const seen = new Set<string>();
  const tokens: CausalWriteToken[] = [];
  for (const entry of entries) {
    const m = ENTRY_RE.exec(entry);
    if (m === null || !isSourceName(m[1]) || seen.has(m[1])) return null;
    const sequence = Number(m[2]);
    if (!isStreamSequence(sequence)) return null;
    seen.add(m[1]);
    tokens.push({ stream: m[1], streamSequence: sequence });
  }
  return normalizeCausalHighwater(tokens);
}

// ---------------------------------------------------------------------------------------------------------------------
// Coverage (read-api) and its use (BFF)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One coverage entry per highwater token: covered iff the source's applied watermark is at or past the token. A source
 * missing from `sources` is never covered (an unknown state is never guessed).
 */
export function computeLearnerHomeCausalCoverage(
  sources: readonly LearnerHomeSourceFreshness[],
  highwater: LearnerHomeCausalHighwater,
): LearnerHomeCausalCoverage[] {
  return normalizeCausalHighwater(highwater).map((t) => {
    const entry = sources.find((s) => s.source === t.stream);
    return { source: t.stream, highwater: t.streamSequence, covered: entry !== undefined && entry.watermark >= t.streamSequence };
  });
}

/** True iff `value` is a valid coverage entry (extra fields tolerated). */
export function isLearnerHomeCausalCoverage(value: unknown): value is LearnerHomeCausalCoverage {
  return isRecord(value) && isSourceName(value.source) && isStreamSequence(value.highwater) && typeof value.covered === "boolean";
}

/**
 * The coverage the BFF acts on for a request made with `highwater`: the reported entry of every highwater source, or an
 * UNCOVERED entry wherever the report is missing, malformed, duplicated or for a lower highwater (fail safe: such a source
 * is treated as behind). Reported entries for sources outside the highwater are ignored.
 */
export function reconcileLearnerHomeCausalCoverage(
  reported: unknown,
  highwater: LearnerHomeCausalHighwater,
): LearnerHomeCausalCoverage[] {
  const list = Array.isArray(reported) ? reported : [];
  return normalizeCausalHighwater(highwater).map((t) => {
    const matches = list.filter((e) => isLearnerHomeCausalCoverage(e) && e.source === t.stream) as LearnerHomeCausalCoverage[];
    const covered = matches.length === 1 && matches[0].highwater >= t.streamSequence && matches[0].covered;
    return { source: t.stream, highwater: t.streamSequence, covered };
  });
}

/** True iff one of `tile`'s sources has an uncovered coverage entry (the tile would not show the session's own write). */
export function isLearnerHomeTileBehind(tile: LearnerHomeTileName, coverage: readonly LearnerHomeCausalCoverage[] | undefined): boolean {
  if (coverage === undefined || coverage.length === 0) return false;
  return LEARNER_HOME_TILE_SOURCES[tile].some((source) => coverage.some((c) => c.source === source && !c.covered));
}
