/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N", §2.2 D-W9-13) — the PURE half of the read-only Exams historical census:
 *  - exams per `type` (`genel_deneme`, `gy_brans`, `gk_brans`, `konu_denemesi`, plus `unknown`);
 *  - subject/topic ids by mapping status (`MAPPED` / `UNMAPPED` against a Curriculum v1 legacy id index, plus the
 *    unmapped id format breakdown);
 *  - observed local maxima (D-W9-13): max exams per user, max subject results per exam, max topic results per exam;
 *  - user / stream coverage over the T8 baseline user set (`exams` union `exams_stream`): users without an
 *    `exams_stream` row, users with an `exams_stream` row and no exams, and users with both.
 *
 * No SQL text and no database client live here: every query is in `scripts/assessment/lib/exams-census-sql.ts`, outside
 * the scanned runtime roots. The report holds COUNTS ONLY — no learner id, exam id, subject id, topic id or row value
 * is ever printed (`formatExamsCensusReport` refuses any UUID-shaped value).
 */

export const CANONICAL_EXAM_TYPES = ["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"] as const;
export type CanonicalExamType = (typeof CANONICAL_EXAM_TYPES)[number];

export const MAPPING_STATUSES = ["MAPPED", "UNMAPPED"] as const;
export type MappingStatus = (typeof MAPPING_STATUSES)[number];

export const UNMAPPED_ID_SHAPES = ["canonicalUuid", "nonCanonicalUuid", "nonUuid"] as const;
export type UnmappedIdShape = (typeof UNMAPPED_ID_SHAPES)[number];

export type LegacyCurriculumMapSource = "NONE" | "SNAPSHOT" | "CURRICULUM_DB";

/** Pinned KPSS v1 CurriculumVersion id (`BaselineTarget.KPSS_V1.curriculumVersionId`). */
export const KPSS_V1_CURRICULUM_VERSION_ID = "eca4be84-ec50-3637-b097-af5146bcec10" as const;

export const CURRICULUM_SNAPSHOT_FORMAT = "kpss-core-curriculum-snapshot/v1" as const;

/** Exact lowercase canonical UUID pattern (`LegacyCurriculumIdMap` only matches exact lowercase canonical text). */
const CANONICAL_UUID_LOWER_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID_ANY_CASE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ANYWHERE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Index of mappable legacy subject / topic ids (exact lowercase canonical UUID strings). */
export interface LegacyCurriculumIdIndex {
  readonly source: LegacyCurriculumMapSource;
  readonly subjectIds: ReadonlySet<string>;
  readonly topicIds: ReadonlySet<string>;
}

export const EMPTY_LEGACY_CURRICULUM_INDEX: LegacyCurriculumIdIndex = {
  source: "NONE",
  subjectIds: new Set<string>(),
  topicIds: new Set<string>(),
};

export class CurriculumSnapshotParseError extends Error {
  constructor(message: string) {
    super(`curriculum snapshot: ${message}`);
    this.name = "CurriculumSnapshotParseError";
  }
}

/**
 * Parses a `kpss-core-curriculum-snapshot/v1` JSON document (produced by `scripts/export-curriculum-snapshot.ts`) into
 * a {@link LegacyCurriculumIdIndex}. Mirrors `LegacyCurriculumIdMap` / `SnapshotLegacyCurriculumSource`: only subjects
 * and topics with a non-null canonical `key` (and topics whose parent subject also has a non-null `key`) are mapped;
 * duplicate legacy ids fail closed.
 */
