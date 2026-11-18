/**
 * @fileoverview W7-K — the TypeScript INDEPENDENT recomputation of the Learning reconciliation's legacy side
 * (WAVE7_EXECUTION_BRIEF §4 W7-K). From the same `progress.get-learning-baseline` v1 pages the Java
 * `LearningParityReconciler` reads, it recomputes, per learner: the canonical mirror row digests (W7-E's canonical
 * mirror form, T19 / T22), the per-dataset checksums, the per-item review-sequence hashes, the evidence payload digests,
 * the completion set, the exact mastery values and — when the mapping is READY — the concept section through the D1 / D2
 * TypeScript mirrors (`glk-baseline-v1`, `prep-concept-progress-v1`, `sr-merge-v1-earliest-due-anchor`). The fan-in
 * comes from a caller-supplied resolver (in the test: built independently from W7-D2's fixture (a) file), never from the
 * Java output.
 *
 * Pure: no SQL text, no database client, no environment read, no I/O. (Placement note, W7-N style: this file lives in a
 * scanned runtime root, so it never names a Progress table or calls `.from(...)` on a dataset value.)
 *
 * No identity derivation (W4-C fence): this file never mints or derives an id. Every identifier it compares (the
 * curriculum version id, the curriculum topic ids, the mapping id, the concept ids) is an INPUT: read from the
 * Spring-owned responses in a live run, or from the committed test fixtures. Only the Spring owners derive them.
 */

import {
  computeTagsDigest,
  computeTextDigestOrNull,
  learningSha256Hex,
  learningUtf8Bytes,
  type LearningBaselineLearner,
  type LearningLegacyTagsElement,
} from "@kpss/contracts";
import { applyGlkBaselineRuleV1, compareUtf16, type GlkBaselineRow, type LearningConceptResolutionOutcome } from "../../../../packages/contracts/src/learning-glk-baseline";
import { applyPrepConceptProgressRuleV1, type PrepConceptProgressRow } from "../../../../packages/contracts/src/learning-prep-concept-progress";
import {
  isRepresentableSrDate,
  mergeSrV1,
  SR_STEP_LADDER,
  type SrMergeLegacyItem,
  type SrMergeTopicResolution,
  type SrMergeWrongAnswerTopic,
} from "../../../../packages/contracts/src/learning-sr-merge";

// ---------------------------------------------------------------------------------------------------------------------
// Canonical mirror form (W7-E `persistence.CanonicalMirrorForm`: JSON.stringify bytes, fixed key orders)
// ---------------------------------------------------------------------------------------------------------------------

export const LEARNING_DATASETS = ["study_session", "wrong_answer", "sr_item", "sr_review", "topic_progress"] as const;
export type LearningDataset = (typeof LEARNING_DATASETS)[number];
export const LEARNING_EVIDENCE_KINDS = ["study_session", "sr_review", "wrong_answer"] as const;
export type LearningEvidenceKind = (typeof LEARNING_EVIDENCE_KINDS)[number];

function sha256Text(text: string): string {
  return learningSha256Hex(learningUtf8Bytes(text));
}

