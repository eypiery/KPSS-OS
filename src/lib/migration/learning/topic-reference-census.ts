/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", C22, D-W7-12, Risk 13) — the PURE half of the read-only Progress topic
 * reference census: classification of the grouped topic references, the aggregate counts and the report formatting.
 *
 * The SQL (one `REPEATABLE READ READ ONLY` transaction) lives in `scripts/learning/lib/topic-reference-census-sql.ts`,
 * outside the scanned runtime roots (D-W7-28). The report holds COUNTS ONLY: no learner id, row id, topic value or any
 * other row value is ever printed (`formatTopicReferenceCensus` refuses a UUID-shaped string and only ever serializes
 * numbers, dataset names and class names).
 *
 * Classes of one `topic_id` value (per dataset):
 *  - `CANONICAL_KEY`  — one of the 104 canonical @kpss/curriculum topic keys (keys are globally unique today, C12);
 *  - `LEGACY_UUID`    — a UUID string (a pre-normalisation Core topic id; resolvable only through the Curriculum
 *                       Registry's `curriculum_topic.legacy_topic_id`, which this census cannot read, D-W7-12);
 *  - `UNKNOWN_STRING` — any other string, the empty string included (quarantined by the backfill, D-W7-12);
 *  - `KONU_NULL`      — a `konu` review item with no topic (quarantined, D-W7-12);
 *  - `NULL_NOT_KONU`  — a structurally valid `yanlis` review item with no topic of its own (its topic is the wrong
 *                       answer's).
 * Review items are first checked for the structural shape W7-H's backfill (`LearningBackfillService.invalidSrItem`) and
 * D2's planner (`QUARANTINE_INVALID_SR_ITEM`) quarantine, whatever their topic value; such an item is counted ONLY in its
 * structural class:
 *  - `UNKNOWN_REF_TYPE`            — `ref_type` is neither `konu` nor `yanlis` (exact, case-sensitive, as the backfill);
 *  - `YANLIS_WITHOUT_WRONG_ANSWER` — a `yanlis` item with a NULL `wrong_answer_id`;
 *  - `UNKNOWN_WRONG_ANSWER`        — a `yanlis` item whose `wrong_answer_id` names no wrong answer OF THE SAME LEARNER
 *                                    (the backfill resolves it against that learner's baseline only).
 * Flags on canonical rows: `subjectMismatch` (the row's `subject_id` differs from the key's canonical subject) and
 * `guncel` (the key belongs to the `guncel` subject, which has no KE subject: `KE_SUBJECT_MISSING`, D-W7-16).
 * Review rows are counted as orphans when their review item no longer exists.
 *
 * `--strict` fails on the classes the backfill would quarantine or cannot prove resolvable: `UNKNOWN_STRING`,
 * `KONU_NULL`, the three structural review-item classes, orphan reviews, and `LEGACY_UUID` (unverified here, so treated
 * as a quarantine risk — fail closed). A valid `yanlis` item that carries a topic of its own is classified by that topic
 * (the backfill does not read it; a non-canonical value still fails `--strict` — fail closed).
 */

/** The four datasets that carry a topic reference. */
export const TOPIC_REFERENCE_DATASETS = ["study_sessions", "wrong_answers", "sr_items", "user_topic_progress"] as const;
export type TopicReferenceDataset = (typeof TOPIC_REFERENCE_DATASETS)[number];
/** The review dataset (orphan check only). */
export const REVIEW_DATASET = "sr_reviews";
/** Every dataset of the census, in report order. */
export const CENSUS_DATASETS = [...TOPIC_REFERENCE_DATASETS, REVIEW_DATASET] as const;
export type CensusDataset = (typeof CENSUS_DATASETS)[number];

/** Datasets whose rows carry their own `subject_id`. */
const DATASETS_WITH_SUBJECT: ReadonlySet<TopicReferenceDataset> = new Set(["study_sessions", "wrong_answers"]);

export type TopicReferenceClass =
  | "CANONICAL_KEY"
  | "LEGACY_UUID"
  | "UNKNOWN_STRING"
  | "KONU_NULL"
  | "NULL_NOT_KONU"
  | "UNKNOWN_REF_TYPE"
  | "YANLIS_WITHOUT_WRONG_ANSWER"
  | "UNKNOWN_WRONG_ANSWER";

/** The exact legacy `sr_items.ref_type` values (`LegacySrValues.REF_TYPE_KONU` / `REF_TYPE_YANLIS`). */
export const REF_TYPE_KONU = "konu";
export const REF_TYPE_YANLIS = "yanlis";

/**
 * How a review item's `wrong_answer_id` resolves (`sr_items` groups only; `null` for the other datasets):
 * `NONE` = NULL, `OWN` = a wrong answer of the same learner, `UNKNOWN` = anything else.
 */
export type WrongAnswerLink = "NONE" | "OWN" | "UNKNOWN";

/** One group of rows sharing a dataset, topic value, subject value and review-item kind, with its row count. */
export interface TopicReferenceGroup {
  readonly dataset: TopicReferenceDataset;
  readonly topicRef: string | null;
  readonly subjectRef: string | null;
  readonly refType: string | null;
  readonly wrongAnswerLink: WrongAnswerLink | null;
  readonly rows: number;
}

/** The canonical curriculum the census classifies against (the bundled 104-topic CurriculumVersion v1). */
export interface CanonicalTopicIndex {
  /** topic key → the subject keys that own it (one today). */
  readonly subjectsByTopicKey: ReadonlyMap<string, ReadonlySet<string>>;
  readonly totalKeys: number;
}

export const GUNCEL_SUBJECT_KEY = "guncel";
const UUID_VALUE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function buildCanonicalTopicIndex(topics: ReadonlyArray<{ readonly subjectKey: string; readonly key: string }>): CanonicalTopicIndex {
  const subjectsByTopicKey = new Map<string, Set<string>>();
  for (const t of topics) {
    const owners = subjectsByTopicKey.get(t.key) ?? new Set<string>();
    owners.add(t.subjectKey);
    subjectsByTopicKey.set(t.key, owners);
  }
  return { subjectsByTopicKey, totalKeys: topics.length };
}

export interface TopicReferenceClassification {
  readonly cls: TopicReferenceClass;
  readonly subjectMismatch: boolean;
  readonly guncel: boolean;
}

/** The structural quarantine class of a review-item group (mirrors `LearningBackfillService.invalidSrItem`), or null. */
function invalidSrItemClass(group: TopicReferenceGroup): TopicReferenceClass | null {
  if (group.refType === REF_TYPE_KONU) return group.topicRef === null ? "KONU_NULL" : null;
  if (group.refType === REF_TYPE_YANLIS) {
    if (group.wrongAnswerLink === "OWN") return null;
    // NONE → no wrong answer; UNKNOWN or a missing link fact → unresolvable (fail closed)
    return group.wrongAnswerLink === "NONE" ? "YANLIS_WITHOUT_WRONG_ANSWER" : "UNKNOWN_WRONG_ANSWER";
  }
  return "UNKNOWN_REF_TYPE";
}

export function classifyTopicReference(group: TopicReferenceGroup, index: CanonicalTopicIndex): TopicReferenceClassification {
  if (group.dataset === "sr_items") {
    const invalid = invalidSrItemClass(group);
    if (invalid !== null) return { cls: invalid, subjectMismatch: false, guncel: false };
    if (group.topicRef === null) return { cls: "NULL_NOT_KONU", subjectMismatch: false, guncel: false };
  } else if (group.topicRef === null) {
    // a NULL topic outside the review items cannot occur (NOT NULL columns); were it to, it is quarantined as unknown
    return { cls: "UNKNOWN_STRING", subjectMismatch: false, guncel: false };
  }
  const topicRef = group.topicRef as string;
  const owners = index.subjectsByTopicKey.get(topicRef);
  if (owners) {
    const subjectMismatch = DATASETS_WITH_SUBJECT.has(group.dataset) && (group.subjectRef === null || !owners.has(group.subjectRef));
    return { cls: "CANONICAL_KEY", subjectMismatch, guncel: owners.has(GUNCEL_SUBJECT_KEY) };
  }
  if (UUID_VALUE.test(topicRef)) return { cls: "LEGACY_UUID", subjectMismatch: false, guncel: false };
  return { cls: "UNKNOWN_STRING", subjectMismatch: false, guncel: false };
}

/** Classes `--strict` fails on (orphan reviews are counted separately and also fail it). */
export const STRICT_QUARANTINE_CLASSES: ReadonlySet<TopicReferenceClass> = new Set([
  "LEGACY_UUID",
  "UNKNOWN_STRING",
  "KONU_NULL",
  "UNKNOWN_REF_TYPE",
  "YANLIS_WITHOUT_WRONG_ANSWER",
  "UNKNOWN_WRONG_ANSWER",
]);

/** The groups whose learners count as affected by a strict class (fed back to the SQL side as group keys). */
export function selectStrictGroups(groups: readonly TopicReferenceGroup[], index: CanonicalTopicIndex): TopicReferenceGroup[] {
  return groups.filter((g) => STRICT_QUARANTINE_CLASSES.has(classifyTopicReference(g, index).cls));
}

export interface TopicDatasetCounts {
  readonly rows: number;
  readonly learners: number;
  readonly canonicalKey: number;
  readonly legacyUuid: number;
  readonly unknownString: number;
  readonly konuNull: number;
  readonly nullNotKonu: number;
  readonly unknownRefType: number;
  readonly yanlisWithoutWrongAnswer: number;
  readonly unknownWrongAnswer: number;
  readonly subjectMismatch: number;
  readonly guncel: number;
  readonly distinctCanonicalKeys: number;
}

export interface ReviewDatasetCounts {
  readonly rows: number;
  readonly learners: number;
  readonly orphanReviews: number;
}

export interface TopicReferenceCensusInput {
  readonly groups: readonly TopicReferenceGroup[];
  readonly learnersByDataset: Readonly<Record<CensusDataset, number>>;
  readonly learnersTotal: number;
  readonly reviewRows: number;
  readonly orphanReviews: number;
  readonly learnersWithStrictClass: number;
}

export interface TopicReferenceCensusReport {
  readonly census: "w7-progress-topic-reference-census";
  readonly reportVersion: 1;
  readonly transaction: "REPEATABLE READ READ ONLY";
  readonly canonicalTopicKeys: number;
  readonly datasets: Readonly<Record<TopicReferenceDataset, TopicDatasetCounts>> & { readonly sr_reviews: ReviewDatasetCounts };
  readonly distinctCanonicalKeysInUse: number;
  readonly learners: number;
  readonly learnersWithStrictClass: number;
  readonly strict: { readonly classes: readonly string[]; readonly offendingRows: number; readonly wouldFail: boolean };
}

function count(n: number, what: string): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`census count ${what} is not a non-negative safe integer`);
  return n;
}

export function buildTopicReferenceCensus(input: TopicReferenceCensusInput, index: CanonicalTopicIndex): TopicReferenceCensusReport {
  const keysInUse = new Set<string>();
  const datasets = {} as Record<TopicReferenceDataset, TopicDatasetCounts>;
  let strictRows = 0;
  for (const dataset of TOPIC_REFERENCE_DATASETS) {
    const c = {
      rows: 0,
      canonicalKey: 0,
      legacyUuid: 0,
      unknownString: 0,
      konuNull: 0,
      nullNotKonu: 0,
      unknownRefType: 0,
      yanlisWithoutWrongAnswer: 0,
      unknownWrongAnswer: 0,
      subjectMismatch: 0,
      guncel: 0,
    };
    const keys = new Set<string>();
    for (const g of input.groups) {
      if (g.dataset !== dataset) continue;
      const rows = count(g.rows, `${dataset} group`);
      const k = classifyTopicReference(g, index);
      c.rows += rows;
      if (k.cls === "CANONICAL_KEY") {
        c.canonicalKey += rows;
        keys.add(g.topicRef as string);
        keysInUse.add(g.topicRef as string);
      } else if (k.cls === "LEGACY_UUID") c.legacyUuid += rows;
      else if (k.cls === "UNKNOWN_STRING") c.unknownString += rows;
      else if (k.cls === "KONU_NULL") c.konuNull += rows;
      else if (k.cls === "UNKNOWN_REF_TYPE") c.unknownRefType += rows;
      else if (k.cls === "YANLIS_WITHOUT_WRONG_ANSWER") c.yanlisWithoutWrongAnswer += rows;
      else if (k.cls === "UNKNOWN_WRONG_ANSWER") c.unknownWrongAnswer += rows;
      else c.nullNotKonu += rows;
      if (k.subjectMismatch) c.subjectMismatch += rows;
      if (k.guncel) c.guncel += rows;
      if (STRICT_QUARANTINE_CLASSES.has(k.cls)) strictRows += rows;
    }
    datasets[dataset] = { ...c, learners: count(input.learnersByDataset[dataset], `${dataset} learners`), distinctCanonicalKeys: keys.size };
  }
  const orphanReviews = count(input.orphanReviews, "orphan reviews");
  strictRows += orphanReviews;
  return {
    census: "w7-progress-topic-reference-census",
    reportVersion: 1,
    transaction: "REPEATABLE READ READ ONLY",
    canonicalTopicKeys: index.totalKeys,
    datasets: {
      ...datasets,
      sr_reviews: { rows: count(input.reviewRows, "review rows"), learners: count(input.learnersByDataset.sr_reviews, "review learners"), orphanReviews },
    },
    distinctCanonicalKeysInUse: keysInUse.size,
    learners: count(input.learnersTotal, "learners"),
    learnersWithStrictClass: count(input.learnersWithStrictClass, "learners with a strict class"),
    strict: { classes: [...STRICT_QUARANTINE_CLASSES, "ORPHAN_REVIEW"], offendingRows: strictRows, wouldFail: strictRows > 0 },
  };
}

/** Serializes the report; refuses (throws) if a UUID-shaped string would be printed. */
export function formatTopicReferenceCensus(report: TopicReferenceCensusReport): string {
  const text = JSON.stringify(report, null, 2);
  if (UUID_ANYWHERE.test(text)) throw new Error("census report refused: it would print an identifier");
  return text;
}