export function parseCurriculumSnapshotJson(text: string): LegacyCurriculumIdIndex {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new CurriculumSnapshotParseError("not valid JSON");
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    throw new CurriculumSnapshotParseError("root must be a JSON object");
  }
  const obj = root as Record<string, unknown>;
  if (obj.format !== CURRICULUM_SNAPSHOT_FORMAT) {
    throw new CurriculumSnapshotParseError(`format must be ${CURRICULUM_SNAPSHOT_FORMAT}`);
  }
  if (!Array.isArray(obj.subjects)) {
    throw new CurriculumSnapshotParseError("subjects must be an array");
  }

  const subjectIds = new Set<string>();
  const topicIds = new Set<string>();
  const seenSubjectIds = new Set<string>();
  const seenTopicIds = new Set<string>();

  for (let i = 0; i < obj.subjects.length; i++) {
    const rawSubject = obj.subjects[i];
    if (!rawSubject || typeof rawSubject !== "object" || Array.isArray(rawSubject)) {
      throw new CurriculumSnapshotParseError(`subjects[${i}] must be an object`);
    }
    const s = rawSubject as Record<string, unknown>;
    if (typeof s.legacySubjectId !== "string" || !UUID_ANY_CASE_RE.test(s.legacySubjectId)) {
      throw new CurriculumSnapshotParseError(`subjects[${i}].legacySubjectId must be a UUID`);
    }
    const legacySubjectId = s.legacySubjectId.toLowerCase();
    if (seenSubjectIds.has(legacySubjectId)) {
      throw new CurriculumSnapshotParseError("duplicate legacySubjectId in snapshot");
    }
    seenSubjectIds.add(legacySubjectId);

    const subjectKey = s.key;
    if (subjectKey !== null && (typeof subjectKey !== "string" || subjectKey.trim().length === 0)) {
      throw new CurriculumSnapshotParseError(`subjects[${i}].key must be a non-empty string or null`);
    }

    if (!Array.isArray(s.topics)) {
      throw new CurriculumSnapshotParseError(`subjects[${i}].topics must be an array`);
    }

    for (let j = 0; j < s.topics.length; j++) {
      const rawTopic = s.topics[j];
      if (!rawTopic || typeof rawTopic !== "object" || Array.isArray(rawTopic)) {
        throw new CurriculumSnapshotParseError(`subjects[${i}].topics[${j}] must be an object`);
      }
      const t = rawTopic as Record<string, unknown>;
      if (typeof t.legacyTopicId !== "string" || !UUID_ANY_CASE_RE.test(t.legacyTopicId)) {
        throw new CurriculumSnapshotParseError(`subjects[${i}].topics[${j}].legacyTopicId must be a UUID`);
      }
      const legacyTopicId = t.legacyTopicId.toLowerCase();
      if (seenTopicIds.has(legacyTopicId)) {
        throw new CurriculumSnapshotParseError("duplicate legacyTopicId in snapshot");
      }
      seenTopicIds.add(legacyTopicId);

      const topicKey = t.key;
      if (topicKey !== null && (typeof topicKey !== "string" || topicKey.trim().length === 0)) {
        throw new CurriculumSnapshotParseError(`subjects[${i}].topics[${j}].key must be a non-empty string or null`);
      }

      if (subjectKey !== null && topicKey !== null) {
        topicIds.add(legacyTopicId);
      }
    }

    if (subjectKey !== null) {
      subjectIds.add(legacySubjectId);
    }
  }

  return { source: "SNAPSHOT", subjectIds, topicIds };
}

/** Builds a {@link LegacyCurriculumIdIndex} from Curriculum Registry DB rows (already normalized to lowercase UUID text). */
export function buildLegacyCurriculumIndexFromDbRows(rows: {
  readonly subjects: readonly string[];
  readonly topics: readonly string[];
}): LegacyCurriculumIdIndex {
  const subjectIds = new Set<string>();
  const topicIds = new Set<string>();
  for (const id of rows.subjects) {
    if (UUID_ANY_CASE_RE.test(id)) subjectIds.add(id.toLowerCase());
  }
  for (const id of rows.topics) {
    if (UUID_ANY_CASE_RE.test(id)) topicIds.add(id.toLowerCase());
  }
  return { source: "CURRICULUM_DB", subjectIds, topicIds };
}

export interface LegacyReferenceClassification {
  readonly status: MappingStatus;
  readonly shape: "mapped" | UnmappedIdShape;
}

