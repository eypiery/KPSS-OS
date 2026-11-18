/**
 * TypeScript mirror of the Spring Learning concept-level progress rule `prep-concept-progress-v1`
 * (`dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRuleV1`, WAVE7_EXECUTION_BRIEF §1 C37, §2 T2 item 5,
 * T11, §4 W7-D1, D-W7-29). Both runtimes are held to `contracts/conformance/learning.prep-concept-progress.v1.golden.json`.
 *
 * Imported by relative path only (deliberately NOT exported from `index.ts`; W6-K precedent). Pure: no IO, no clock.
 *
 * The rule is a RECORDED DEFAULT, not a validated domain decision: real-data execution waits for NEEDS_HUMAN
 * `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF`; the golden is that sign-off's fixture.
 *
 * Rule (per learner and Preparation, over the learner's topic-level completion set and the effective mapping's fan-in):
 *   - the fan-in of a concept is the mapping's WHOLE per-concept fan-in (`ConceptResolutionPort.conceptFanIn`), never the
 *     learner's own topics, so a fan-in topic the learner never touched is part of it;
 *   - a concept gets a row iff at least one of its fan-in topics has a legacy `user_topic_progress` row (an entry in
 *     `topics`); otherwise it is ABSENT (never a fabricated false row);
 *   - `isCompleted` is true iff EVERY fan-in topic is completed; a fan-in topic without a legacy row counts as not completed.
 *     So 1:1 carries, 1:N replicates the topic's completion to each of its concepts, N:1 needs all of its topics;
 *   - `contributingTopicIds` = the whole fan-in, sorted (UTF-16 code unit order = PostgreSQL uuid order for lowercase ids);
 *   - every row carries `ruleId = prep-concept-progress-v1` and the input's `mappingId`. The row's `origin` belongs to the
 *     caller (baseline or live tail), not to the rule.
 * Inputs that are not one consistent completion set over one fan-in fail closed with a stable rejection code.
 */

import { GlkBaselineInputError, compareUtf16, normaliseFanIn } from "./learning-glk-baseline.js";

/** The rule id carried by every row (D-W7-29). */
export const LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID = "prep-concept-progress-v1" as const;

/** Stable rejection codes (mirror of `PrepConceptProgressRuleV1.Rejection`, same order). */
export const PREP_CONCEPT_PROGRESS_REJECTIONS = ["INVALID_FAN_IN", "DUPLICATE_TOPIC"] as const;
export type PrepConceptProgressRejection = (typeof PREP_CONCEPT_PROGRESS_REJECTIONS)[number];

/** One topic-level completion row (`preparation_progress`): a topic for which the learner has a legacy row. */
export interface PrepTopicCompletion {
  curriculumTopicId: string;
  isCompleted: boolean;
}

export interface PrepConceptProgressInput {
  mappingId: string;
  /** conceptId → the concept's whole fan-in of curriculum topic ids (non-empty, no duplicates; order irrelevant). */
  fanIn: Readonly<Record<string, readonly string[]>>;
  topics: readonly PrepTopicCompletion[];
}

export interface PrepConceptProgressRow {
  conceptId: string;
  isCompleted: boolean;
  contributingTopicIds: string[];
  ruleId: typeof LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID;
  mappingId: string;
}

export interface PrepConceptProgressResult {
  /** Sorted by `conceptId`; concepts none of whose fan-in topics has a legacy row are absent. */
  rows: PrepConceptProgressRow[];
}

/** Thrown for an inconsistent input; `code` is the stable rejection. */
export class PrepConceptProgressInputError extends Error {
  constructor(
    readonly code: PrepConceptProgressRejection,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "PrepConceptProgressInputError";
  }
}

/** Applies `prep-concept-progress-v1`. Pure and deterministic (independent of every input order). */
export function applyPrepConceptProgressRuleV1(input: PrepConceptProgressInput): PrepConceptProgressResult {
  let fanIn: Map<string, string[]>;
  try {
    fanIn = normaliseFanIn(input.fanIn);
  } catch (e) {
    if (e instanceof GlkBaselineInputError) throw new PrepConceptProgressInputError("INVALID_FAN_IN", e.message);
    throw e;
  }

  const completion = new Map<string, boolean>();
  for (const topic of input.topics) {
    if (completion.has(topic.curriculumTopicId)) {
      throw new PrepConceptProgressInputError("DUPLICATE_TOPIC", `topic ${topic.curriculumTopicId} appears twice`);
    }
    completion.set(topic.curriculumTopicId, topic.isCompleted);
  }

  const rows: PrepConceptProgressRow[] = [];
  for (const [conceptId, topics] of fanIn) {
    if (!topics.some((t) => completion.has(t))) continue;
    rows.push({
      conceptId,
      isCompleted: topics.every((t) => completion.get(t) === true),
      contributingTopicIds: [...topics].sort(compareUtf16),
      ruleId: LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID,
      mappingId: input.mappingId,
    });
  }
  return { rows };
}
