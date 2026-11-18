/**
 * TypeScript mirror of the Spring SR merge policy `sr-merge-v1-earliest-due-anchor`
 * (`dev.kpssos.platform.learning.domain.sr.EarliestDueAnchorMergePolicyV1`, WAVE7_EXECUTION_BRIEF §2 T11, §4 W7-D2;
 * D-W7-8, D-W7-9). Both runtimes are held to `contracts/conformance/learning.global-sr-merge.v1.golden.json`: the same
 * input yields the same states and the same audits, byte for byte in canonical JSON.
 *
 * Imported by relative path only (deliberately NOT exported from `index.ts`, W6-K precedent). Pure: no clock, no I/O.
 *
 * Rules:
 *   - grouping by `(userId, conceptId)`: a `konu` item routes through its own `topicId`, a `yanlis` item through its wrong
 *     answer's `topicId` (the item's own `topicId` is ignored), any other raw `refType` (empty included) to no concept;
 *     a topic mapped to n concepts feeds all n (one audit each); an item that routes to no concept belongs to no audit
 *     (V019 `sr_merge_audit.concept_id` is NOT NULL) and is reported once in `unmapped` with its raw `refType` and
 *     reason (the `learning_unmapped` quarantine, D-W7-12);
 *   - per concept, a contributor with an unknown `status`, an off-ladder step or a non-representable date token is
 *     `UNREPRESENTABLE` (T22; never an exception);
 *   - any `aktif` → one `ACTIVE` state anchored at the earliest `nextReviewDate`, ties by lower step then lowest
 *     `reviewItemId` text; other `aktif` `FOLDED`; `kalici` / `donduruldu` `HISTORICAL`; `lapseCount` = max over `aktif`;
 *   - else any `kalici` → `GRADUATED` (step 30, no due date), first `kalici` in the same order is the anchor, others
 *     `FOLDED`, `donduruldu` `HISTORICAL`; `lapseCount` = max over `kalici`;
 *   - else any `donduruldu` → `HISTORICAL_ONLY` (no step, no due date), all `HISTORICAL`; `lapseCount` = max over them;
 *   - else (all `UNREPRESENTABLE`) → no state, audit `NO_STATE`.
 */

export const SR_MERGE_V1_POLICY_ID = "sr-merge-v1-earliest-due-anchor" as const;

export const SR_STEP_LADDER: readonly number[] = [1, 3, 7, 14, 30];
export const SR_UNREPRESENTABLE_DATE_TOKEN = "UNREPRESENTABLE" as const;

export type SrTopicResolutionOutcome =
  | "MAPPED"
  | "NEEDS_CONCEPT"
  | "UNRESOLVED_AMBIGUOUS"
  | "NO_EFFECTIVE_MAPPING"
  | "TOPIC_NOT_IN_EFFECTIVE_MAPPING"
  | "UNKNOWN_TOPIC_KEY"
  | "NOT_READY";

export type SrScheduleStatus = "ACTIVE" | "GRADUATED" | "HISTORICAL_ONLY";
export type SrMergeOutcome = SrScheduleStatus | "NO_STATE";
export type SrContributorDisposition = "ANCHOR" | "FOLDED" | "HISTORICAL" | "UNREPRESENTABLE";
/** Why an audit contributor's own state is unrepresentable (T22). */
export type SrUnrepresentableReason = "UNKNOWN_STATUS" | "OFF_LADDER_STEP" | "UNREPRESENTABLE_DATE";
/** Why no concept can be determined for an item (`learning_unmapped.outcome`). */
export type SrUnmappedReason =
  | "UNKNOWN_REF_TYPE"
  | "KONU_WITHOUT_TOPIC"
  | "YANLIS_WITHOUT_WRONG_ANSWER"
  | "UNKNOWN_WRONG_ANSWER"
  | "WRONG_ANSWER_WITHOUT_TOPIC"
  | "TOPIC_NEEDS_CONCEPT"
  | "TOPIC_UNRESOLVED_AMBIGUOUS"
  | "TOPIC_NO_EFFECTIVE_MAPPING"
  | "TOPIC_NOT_IN_EFFECTIVE_MAPPING"
  | "TOPIC_UNKNOWN_KEY"
  | "TOPIC_NOT_READY";