/**
 * Classifies one legacy `subject_id` or `topic_id` string against `mappedIds` (`LegacyCurriculumIdMap` exact lowercase
 * canonical UUID rule).
 */
export function classifyLegacyReference(id: string, mappedIds: ReadonlySet<string>): LegacyReferenceClassification {
  if (mappedIds.has(id)) return { status: "MAPPED", shape: "mapped" };
  if (CANONICAL_UUID_LOWER_RE.test(id)) return { status: "UNMAPPED", shape: "canonicalUuid" };
  if (UUID_ANY_CASE_RE.test(id)) return { status: "UNMAPPED", shape: "nonCanonicalUuid" };
  return { status: "UNMAPPED", shape: "nonUuid" };
}

// ---------------------------------------------------------------------------------------------------------------------
// census aggregation & formatting
// ---------------------------------------------------------------------------------------------------------------------

export interface ExamsTypeCountRow {
  readonly type: string;
  readonly count: number;
}

export interface ExamsIdCountRow {
  readonly id: string;
  readonly count: number;
}

export interface ExamsUserStreamStats {
  readonly totalUsers: number;
  readonly usersWithExams: number;
  readonly usersWithStreamRow: number;
  readonly usersWithoutStreamRow: number;
  readonly usersWithStreamAndNoExams: number;
  readonly usersWithStreamAndExams: number;
  readonly maxExamsPerUser: number;
  readonly maxSubjectResultsPerExam: number;
  readonly maxTopicResultsPerExam: number;
}

export interface ExamsCensusInput {
  readonly examTypes: readonly ExamsTypeCountRow[];
  readonly subjects: readonly ExamsIdCountRow[];
  readonly topics: readonly ExamsIdCountRow[];
  readonly userStreamStats: ExamsUserStreamStats;
}

export interface ReferenceMappingCounts {
  readonly rows: number;
  readonly distinctIds: number;
  readonly byMappingStatus: Readonly<Record<MappingStatus, number>>;
  readonly distinctByMappingStatus: Readonly<Record<MappingStatus, number>>;
  readonly unmappedShapes: Readonly<Record<UnmappedIdShape, number>>;
}

export interface ExamsCensusReport {
  readonly census: "w9-exams-historical-census";
  readonly reportVersion: 1;
  readonly transaction: "REPEATABLE READ READ ONLY";
  readonly curriculumMapSource: LegacyCurriculumMapSource;
  readonly examsTotal: number;
  readonly examsByType: Readonly<Record<CanonicalExamType | "unknown", number>>;
  readonly subjects: ReferenceMappingCounts;
  readonly topics: ReferenceMappingCounts;
  readonly users: ExamsUserStreamStats;
  readonly strict: {
    readonly wouldFail: boolean;
    readonly unmappedSubjectRows: number;
    readonly unmappedTopicRows: number;
    readonly unknownExamTypeRows: number;
  };
}

function nonNegInt(n: number, what: string): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`census count ${what} is not a non-negative safe integer`);
  return n;
}

function aggregateReferences(rows: readonly ExamsIdCountRow[], mappedIds: ReadonlySet<string>, label: string): ReferenceMappingCounts {
  let totalRows = 0;
  const distinctAll = new Set<string>();
  const distinctMapped = new Set<string>();
  const distinctUnmapped = new Set<string>();
  const byMappingStatus: Record<MappingStatus, number> = { MAPPED: 0, UNMAPPED: 0 };
  const unmappedShapes: Record<UnmappedIdShape, number> = { canonicalUuid: 0, nonCanonicalUuid: 0, nonUuid: 0 };

  for (const row of rows) {
    const count = nonNegInt(row.count, `${label} count`);
    totalRows += count;
    distinctAll.add(row.id);
    const cls = classifyLegacyReference(row.id, mappedIds);
    byMappingStatus[cls.status] += count;
    if (cls.status === "MAPPED") {
      distinctMapped.add(row.id);
    } else {
      distinctUnmapped.add(row.id);
      if (cls.shape !== "mapped") unmappedShapes[cls.shape] += count;
    }
  }

  return {
    rows: totalRows,
    distinctIds: distinctAll.size,
    byMappingStatus,
    distinctByMappingStatus: { MAPPED: distinctMapped.size, UNMAPPED: distinctUnmapped.size },
    unmappedShapes,
  };
}