/** A JSON object whose keys are written in the given order (no integer-key reordering), values via JSON.stringify. */
function orderedObjectJson(entries: ReadonlyArray<readonly [string, unknown]>): string {
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",")}}`;
}

/** The canonical row digests of one learner, per dataset: legacy ref → row sha256. */
export function canonicalMirrorRows(learner: LearningBaselineLearner): Record<LearningDataset, Map<string, string>> {
  const u = learner.userId;
  const out: Record<LearningDataset, Map<string, string>> = {
    study_session: new Map(),
    wrong_answer: new Map(),
    sr_item: new Map(),
    sr_review: new Map(),
    topic_progress: new Map(),
  };
  for (const s of learner.studySessions) {
    const row = {
      id: s.studySessionId, userId: u, date: s.date, subjectId: s.subjectId, topicId: s.topicId, taskId: s.taskId,
      questionCount: s.questionCount, correct: s.correct, wrong: s.wrong, blank: s.blank, durationMin: s.durationMin,
      source: computeTextDigestOrNull(s.source), createdAt: s.createdAt,
    };
    out.study_session.set(s.studySessionId, sha256Text(JSON.stringify(row)));
  }
  for (const a of learner.wrongAnswers) {
    const row = {
      id: a.wrongAnswerId, userId: u, subjectId: a.subjectId, topicId: a.topicId, hasPhoto: a.hasPhoto,
      source: computeTextDigestOrNull(a.source), difficulty: a.difficulty, mistakeReason: a.mistakeReason,
      correctReasoning: computeTextDigestOrNull(a.correctReasoning), tags: computeTagsDigest(a.tags as LearningLegacyTagsElement[]),
      status: a.status, consecutiveCorrect: a.consecutiveCorrect, examId: a.examId, createdAt: a.createdAt, updatedAt: a.updatedAt,
    };
    out.wrong_answer.set(a.wrongAnswerId, sha256Text(JSON.stringify(row)));
  }
  for (const i of learner.srItems) {
    const row = {
      id: i.reviewItemId, userId: u, refType: i.refType, topicId: i.topicId, wrongAnswerId: i.wrongAnswerId,
      currentStep: i.currentStep, nextReviewDate: i.nextReviewDate, status: i.status, lapseCount: i.lapseCount,
      createdAt: i.createdAt, updatedAt: i.updatedAt,
    };
    out.sr_item.set(i.reviewItemId, sha256Text(JSON.stringify(row)));
  }
  for (const r of learner.srReviews) {
    const row = {
      id: r.srReviewId, userId: u, srItemId: r.reviewItemId, reviewedAt: r.reviewedAt, result: r.result,
      stepBefore: r.stepBefore, stepAfter: r.stepAfter,
    };
    out.sr_review.set(r.srReviewId, sha256Text(JSON.stringify(row)));
  }
  for (const t of learner.topicProgress) {
    const row = {
      userId: u, topicKey: t.topicKey, isCompleted: t.isCompleted, masteryScore: t.masteryScore,
      masteryComponents: computeTextDigestOrNull(t.masteryComponentsText), masteryCalculated: t.masteryCalculatedAt !== null,
      createdAt: t.createdAt,
    };
    out.topic_progress.set(t.topicKey, sha256Text(JSON.stringify(row)));
  }
  return out;
}

function sortedEntries(m: ReadonlyMap<string, string>): Array<[string, string]> {
  return [...m.entries()].sort((x, y) => compareUtf16(x[0], y[0]));
}

/** The per-user checksum of one dataset: sha256 of `{ref: rowSha256}` with refs in UTF-16 order (= Java `ParityDigests`). */
export function datasetChecksum(rows: ReadonlyMap<string, string>): string {
  return sha256Text(orderedObjectJson(sortedEntries(rows)));
}

/** Per item with reviews: sha256 of the JSON array of its review row digests ordered by reviewedAt token, then id. */
export function reviewSequences(learner: LearningBaselineLearner, reviewShas: ReadonlyMap<string, string>): Map<string, string> {
  const byItem = new Map<string, Array<{ at: string; id: string; sha: string }>>();
  for (const r of learner.srReviews) {
    const list = byItem.get(r.reviewItemId) ?? [];
    list.push({ at: r.reviewedAt, id: r.srReviewId, sha: reviewShas.get(r.srReviewId)! });
    byItem.set(r.reviewItemId, list);
  }
  const out = new Map<string, string>();
  for (const [item, list] of byItem) {
    list.sort((x, y) => compareUtf16(x.at, y.at) || compareUtf16(x.id, y.id));
    out.set(item, sha256Text(JSON.stringify(list.map((e) => e.sha))));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Concept resolution (the ConceptResolutionPort twin) and the expectation
// ---------------------------------------------------------------------------------------------------------------------

export interface LearningConceptResolver {
  readonly curriculumVersionId: string;
  /** The deterministic curriculum topic id of a raw legacy topic reference, or null when it does not resolve. */
  curriculumTopicId(rawTopicRef: string): string | null;
  resolve(rawTopicRef: string): { outcome: LearningConceptResolutionOutcome; conceptIds: string[]; mappingId: string | null };
  /** The mapping's whole per-concept fan-in (READY), or null (Unavailable). */
  conceptFanIn(mappingId: string): Record<string, string[]> | null;
}

/** The closed shape of W7-D2's synthetic sealed-mapping fixture file (T9). */
export interface SyntheticMappingDocument {
  fixtureVersion: number;
  catalogLabel: string;
  mappingId: string;
  curriculumVersion: string;
  concepts: Array<{ conceptId: string }>;
  topics: Array<{ subjectKey: string; topicKey: string; disposition: "mapped" | "needs_concept"; conceptIds: string[] }>;
}

/**
 * A READY resolver over fixture (a): resolutions by topic key, fan-in = per concept the ids of its mapped topics.
 *
 * `curriculumTopicIds` (topic key → curriculum topic id) is caller-supplied: the curriculum registry's ids for the
 * fixture's sealed curriculum version, as the Spring owner derived them. It must hold an id for every topic of the
 * fixture; a missing or empty one is refused (fail closed), never filled in here.
 */
export function syntheticMappingResolver(
  doc: SyntheticMappingDocument,
  curriculumVersionId: string,
  curriculumTopicIds: ReadonlyMap<string, string>,
): LearningConceptResolver {
  const missing = doc.topics.filter((t) => !curriculumTopicIds.get(t.topicKey)).map((t) => t.topicKey);
  if (missing.length > 0) {
    throw new Error(`syntheticMappingResolver: no caller-supplied curriculum topic id for ${missing.length} fixture topic(s): ${missing.slice(0, 5).join(", ")}`);
  }
  const topicIdOf = (topicKey: string): string => curriculumTopicIds.get(topicKey)!;
  const byKey = new Map(doc.topics.map((t) => [t.topicKey, t]));
  const fanIn: Record<string, string[]> = {};
  for (const t of doc.topics) {
    if (t.disposition !== "mapped") continue;
    const id = topicIdOf(t.topicKey);
    for (const c of t.conceptIds) (fanIn[c] ??= []).push(id);
  }
  for (const c of Object.keys(fanIn)) fanIn[c]!.sort(compareUtf16);
  return {
    curriculumVersionId,
    curriculumTopicId(ref) {
      return byKey.has(ref) ? topicIdOf(ref) : null;
    },
    resolve(ref) {
      const t = byKey.get(ref);
      if (!t) return { outcome: "UNKNOWN_TOPIC_KEY", conceptIds: [], mappingId: null };
      if (t.disposition !== "mapped") return { outcome: "NOT_READY", conceptIds: [], mappingId: doc.mappingId };
      return { outcome: "MAPPED", conceptIds: [...t.conceptIds].sort(compareUtf16), mappingId: doc.mappingId };
    },
    conceptFanIn(mappingId) {
      return mappingId === doc.mappingId ? fanIn : null;
    },
  };
}

export const DUE_SET_OFFSETS = [0, 1, 3, 7, 30] as const;

function plusDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const BLOCKING: readonly LearningConceptResolutionOutcome[] = ["NEEDS_CONCEPT", "UNRESOLVED_AMBIGUOUS", "NO_EFFECTIVE_MAPPING", "NOT_READY"];

/** The recomputation of one learner in the shared golden's shape (`/w7k/independent-recomputation.golden.json`). */
export function expectedLearnerState(learner: LearningBaselineLearner, resolver: LearningConceptResolver, today: string): Record<string, unknown> {
  const mirror = canonicalMirrorRows(learner);
  const mirrorRows: Record<string, Record<string, string>> = {};
  const checksums: Record<string, string> = {};
  for (const d of LEARNING_DATASETS) {
    mirrorRows[d] = Object.fromEntries(sortedEntries(mirror[d]));
    checksums[d] = datasetChecksum(mirror[d]);
  }
  const evidence: Record<string, Record<string, string>> = {};
  for (const k of LEARNING_EVIDENCE_KINDS) evidence[k] = Object.fromEntries(sortedEntries(mirror[k]));

  const completion: Record<string, boolean> = {};
  const mastery: Record<string, { score: number; componentsSha256: string | null; calculated: boolean }> = {};
  for (const t of [...learner.topicProgress].sort((x, y) => compareUtf16(x.topicKey, y.topicKey))) {
    if (resolver.curriculumTopicId(t.topicKey) !== null) completion[t.topicKey] = t.isCompleted;
    mastery[t.topicKey] = {
      score: t.masteryScore,
      componentsSha256: computeTextDigestOrNull(t.masteryComponentsText)?.sha256 ?? null,
      calculated: t.masteryCalculatedAt !== null,
    };
  }

  return {
    userId: learner.userId,
    learningFactStream: learner.watermark.learningFactStream,
    mirrorRows,
    datasetChecksums: checksums,
    reviewSequences: Object.fromEntries(sortedEntries(reviewSequences(learner, mirror.sr_review))),
    evidence,
    completion,
    mastery,
    concept: conceptSection(learner, resolver, today),
  };
}

function conceptSection(learner: LearningBaselineLearner, resolver: LearningConceptResolver, today: string): Record<string, unknown> {
  const refs = new Set<string>();
  for (const t of learner.topicProgress) refs.add(t.topicKey);
  for (const s of learner.studySessions) refs.add(s.topicId);
  for (const a of learner.wrongAnswers) refs.add(a.topicId);
  for (const i of learner.srItems) if (i.topicId !== null) refs.add(i.topicId);
  const resolutions = new Map<string, ReturnType<LearningConceptResolver["resolve"]>>();
  let blocking: LearningConceptResolutionOutcome | null = null;
  const mappings = new Set<string>();
  for (const ref of [...refs].sort(compareUtf16)) {
    const r = resolver.resolve(ref);
    resolutions.set(ref, r);
    if (BLOCKING.includes(r.outcome)) blocking ??= r.outcome;
    if (r.outcome === "MAPPED" && r.mappingId !== null) mappings.add(r.mappingId);
  }
  if (blocking !== null) return { status: `BLOCKED_MAPPING:${blocking}` };
  if (mappings.size > 1) return { status: "BLOCKED_MAPPING:MULTIPLE_MAPPINGS" };
  if (mappings.size === 0) return { status: "NO_MAPPED_TOPICS" };
  const mappingId = [...mappings][0]!;
  const fanIn = resolver.conceptFanIn(mappingId);
  if (fanIn === null) return { status: "BLOCKED_MAPPING:NOT_READY" };

  const glk = applyGlkBaselineRuleV1({
    mappingId,
    curriculumVersionId: resolver.curriculumVersionId,
    fanIn,
    topics: learner.topicProgress.map((t) => {
      const r = resolutions.get(t.topicKey)!;
      return {
        legacyTopicKey: t.topicKey,
        curriculumTopicId: resolver.curriculumTopicId(t.topicKey),
        outcome: r.outcome,
        conceptIds: r.conceptIds,
        masteryScore: t.masteryScore,
        masteryComputed: t.masteryCalculatedAt !== null,
      };
    }),
  });
  const progress = applyPrepConceptProgressRuleV1({
    mappingId,
    fanIn,
    topics: learner.topicProgress.flatMap((t) => {
      const id = resolver.curriculumTopicId(t.topicKey);
      return id === null ? [] : [{ curriculumTopicId: id, isCompleted: t.isCompleted }];
    }),
  });
  const topicResolutions: Record<string, SrMergeTopicResolution> = {};
  for (const [ref, r] of resolutions) topicResolutions[ref] = { subjectKey: null, outcome: r.outcome, conceptIds: r.conceptIds };
  const items: SrMergeLegacyItem[] = learner.srItems.map((i) => ({
    userId: learner.userId, reviewItemId: i.reviewItemId, refType: i.refType, topicId: i.topicId, wrongAnswerId: i.wrongAnswerId,
    currentStep: i.currentStep, nextReviewDate: i.nextReviewDate, status: i.status, lapseCount: i.lapseCount,
  }));
  const wrongAnswers: SrMergeWrongAnswerTopic[] = learner.wrongAnswers.map((a) => ({
    userId: learner.userId, wrongAnswerId: a.wrongAnswerId, subjectId: a.subjectId, topicId: a.topicId,
  }));
  const sr = mergeSrV1({ items, wrongAnswers, topicResolutions });

  const waTopic = new Map(learner.wrongAnswers.map((a) => [a.wrongAnswerId, a.topicId]));
  const due: Record<string, string[]> = {};
  for (const offset of DUE_SET_OFFSETS) {
    const d = plusDays(today, offset);
    const set = new Set<string>();
    for (const i of learner.srItems) {
      if (i.status !== "aktif" || !SR_STEP_LADDER.includes(i.currentStep) || !isRepresentableSrDate(i.nextReviewDate)) continue;
      if (compareUtf16(i.nextReviewDate, d) > 0) continue;
      const topic = i.refType === "konu" ? i.topicId : i.refType === "yanlis" && i.wrongAnswerId !== null ? (waTopic.get(i.wrongAnswerId) ?? null) : null;
      const r = topic === null ? undefined : resolutions.get(topic);
      if (r?.outcome === "MAPPED") r.conceptIds.forEach((c) => set.add(c));
    }
    due[d] = [...set].sort(compareUtf16);
  }

  return {
    status: "READY",
    ruleRejection: null,
    glk: glk.rows.map((g: GlkBaselineRow) => ({
      conceptId: g.conceptId,
      masteryScore: g.masteryScore,
      contributors: g.contributors.map((c) => ({
        legacyTopicKey: c.legacyTopicKey,
        curriculumTopicId: c.curriculumTopicId,
        computed: c.computed,
        contributorMasteryScore: c.contributorMasteryScore,
        fanOut: c.fanOut,
      })),
    })),
    conceptProgress: progress.rows.map((p: PrepConceptProgressRow) => ({
      conceptId: p.conceptId,
      isCompleted: p.isCompleted,
      contributingTopicIds: p.contributingTopicIds,
    })),
    srStates: sr.states.map((s) => ({
      conceptId: s.conceptId,
      scheduleStatus: s.scheduleStatus,
      currentStep: s.currentStep,
      nextReviewDate: s.nextReviewDate,
      lapseCount: s.lapseCount,
    })),
    srAudits: sr.audits.map((a) => ({
      conceptId: a.conceptId,
      outcome: a.outcome,
      anchorReviewItemId: a.anchorReviewItemId,
      contributors: a.contributors.map((c) => ({ reviewItemId: c.reviewItemId, refType: c.refType, disposition: c.disposition })),
    })),
    dueSets: due,
  };
}

/** The whole recomputation document (`kpss.w7k.independent-recomputation.v1`). */
export function expectedLearningState(
  learners: readonly LearningBaselineLearner[],
  resolver: LearningConceptResolver,
  mappingId: string,
  today: string,
): Record<string, unknown> {
  return {
    schema: "kpss.w7k.independent-recomputation.v1",
    today,
    mappingId,
    learners: learners.map((l) => expectedLearnerState(l, resolver, today)),
  };
}