export type SrContributorReason = SrUnrepresentableReason | SrUnmappedReason;

export interface SrMergeTopicResolution {
  subjectKey: string | null;
  outcome: SrTopicResolutionOutcome;
  /** sorted lowercase uuid text; non-empty iff outcome is MAPPED */
  conceptIds: string[];
}

/** One legacy `sr_items` row in canonical mirror form (raw T22 values). */
export interface SrMergeLegacyItem {
  userId: string;
  reviewItemId: string;
  refType: string;
  topicId: string | null;
  wrongAnswerId: string | null;
  currentStep: number;
  /** `YYYY-MM-DD` or the token `UNREPRESENTABLE` */
  nextReviewDate: string | null;
  status: string;
  lapseCount: number;
}

export interface SrMergeWrongAnswerTopic {
  userId: string;
  wrongAnswerId: string;
  subjectId: string | null;
  topicId: string | null;
}

export interface SrMergeInput {
  items: SrMergeLegacyItem[];
  wrongAnswers: SrMergeWrongAnswerTopic[];
  topicResolutions: Record<string, SrMergeTopicResolution>;
}

export interface SrMergeState {
  userId: string;
  conceptId: string;
  scheduleStatus: SrScheduleStatus;
  currentStep: number | null;
  nextReviewDate: string | null;
  lapseCount: number;
  mergePolicyId: string;
}

export interface SrMergeContributor {
  reviewItemId: string;
  refType: string;
  disposition: SrContributorDisposition;
  /** non-null iff the disposition is UNREPRESENTABLE */
  reason: SrUnrepresentableReason | null;
}

export interface SrMergeAudit {
  userId: string;
  conceptId: string;
  mergePolicyId: string;
  outcome: SrMergeOutcome;
  anchorReviewItemId: string | null;
  contributors: SrMergeContributor[];
}

/** An item that routes to no concept: quarantined (`learning_unmapped`), in no audit. */
export interface SrMergeUnmapped {
  userId: string;
  reviewItemId: string;
  refType: string;
  reason: SrUnmappedReason;
}