const CANONICAL_EXAM_TYPE_SET: ReadonlySet<string> = new Set<string>(CANONICAL_EXAM_TYPES);

/** Aggregates the snapshot-consistent Exams census rows into a counts-only report. */
export function buildExamsCensus(input: ExamsCensusInput, index: LegacyCurriculumIdIndex = EMPTY_LEGACY_CURRICULUM_INDEX): ExamsCensusReport {
  const examsByType: Record<CanonicalExamType | "unknown", number> = {
    genel_deneme: 0,
    gy_brans: 0,
    gk_brans: 0,
    konu_denemesi: 0,
    unknown: 0,
  };
  let examsTotal = 0;
  for (const row of input.examTypes) {
    const count = nonNegInt(row.count, "exam type count");
    examsTotal += count;
    if (CANONICAL_EXAM_TYPE_SET.has(row.type)) {
      examsByType[row.type as CanonicalExamType] += count;
    } else {
      examsByType.unknown += count;
    }
  }

  const subjects = aggregateReferences(input.subjects, index.subjectIds, "subject");
  const topics = aggregateReferences(input.topics, index.topicIds, "topic");
  const s = input.userStreamStats;
  const users: ExamsUserStreamStats = {
    totalUsers: nonNegInt(s.totalUsers, "totalUsers"),
    usersWithExams: nonNegInt(s.usersWithExams, "usersWithExams"),
    usersWithStreamRow: nonNegInt(s.usersWithStreamRow, "usersWithStreamRow"),
    usersWithoutStreamRow: nonNegInt(s.usersWithoutStreamRow, "usersWithoutStreamRow"),
    usersWithStreamAndNoExams: nonNegInt(s.usersWithStreamAndNoExams, "usersWithStreamAndNoExams"),
    usersWithStreamAndExams: nonNegInt(s.usersWithStreamAndExams, "usersWithStreamAndExams"),
    maxExamsPerUser: nonNegInt(s.maxExamsPerUser, "maxExamsPerUser"),
    maxSubjectResultsPerExam: nonNegInt(s.maxSubjectResultsPerExam, "maxSubjectResultsPerExam"),
    maxTopicResultsPerExam: nonNegInt(s.maxTopicResultsPerExam, "maxTopicResultsPerExam"),
  };

  const unmappedSubjectRows = subjects.byMappingStatus.UNMAPPED;
  const unmappedTopicRows = topics.byMappingStatus.UNMAPPED;
  const unknownExamTypeRows = examsByType.unknown;

  return {
    census: "w9-exams-historical-census",
    reportVersion: 1,
    transaction: "REPEATABLE READ READ ONLY",
    curriculumMapSource: index.source,
    examsTotal,
    examsByType,
    subjects,
    topics,
    users,
    strict: {
      wouldFail: unmappedSubjectRows > 0 || unmappedTopicRows > 0 || unknownExamTypeRows > 0,
      unmappedSubjectRows,
      unmappedTopicRows,
      unknownExamTypeRows,
    },
  };
}

/** `--strict` turns a census with any unmapped reference or unknown exam type into a non-zero exit. */
export function censusExitCode(report: ExamsCensusReport, strict: boolean): 0 | 1 {
  return strict && report.strict.wouldFail ? 1 : 0;
}

/** Serializes the census report; refuses (throws) if any UUID-shaped string would be printed. */
export function formatExamsCensusReport(report: ExamsCensusReport): string {
  const text = JSON.stringify(report, null, 2);
  if (UUID_ANYWHERE_RE.test(text)) throw new Error("census report refused: it would print an identifier");
  return text;
}
