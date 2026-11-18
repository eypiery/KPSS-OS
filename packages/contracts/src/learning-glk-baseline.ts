/**
 * TypeScript mirror of the Spring Learning GLK baseline rule `glk-baseline-v1`
 * (`dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleV1`, WAVE7_EXECUTION_BRIEF §2 T2 item 3, T11, §4 W7-D1,
 * D-W7-10). Both runtimes are held to `contracts/conformance/learning.glk-baseline.v1.golden.json`: the same input yields
 * the same rows, contributor lists and unmapped topics (canonical JSON byte for byte), or the same rejection code.
 *
 * Imported by relative path only (deliberately NOT exported from `index.ts`; W6-K precedent). Pure: no IO, no clock.
 *
 * The rule is a RECORDED DEFAULT, not a validated domain decision (C33): real-data execution waits for NEEDS_HUMAN
 * `W7-HUM-GLK-RULE-SIGNOFF`; the golden is that sign-off's fixture. A later domain-owner choice is a new rule id, never an
 * edit of this one (T11).
 *
 * Rule (per learner, over the learner's legacy `user_topic_progress` rows and the effective mapping's fan-in):
 *   - contributors of a concept = the concept's WHOLE mapping fan-in topics (`fanIn`, from `ConceptResolutionPort.conceptFanIn`,
 *     never derived from the learner's own topics) for which the learner has a legacy row; exactly ONE contributor per such
 *     fan-in topic (§4 W7-D1 "one entry per fan-in topic with a legacy row"), uncomputed rows included with
 *     `computed = false`, sorted by `legacyTopicKey` (UTF-16 code unit order); two MAPPED legacy rows resolving to one
 *     curriculum topic (a canonical key and a pre-normalisation Core UUID) fail closed with `DUPLICATE_CURRICULUM_TOPIC`;
 *   - `fanOut` of a contributor = the number of concepts whose fan-in contains its curriculum topic (1 for 1:1 and N:1, n
 *     for 1:N);
 *   - a concept gets a row iff at least one contributor is computed (`mastery_calculated_at` non-null); its score is the
 *     mean of the computed contributors' scores rounded half-up as `Math.round` does (floor(mean + 1/2), exact integer
 *     arithmetic): 1:1 carries, N:1 averages, 1:N replicates; an uncomputed-only concept has NO row; computed 0 stays 0;
 *   - a legacy row whose resolution outcome is not `MAPPED` is an unmapped topic (never dropped, never guessed);
 *   - every row: `origin = MIGRATION_BASELINE`, `provenance = imported_aggregate`, `confidence = migration_estimate`,
 *     `ruleId = glk-baseline-v1`, the input's `mappingId` / `curriculumVersionId`.
 * Inputs that contradict one effective mapping fail closed with a stable rejection code (see `GlkBaselineRejection`).
 */

/** The rule id carried by every row (D-W7-10). */
export const LEARNING_GLK_BASELINE_RULE_ID = "glk-baseline-v1" as const;

/** `ConceptResolutionPort.ResolutionOutcome` (WAVE7 §2 T3), same names and order. */
export const LEARNING_CONCEPT_RESOLUTION_OUTCOMES = [
  "MAPPED",
  "NEEDS_CONCEPT",
  "UNRESOLVED_AMBIGUOUS",
  "NO_EFFECTIVE_MAPPING",
  "TOPIC_NOT_IN_EFFECTIVE_MAPPING",
  "UNKNOWN_TOPIC_KEY",
  "NOT_READY",
] as const;
export type LearningConceptResolutionOutcome = (typeof LEARNING_CONCEPT_RESOLUTION_OUTCOMES)[number];

/** Stable rejection codes (mirror of `GlkBaselineRuleV1.Rejection`, same order). */
export const GLK_BASELINE_REJECTIONS = [
  "INVALID_FAN_IN",
  "DUPLICATE_TOPIC_KEY",
  "MASTERY_SCORE_OUT_OF_RANGE",
  "MAPPED_TOPIC_WITHOUT_CURRICULUM_TOPIC",
  "MAPPED_TOPIC_NOT_IN_FAN_IN",
  "CONCEPT_IDS_DISAGREE_WITH_FAN_IN",
  "UNMAPPED_TOPIC_IN_FAN_IN",
  "DUPLICATE_CURRICULUM_TOPIC",
] as const;
export type GlkBaselineRejection = (typeof GLK_BASELINE_REJECTIONS)[number];