export interface SrMergeResult {
  states: SrMergeState[];
  audits: SrMergeAudit[];
  /** sorted by (userId, reviewItemId) text */
  unmapped: SrMergeUnmapped[];
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const textOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** True iff the T22 date token is a representable `YYYY-MM-DD` calendar date with year 0001..9999. */
export function isRepresentableSrDate(token: string | null): token is string {
  if (token === null) return false;
  const m = ISO_DATE.exec(token);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

function isKnownStatus(status: string): boolean {
  return status === "aktif" || status === "kalici" || status === "donduruldu";
}

/** The first T22 reason that makes the item's own state unrepresentable, or null. */
export function srUnrepresentableReason(item: SrMergeLegacyItem): SrUnrepresentableReason | null {
  if (!isKnownStatus(item.status)) return "UNKNOWN_STATUS";
  if (!SR_STEP_LADDER.includes(item.currentStep)) return "OFF_LADDER_STEP";
  if (!isRepresentableSrDate(item.nextReviewDate)) return "UNREPRESENTABLE_DATE";
  return null;
}

const TOPIC_REASON: Record<Exclude<SrTopicResolutionOutcome, "MAPPED">, SrUnmappedReason> = {
  NEEDS_CONCEPT: "TOPIC_NEEDS_CONCEPT",
  UNRESOLVED_AMBIGUOUS: "TOPIC_UNRESOLVED_AMBIGUOUS",
  NO_EFFECTIVE_MAPPING: "TOPIC_NO_EFFECTIVE_MAPPING",
  TOPIC_NOT_IN_EFFECTIVE_MAPPING: "TOPIC_NOT_IN_EFFECTIVE_MAPPING",
  UNKNOWN_TOPIC_KEY: "TOPIC_UNKNOWN_KEY",
  NOT_READY: "TOPIC_NOT_READY",
};

function checkResolution(topic: string, r: SrMergeTopicResolution): string[] {
  const ids = [...r.conceptIds].sort(textOrder);
  if (new Set(ids).size !== ids.length) throw new Error(`duplicate concept id in the resolution of ${topic}`);
  if ((r.outcome === "MAPPED") === (ids.length === 0)) {
    throw new Error(`conceptIds must be non-empty iff outcome is MAPPED (${topic}: ${r.outcome})`);
  }
  return ids;
}

type Route = { conceptIds: string[]; reason: null } | { conceptIds: []; reason: SrUnmappedReason };

function route(
  item: SrMergeLegacyItem,
  wrongAnswers: Map<string, SrMergeWrongAnswerTopic>,
  topics: Map<string, SrMergeTopicResolution>,
): Route {
  let topic: string;
  if (item.refType === "konu") {
    if (item.topicId === null) return { conceptIds: [], reason: "KONU_WITHOUT_TOPIC" };
    topic = item.topicId;
  } else if (item.refType === "yanlis") {
    if (item.wrongAnswerId === null) return { conceptIds: [], reason: "YANLIS_WITHOUT_WRONG_ANSWER" };
    const wa = wrongAnswers.get(`${item.userId}\u0000${item.wrongAnswerId}`);
    if (wa === undefined) return { conceptIds: [], reason: "UNKNOWN_WRONG_ANSWER" };
    if (wa.topicId === null) return { conceptIds: [], reason: "WRONG_ANSWER_WITHOUT_TOPIC" };
    topic = wa.topicId;
  } else {
    return { conceptIds: [], reason: "UNKNOWN_REF_TYPE" };
  }
  const r = topics.get(topic);
  if (r === undefined) return { conceptIds: [], reason: "TOPIC_UNKNOWN_KEY" };
  if (r.outcome !== "MAPPED") return { conceptIds: [], reason: TOPIC_REASON[r.outcome] };
  return { conceptIds: checkResolution(topic, r), reason: null };
}

interface Classified {
  item: SrMergeLegacyItem;
  due: string;
}

const anchorOrder = (a: Classified, b: Classified): number =>
  textOrder(a.due, b.due) || a.item.currentStep - b.item.currentStep || textOrder(a.item.reviewItemId, b.item.reviewItemId);

function contributor(
  item: SrMergeLegacyItem,
  disposition: SrContributorDisposition,
  reason: SrUnrepresentableReason | null,
): SrMergeContributor {
  return { reviewItemId: item.reviewItemId, refType: item.refType, disposition, reason };
}

function maxLapse(group: Classified[]): number {
  return group.reduce((m, c) => Math.max(m, c.item.lapseCount), Number.NEGATIVE_INFINITY);
}

function mergeConcept(userId: string, conceptId: string, items: SrMergeLegacyItem[]): { state: SrMergeState | null; audit: SrMergeAudit } {
  const contributors: SrMergeContributor[] = [];
  const aktif: Classified[] = [];
  const kalici: Classified[] = [];
  const donduruldu: Classified[] = [];
  for (const item of items) {
    const bad = srUnrepresentableReason(item);
    if (bad !== null) {
      contributors.push(contributor(item, "UNREPRESENTABLE", bad));
      continue;
    }
    const c: Classified = { item, due: item.nextReviewDate as string };
    if (item.status === "aktif") aktif.push(c);
    else if (item.status === "kalici") kalici.push(c);
    else donduruldu.push(c);
  }
  const anchorAndFold = (group: Classified[]): Classified => {
    const sorted = [...group].sort(anchorOrder);
    contributors.push(contributor(sorted[0].item, "ANCHOR", null));
    for (const c of sorted.slice(1)) contributors.push(contributor(c.item, "FOLDED", null));
    return sorted[0];
  };
  const historical = (group: Classified[]): void => {
    for (const c of group) contributors.push(contributor(c.item, "HISTORICAL", null));
  };
  const base = { userId, conceptId, mergePolicyId: SR_MERGE_V1_POLICY_ID };
  let state: SrMergeState | null = null;
  if (aktif.length > 0) {
    const anchor = anchorAndFold(aktif);
    historical(kalici);
    historical(donduruldu);
    state = { ...base, scheduleStatus: "ACTIVE", currentStep: anchor.item.currentStep, nextReviewDate: anchor.due, lapseCount: maxLapse(aktif) };
  } else if (kalici.length > 0) {
    anchorAndFold(kalici);
    historical(donduruldu);
    state = { ...base, scheduleStatus: "GRADUATED", currentStep: 30, nextReviewDate: null, lapseCount: maxLapse(kalici) };
  } else if (donduruldu.length > 0) {
    historical(donduruldu);
    state = { ...base, scheduleStatus: "HISTORICAL_ONLY", currentStep: null, nextReviewDate: null, lapseCount: maxLapse(donduruldu) };
  }
  contributors.sort((a, b) => textOrder(a.reviewItemId, b.reviewItemId));
  const anchor = contributors.find((c) => c.disposition === "ANCHOR");
  const audit: SrMergeAudit = {
    userId,
    conceptId,
    mergePolicyId: SR_MERGE_V1_POLICY_ID,
    outcome: state === null ? "NO_STATE" : state.scheduleStatus,
    anchorReviewItemId: anchor ? anchor.reviewItemId : null,
    contributors,
  };
  return { state, audit };
}

/** `sr-merge-v1-earliest-due-anchor` over any number of learners. Throws only on caller bugs (duplicate ids, bad resolutions). */
export function mergeSrV1(input: SrMergeInput): SrMergeResult {
  const wrongAnswers = new Map<string, SrMergeWrongAnswerTopic>();
  for (const wa of input.wrongAnswers) {
    const k = `${wa.userId}\u0000${wa.wrongAnswerId}`;
    if (wrongAnswers.has(k)) throw new Error(`wrong answer listed twice: ${wa.wrongAnswerId}`);
    wrongAnswers.set(k, wa);
  }
  const topics = new Map<string, SrMergeTopicResolution>(Object.entries(input.topicResolutions));
  const seen = new Set<string>();
  const byConcept = new Map<string, Map<string, SrMergeLegacyItem[]>>();
  const unmapped: SrMergeUnmapped[] = [];
  for (const item of input.items) {
    const k = `${item.userId}\u0000${item.reviewItemId}`;
    if (seen.has(k)) throw new Error(`sr item listed twice: ${item.reviewItemId}`);
    seen.add(k);
    const r = route(item, wrongAnswers, topics);
    if (r.reason !== null) {
      unmapped.push({ userId: item.userId, reviewItemId: item.reviewItemId, refType: item.refType, reason: r.reason });
      continue;
    }
    for (const conceptId of r.conceptIds) {
      const perUser = byConcept.get(item.userId) ?? new Map<string, SrMergeLegacyItem[]>();
      byConcept.set(item.userId, perUser);
      const list = perUser.get(conceptId) ?? [];
      list.push(item);
      perUser.set(conceptId, list);
    }
  }
  const states: SrMergeState[] = [];
  const audits: SrMergeAudit[] = [];
  for (const userId of [...byConcept.keys()].sort(textOrder)) {
    const perUser = byConcept.get(userId) as Map<string, SrMergeLegacyItem[]>;
    for (const conceptId of [...perUser.keys()].sort(textOrder)) {
      const { state, audit } = mergeConcept(userId, conceptId, perUser.get(conceptId) as SrMergeLegacyItem[]);
      audits.push(audit);
      if (state !== null) states.push(state);
    }
  }
  unmapped.sort((a, b) => textOrder(a.userId, b.userId) || textOrder(a.reviewItemId, b.reviewItemId));
  return { states, audits, unmapped };
}