/** One legacy `user_topic_progress` row of the learner, with its concept resolution. */
export interface GlkTopicInput {
  legacyTopicKey: string;
  /** The resolved `curriculum_topic_id` (lowercase uuid), or null when the reference did not resolve. */
  curriculumTopicId: string | null;
  outcome: LearningConceptResolutionOutcome;
  /** The resolution's concept ids (meaningful for `MAPPED` only). */
  conceptIds: readonly string[];
  /** Legacy `mastery_score` (SMALLINT, no CHECK range assumed: T22 b). */
  masteryScore: number;
  /** `mastery_calculated_at IS NOT NULL`. */
  masteryComputed: boolean;
}

export interface GlkBaselineInput {
  mappingId: string;
  curriculumVersionId: string;
  /** conceptId → the concept's whole fan-in of curriculum topic ids (non-empty, no duplicates; order irrelevant). */
  fanIn: Readonly<Record<string, readonly string[]>>;
  topics: readonly GlkTopicInput[];
}

export interface GlkContributor {
  legacyTopicKey: string;
  curriculumTopicId: string;
  computed: boolean;
  /** Null iff not computed. */
  contributorMasteryScore: number | null;
  fanOut: number;
}

export interface GlkBaselineRow {
  conceptId: string;
  masteryScore: number;
  origin: "MIGRATION_BASELINE";
  provenance: "imported_aggregate";
  confidence: "migration_estimate";
  ruleId: typeof LEARNING_GLK_BASELINE_RULE_ID;
  mappingId: string;
  curriculumVersionId: string;
  contributors: GlkContributor[];
}

export interface GlkUnmappedTopic {
  legacyTopicKey: string;
  outcome: LearningConceptResolutionOutcome;
}

export interface GlkBaselineResult {
  /** Sorted by `conceptId`. */
  rows: GlkBaselineRow[];
  /** Sorted by `legacyTopicKey`. */
  unmapped: GlkUnmappedTopic[];
}

/** Thrown for inputs that contradict one effective mapping; `code` is the stable rejection. */
export class GlkBaselineInputError extends Error {
  constructor(
    readonly code: GlkBaselineRejection,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "GlkBaselineInputError";
  }
}

const SMALLINT_MIN = -32768;
const SMALLINT_MAX = 32767;

/** UTF-16 code unit order (the Java `String.compareTo` order). */
export function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** floor(sum / count + 1/2) in exact integer arithmetic: `Math.round` of the mean. */
function roundHalfUpMean(sum: number, count: number): number {
  const numerator = 2 * sum + count;
  const denominator = 2 * count;
  const q = Math.trunc(numerator / denominator);
  return numerator % denominator !== 0 && numerator < 0 ? q - 1 : q;
}

/** Validates and normalises the fan-in: every list non-empty, no duplicate topic, sorted copies. */
export function normaliseFanIn(fanIn: Readonly<Record<string, readonly string[]>>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const conceptId of Object.keys(fanIn).sort(compareUtf16)) {
    const topics = fanIn[conceptId];
    if (!Array.isArray(topics) || topics.length === 0) {
      throw new GlkBaselineInputError("INVALID_FAN_IN", `concept ${conceptId} has an empty fan-in`);
    }
    const sorted = [...topics].sort(compareUtf16);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === sorted[i - 1]) {
        throw new GlkBaselineInputError("INVALID_FAN_IN", `concept ${conceptId} lists topic ${sorted[i]} twice`);
      }
    }
    out.set(conceptId, sorted);
  }
  return out;
}

/** Applies `glk-baseline-v1` to one learner's rows. Pure and deterministic (independent of every input order). */
export function applyGlkBaselineRuleV1(input: GlkBaselineInput): GlkBaselineResult {
  const fanIn = normaliseFanIn(input.fanIn);

  // topic → the concepts whose fan-in contains it (sorted, since fanIn iterates in concept order)
  const conceptsOfTopic = new Map<string, string[]>();
  for (const [conceptId, topics] of fanIn) {
    for (const topicId of topics) {
      const list = conceptsOfTopic.get(topicId) ?? [];
      list.push(conceptId);
      conceptsOfTopic.set(topicId, list);
    }
  }

  const seenKeys = new Set<string>();
  const unmapped: GlkUnmappedTopic[] = [];
  const mappedByTopic = new Map<string, GlkTopicInput>();
  for (const topic of input.topics) {
    if (seenKeys.has(topic.legacyTopicKey)) {
      throw new GlkBaselineInputError("DUPLICATE_TOPIC_KEY", `legacy topic key ${topic.legacyTopicKey} appears twice`);
    }
    seenKeys.add(topic.legacyTopicKey);
    if (!Number.isInteger(topic.masteryScore) || topic.masteryScore < SMALLINT_MIN || topic.masteryScore > SMALLINT_MAX) {
      throw new GlkBaselineInputError("MASTERY_SCORE_OUT_OF_RANGE", `legacy topic key ${topic.legacyTopicKey}`);
    }
    if (topic.outcome !== "MAPPED") {
      if (topic.curriculumTopicId !== null && conceptsOfTopic.has(topic.curriculumTopicId)) {
        throw new GlkBaselineInputError(
          "UNMAPPED_TOPIC_IN_FAN_IN",
          `legacy topic key ${topic.legacyTopicKey} is ${topic.outcome} but its topic is in the fan-in`,
        );
      }
      unmapped.push({ legacyTopicKey: topic.legacyTopicKey, outcome: topic.outcome });
      continue;
    }
    if (topic.curriculumTopicId === null) {
      throw new GlkBaselineInputError("MAPPED_TOPIC_WITHOUT_CURRICULUM_TOPIC", `legacy topic key ${topic.legacyTopicKey}`);
    }
    const concepts = conceptsOfTopic.get(topic.curriculumTopicId);
    if (concepts === undefined) {
      throw new GlkBaselineInputError("MAPPED_TOPIC_NOT_IN_FAN_IN", `legacy topic key ${topic.legacyTopicKey}`);
    }
    const declared = [...new Set(topic.conceptIds)].sort(compareUtf16);
    if (declared.length !== topic.conceptIds.length || declared.join(",") !== concepts.join(",")) {
      throw new GlkBaselineInputError("CONCEPT_IDS_DISAGREE_WITH_FAN_IN", `legacy topic key ${topic.legacyTopicKey}`);
    }
    const other = mappedByTopic.get(topic.curriculumTopicId);
    if (other !== undefined) {
      throw new GlkBaselineInputError(
        "DUPLICATE_CURRICULUM_TOPIC",
        `legacy topic keys ${other.legacyTopicKey} and ${topic.legacyTopicKey} resolve to one curriculum topic`,
      );
    }
    mappedByTopic.set(topic.curriculumTopicId, topic);
  }

  const rows: GlkBaselineRow[] = [];
  for (const [conceptId, topics] of fanIn) {
    const contributors: GlkContributor[] = [];
    for (const topicId of topics) {
      const row = mappedByTopic.get(topicId);
      if (row === undefined) continue; // a fan-in topic the learner has no legacy row for
      contributors.push({
        legacyTopicKey: row.legacyTopicKey,
        curriculumTopicId: topicId,
        computed: row.masteryComputed,
        contributorMasteryScore: row.masteryComputed ? row.masteryScore : null,
        fanOut: (conceptsOfTopic.get(topicId) ?? []).length,
      });
    }
    const computed = contributors.filter((c) => c.computed);
    if (computed.length === 0) continue;
    contributors.sort((a, b) => compareUtf16(a.legacyTopicKey, b.legacyTopicKey));
    const sum = computed.reduce((acc, c) => acc + (c.contributorMasteryScore as number), 0);
    rows.push({
      conceptId,
      masteryScore: roundHalfUpMean(sum, computed.length),
      origin: "MIGRATION_BASELINE",
      provenance: "imported_aggregate",
      confidence: "migration_estimate",
      ruleId: LEARNING_GLK_BASELINE_RULE_ID,
      mappingId: input.mappingId,
      curriculumVersionId: input.curriculumVersionId,
      contributors,
    });
  }

  unmapped.sort((a, b) => compareUtf16(a.legacyTopicKey, b.legacyTopicKey));
  return { rows, unmapped };
}

/**
 * Canonical JSON of a rule result or of any plain JSON value: object keys sorted in UTF-16 order at every depth, compact,
 * no trailing newline (the form the Java `LearningRuleCanonicalJson` test helper writes).
 */
export function learningRuleCanonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("learningRuleCanonicalJson: only integers are allowed");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(learningRuleCanonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort(compareUtf16);
    return `{${keys.map((k) => `${JSON.stringify(k)}:${learningRuleCanonicalJson(record[k])}`).join(",")}}`;
  }
  throw new Error(`learningRuleCanonicalJson: unsupported value of type ${typeof value}`);
}
