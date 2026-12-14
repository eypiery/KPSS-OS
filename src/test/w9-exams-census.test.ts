/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N", §2.2 D-W9-13) — the read-only Exams historical census:
 *  - exams per `type`, subject/topic ids by mapping status (`MAPPED` / `UNMAPPED`), observed local maxima
 *    (`maxExamsPerUser`, `maxSubjectResultsPerExam`, `maxTopicResultsPerExam`), users without an `exams_stream` row,
 *    users with an `exams_stream` row and no exams;
 *  - census golden on W9-L's seed (`w9-legacy-seed.v1.json`) through the REAL `PUT /v1/exams/import` and
 *    `DELETE /v1/exams/:id` routes (always runs on embedded PGlite, and also on PostgreSQL 17 when live lane is set);
 *  - one `REPEATABLE READ READ ONLY` snapshot (writes rejected with `25006`), and no learner id, exam id, subject id,
 *    topic id or row value ever printed.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CURRICULUM_SNAPSHOT_FORMAT,
  EMPTY_LEGACY_CURRICULUM_INDEX,
  KPSS_V1_CURRICULUM_VERSION_ID,
  buildExamsCensus,
  buildLegacyCurriculumIndexFromDbRows,
  censusExitCode,
  classifyLegacyReference,
  formatExamsCensusReport,
  parseCurriculumSnapshotJson,
  type ExamsCensusReport,
} from "@/lib/migration/assessment/exams-census";
import { CENSUS_USAGE, runCensusCli } from "../../scripts/assessment/exams-census";
import { readExamsCensus, withReadOnlySnapshot } from "../../scripts/assessment/lib/exams-census-sql";
import {
  W9B_SEED_PATH,
  W9_EXAMS_LIVE_PG_URL,
  W9_LIVE_PG_REQUIRED,
  createExamsScratchDatabase,
  createW9BPgliteDatabase,
  readW9BJson,
  startW9BHarness,
  type ExamsScratchDatabase,
  type W9BHarness,
} from "../../services/exams-api/src/__tests__/support/w9-live-pg-lane";

interface W9SeedFile {
  readonly users: Array<{
    readonly userId: string;
    readonly label: string;
    readonly import: { exams: unknown[]; examSubjectResults: unknown[]; examTopicResults: unknown[] } | null;
  }>;
  readonly deletions: Array<{ readonly userId: string; readonly examId: string }>;
}

const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function scratchDbUrl(db: ExamsScratchDatabase): string {
  const u = new URL(W9_EXAMS_LIVE_PG_URL!);
  u.pathname = `/${db.name}`;
  return u.toString();
}

async function seedW9LOnly(h: W9BHarness, seed: W9SeedFile): Promise<void> {
  for (const u of seed.users) {
    if (u.import === null) continue;
    const res = await h.send("PUT", "/v1/exams/import", `user:${u.userId}`, u.import);
    if (res.status !== 200) throw new Error(`w9-n: import for ${u.userId} failed (${res.status})`);
  }
  for (const d of seed.deletions) {
    const res = await h.send("DELETE", `/v1/exams/${d.examId}`, `user:${d.userId}`);
    if (res.status !== 200) throw new Error(`w9-n: delete ${d.examId} failed (${res.status})`);
  }
}

/** Expected census golden on W9-L's seed (`w9-legacy-seed.v1.json`) without a curriculum mapping. */
const L_SEED_CENSUS_GOLDEN: ExamsCensusReport = {
  census: "w9-exams-historical-census",
  reportVersion: 1,
  transaction: "REPEATABLE READ READ ONLY",
  curriculumMapSource: "NONE",
  examsTotal: 12,
  examsByType: {
    genel_deneme: 7,
    gy_brans: 2,
    gk_brans: 1,
    konu_denemesi: 2,
    unknown: 0,
  },
  subjects: {
    rows: 37,
    distinctIds: 5,
    byMappingStatus: { MAPPED: 0, UNMAPPED: 37 },
    distinctByMappingStatus: { MAPPED: 0, UNMAPPED: 5 },
    unmappedShapes: { canonicalUuid: 37, nonCanonicalUuid: 0, nonUuid: 0 },
  },
  topics: {
    rows: 5,
    distinctIds: 5,
    byMappingStatus: { MAPPED: 0, UNMAPPED: 5 },
    distinctByMappingStatus: { MAPPED: 0, UNMAPPED: 5 },
    unmappedShapes: { canonicalUuid: 5, nonCanonicalUuid: 0, nonUuid: 0 },
  },
  users: {
    totalUsers: 3,
    usersWithExams: 2,
    usersWithStreamRow: 3,
    usersWithoutStreamRow: 0,
    usersWithStreamAndNoExams: 1,
    usersWithStreamAndExams: 2,
    maxExamsPerUser: 7,
    maxSubjectResultsPerExam: 5,
    maxTopicResultsPerExam: 2,
  },
  strict: {
    wouldFail: true,
    unmappedSubjectRows: 37,
    unmappedTopicRows: 5,
    unknownExamTypeRows: 0,
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// pure rules + W9-L seed golden (always run)
// ---------------------------------------------------------------------------------------------------------------------

describe("W9-N exams historical census — classification and snapshot rules (pure)", () => {
  it("classifies mapped, unmapped canonical UUID, non-canonical UUID and non-UUID references", () => {
    const mappedId = "9b000000-0000-4000-8000-000000000001";
    const mappedSet = new Set([mappedId]);
    expect(classifyLegacyReference(mappedId, mappedSet)).toEqual({ status: "MAPPED", shape: "mapped" });
    expect(classifyLegacyReference(mappedId.toUpperCase(), mappedSet)).toEqual({ status: "UNMAPPED", shape: "nonCanonicalUuid" });
    expect(classifyLegacyReference("9b000000-0000-4000-8000-000000000099", mappedSet)).toEqual({
      status: "UNMAPPED",
      shape: "canonicalUuid",
    });
    expect(classifyLegacyReference("turkce", mappedSet)).toEqual({ status: "UNMAPPED", shape: "nonUuid" });
    expect(classifyLegacyReference("", mappedSet)).toEqual({ status: "UNMAPPED", shape: "nonUuid" });
  });

  it("parses kpss-core-curriculum-snapshot/v1 fail-closed and excludes unresolved nodes", () => {
    const snap = parseCurriculumSnapshotJson(
      JSON.stringify({
        format: CURRICULUM_SNAPSHOT_FORMAT,
        curriculumVersionMarker: "1.0",
        source: "core-local",
        subjects: [
          {
            legacySubjectId: "9B000000-0000-4000-8000-000000000001",
            key: "turkce",
            topics: [
              { legacyTopicId: "9c000000-0000-4000-8000-000000000001", key: "sozcukte-anlam" },
              { legacyTopicId: "9c000000-0000-4000-8000-000000000002", key: null },
            ],
          },
          {
            legacySubjectId: "9b000000-0000-4000-8000-000000000002",
            key: null,
            topics: [{ legacyTopicId: "9c000000-0000-4000-8000-000000000003", key: "x" }],
          },
        ],
      }),
    );
    expect(snap.source).toBe("SNAPSHOT");
    expect([...snap.subjectIds]).toEqual(["9b000000-0000-4000-8000-000000000001"]);
    expect([...snap.topicIds]).toEqual(["9c000000-0000-4000-8000-000000000001"]);

    expect(() => parseCurriculumSnapshotJson("not json")).toThrow(/not valid JSON/);
    expect(() => parseCurriculumSnapshotJson('{"format":"wrong","subjects":[]}')).toThrow(/format/);
    expect(() =>
      parseCurriculumSnapshotJson(
        JSON.stringify({
          format: CURRICULUM_SNAPSHOT_FORMAT,
          subjects: [
            { legacySubjectId: "9b000000-0000-4000-8000-000000000001", key: "a", topics: [] },
            { legacySubjectId: "9b000000-0000-4000-8000-000000000001", key: "b", topics: [] },
          ],
        }),
      ),
    ).toThrow(/duplicate legacySubjectId/);
  });

  it("aggregates exam types (including unknown), mapping statuses, maxima and user/stream counts; --strict gates on unmapped or unknown", () => {
    const idx = buildLegacyCurriculumIndexFromDbRows({
      subjects: ["9b000000-0000-4000-8000-000000000001"],
      topics: ["9c000000-0000-4000-8000-000000000001"],
    });
    const clean = buildExamsCensus(
      {
        examTypes: [{ type: "genel_deneme", count: 3 }],
        subjects: [{ id: "9b000000-0000-4000-8000-000000000001", count: 3 }],
        topics: [{ id: "9c000000-0000-4000-8000-000000000001", count: 2 }],
        userStreamStats: {
          totalUsers: 2,
          usersWithExams: 1,
          usersWithStreamRow: 2,
          usersWithoutStreamRow: 0,
          usersWithStreamAndNoExams: 1,
          usersWithStreamAndExams: 1,
          maxExamsPerUser: 3,
          maxSubjectResultsPerExam: 1,
          maxTopicResultsPerExam: 2,
        },
      },
      idx,
    );
    expect(clean.strict).toEqual({ wouldFail: false, unmappedSubjectRows: 0, unmappedTopicRows: 0, unknownExamTypeRows: 0 });
    expect(censusExitCode(clean, true)).toBe(0);

    const dirty = buildExamsCensus(
      {
        examTypes: [
          { type: "genel_deneme", count: 1 },
          { type: "custom_legacy", count: 2 },
        ],
        subjects: [
          { id: "9b000000-0000-4000-8000-000000000001", count: 1 },
          { id: "turkce", count: 2 },
        ],
        topics: [{ id: "9C000000-0000-4000-8000-000000000001", count: 1 }],
        userStreamStats: {
          totalUsers: 1,
          usersWithExams: 1,
          usersWithStreamRow: 0,
          usersWithoutStreamRow: 1,
          usersWithStreamAndNoExams: 0,
          usersWithStreamAndExams: 0,
          maxExamsPerUser: 3,
          maxSubjectResultsPerExam: 3,
          maxTopicResultsPerExam: 1,
        },
      },
      idx,
    );
    expect(dirty.examsByType.unknown).toBe(2);
    expect(dirty.subjects.unmappedShapes).toEqual({ canonicalUuid: 0, nonCanonicalUuid: 0, nonUuid: 2 });
    expect(dirty.topics.unmappedShapes).toEqual({ canonicalUuid: 0, nonCanonicalUuid: 1, nonUuid: 0 });
    expect(dirty.strict).toEqual({ wouldFail: true, unmappedSubjectRows: 2, unmappedTopicRows: 1, unknownExamTypeRows: 2 });
    expect(censusExitCode(dirty, false)).toBe(0);
    expect(censusExitCode(dirty, true)).toBe(1);

    expect(() => formatExamsCensusReport({ ...clean, census: randomUUID() } as never)).toThrow(/identifier/);
    expect(UUID_ANYWHERE.test(formatExamsCensusReport(clean))).toBe(false);
  });

  it("refuses a non-local URL and bad arguments before connecting", async () => {
    const remote = await runCensusCli(["--exams-db-url", "postgres://u:secret@exams.example.com:5432/e"]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("secret");
    expect((await runCensusCli([])).exitCode).toBe(2);
    expect(
      (
        await runCensusCli([
          "--exams-db-url",
          "postgres://u:p@127.0.0.1:1/e",
          "--curriculum-snapshot",
          "/tmp/a.json",
          "--curriculum-db-url",
          "postgres://u:p@127.0.0.1:1/c",
        ])
      ).exitCode,
    ).toBe(2);
    expect((await runCensusCli(["--exams-db-url", "postgres://u:p@127.0.0.1:1/e", "--curriculum-version-id", "not-a-uuid"])).exitCode).toBe(2);
    expect((await runCensusCli(["--bogus"])).exitCode).toBe(2);
    expect(CENSUS_USAGE).toContain("exams_stream");
    expect(KPSS_V1_CURRICULUM_VERSION_ID).toBe("eca4be84-ec50-3637-b097-af5146bcec10");
  });

  it("census golden on W9-L's seed (embedded PGlite via real PUT /v1/exams/import + DELETE)", async () => {
    const seed = readW9BJson<W9SeedFile>(W9B_SEED_PATH);
    const db = await createW9BPgliteDatabase();
    const h = await startW9BHarness(
      db.sql,
      seed.users.map((u) => u.userId),
    );
    try {
      await seedW9LOnly(h, seed);
      const input = await readExamsCensus(db.sql);
      const report = buildExamsCensus(input, EMPTY_LEGACY_CURRICULUM_INDEX);
      expect(report).toEqual(L_SEED_CENSUS_GOLDEN);

      // With a curriculum snapshot mapping 3 of the 5 subjects and 2 of the 5 topics
      const snap = parseCurriculumSnapshotJson(
        JSON.stringify({
          format: CURRICULUM_SNAPSHOT_FORMAT,
          curriculumVersionMarker: "1.0",
          source: "core-local",
          subjects: [
            {
              legacySubjectId: "9b000000-0000-4000-8000-000000000001",
              key: "turkce",
              topics: [{ legacyTopicId: "9c000000-0000-4000-8000-000000000001", key: "sozcukte-anlam" }],
            },
            {
              legacySubjectId: "9b000000-0000-4000-8000-000000000002",
              key: "matematik",
              topics: [{ legacyTopicId: "9c000000-0000-4000-8000-000000000003", key: "temel-kavramlar" }],
            },
            {
              legacySubjectId: "9b000000-0000-4000-8000-000000000003",
              key: "tarih",
              topics: [],
            },
          ],
        }),
      );
      const mapped = buildExamsCensus(input, snap);
      expect(mapped.curriculumMapSource).toBe("SNAPSHOT");
      expect(mapped.subjects).toEqual({
        rows: 37,
        distinctIds: 5,
        byMappingStatus: { MAPPED: 26, UNMAPPED: 11 },
        distinctByMappingStatus: { MAPPED: 3, UNMAPPED: 2 },
        unmappedShapes: { canonicalUuid: 11, nonCanonicalUuid: 0, nonUuid: 0 },
      });
      expect(mapped.topics).toEqual({
        rows: 5,
        distinctIds: 5,
        byMappingStatus: { MAPPED: 2, UNMAPPED: 3 },
        distinctByMappingStatus: { MAPPED: 2, UNMAPPED: 3 },
        unmappedShapes: { canonicalUuid: 3, nonCanonicalUuid: 0, nonUuid: 0 },
      });
      const text = formatExamsCensusReport(mapped);
      expect(UUID_ANYWHERE.test(text)).toBe(false);
    } finally {
      await h.close();
      await db.close();
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------------------------------------------------
// PostgreSQL 17
// ---------------------------------------------------------------------------------------------------------------------

describe.skipIf(!W9_LIVE_PG_REQUIRED)("W9-N exams historical census — PostgreSQL 17", () => {
  let lDb: ExamsScratchDatabase;
  let edgeDb: ExamsScratchDatabase;
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "w9n-census-"));

  beforeAll(async () => {
    lDb = await createExamsScratchDatabase("w9n_census_l", 4);
    edgeDb = await createExamsScratchDatabase("w9n_census_edge", 2);
  }, 120_000);

  afterAll(async () => {
    await Promise.allSettled([lDb?.drop(), edgeDb?.drop()]);
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it("W9-L's seed via real routes on PG17 produces the exact census golden; prints no id", async () => {
    const seed = readW9BJson<W9SeedFile>(W9B_SEED_PATH);
    const h = await startW9BHarness(
      lDb.sql,
      seed.users.map((u) => u.userId),
    );
    try {
      await seedW9LOnly(h, seed);
    } finally {
      await h.close();
    }
    const outFile = path.join(outDir, "l-seed-census.json");
    const run = await runCensusCli(["--exams-db-url", scratchDbUrl(lDb), "--out", outFile]);
    expect(run.exitCode, run.output).toBe(0);
    expect(JSON.parse(run.output)).toEqual(L_SEED_CENSUS_GOLDEN);
    expect(JSON.parse(fs.readFileSync(outFile, "utf8"))).toEqual(L_SEED_CENSUS_GOLDEN);
    for (const u of seed.users) expect(run.output.toLowerCase()).not.toContain(u.userId.toLowerCase());
    expect(UUID_ANYWHERE.test(run.output)).toBe(false);

    const strict = await runCensusCli(["--exams-db-url", scratchDbUrl(lDb), "--strict"]);
    expect(strict.exitCode).toBe(1);
  }, 120_000);

  it("counts users without an exams_stream row, users with a stream row and no exams, unknown exam type, and --curriculum-snapshot", async () => {
    const sql = edgeDb.sql;
    const uStreamOnly = randomUUID();
    const uNoStream = randomUUID();
    const uBoth = randomUUID();
    const subMapped = randomUUID();
    const subUnmapped = randomUUID();
    const topMapped = randomUUID();
    const topNonUuid = "legacy-topic-key";

    // uStreamOnly: stream row, 0 exams
    await sql`INSERT INTO exams_stream (user_id, last_sequence) VALUES (${uStreamOnly}::uuid, 3)`;

    // uNoStream: 2 exams, NO exams_stream row
    const [e1] = await sql<{ id: string }[]>`
      INSERT INTO exams (user_id, date, name, type, total_questions)
      VALUES (${uNoStream}::uuid, '2026-07-01', 'Exam 1', 'genel_deneme', 120) RETURNING id::text`;
    const [e2] = await sql<{ id: string }[]>`
      INSERT INTO exams (user_id, date, name, type, total_questions)
      VALUES (${uNoStream}::uuid, '2026-07-02', 'Exam 2', 'legacy_weird_type', 20) RETURNING id::text`;

    // uBoth: 1 exam AND stream row
    await sql`INSERT INTO exams_stream (user_id, last_sequence) VALUES (${uBoth}::uuid, 1)`;
    const [e3] = await sql<{ id: string }[]>`
      INSERT INTO exams (user_id, date, name, type, total_questions)
      VALUES (${uBoth}::uuid, '2026-07-03', 'Exam 3', 'gk_brans', 60) RETURNING id::text`;

    await sql`
      INSERT INTO exam_subject_results (user_id, exam_id, subject_id, correct, wrong, blank, net) VALUES
        (${uNoStream}::uuid, ${e1.id}::uuid, ${subMapped}, 10, 0, 0, 10.00),
        (${uNoStream}::uuid, ${e1.id}::uuid, ${subUnmapped}, 5, 0, 0, 5.00),
        (${uNoStream}::uuid, ${e2.id}::uuid, ${subMapped.toUpperCase()}, 4, 0, 0, 4.00),
        (${uBoth}::uuid, ${e3.id}::uuid, ${subMapped}, 12, 0, 0, 12.00)`;
    await sql`
      INSERT INTO exam_topic_results (user_id, exam_id, topic_id, correct_count, wrong_count, blank_count) VALUES
        (${uNoStream}::uuid, ${e1.id}::uuid, ${topMapped}, 3, 1, 0),
        (${uBoth}::uuid, ${e3.id}::uuid, ${topNonUuid}, 2, 0, 1)`;

    const snapFile = path.join(outDir, "snap.json");
    fs.writeFileSync(
      snapFile,
      JSON.stringify({
        format: CURRICULUM_SNAPSHOT_FORMAT,
        curriculumVersionMarker: "1.0",
        source: "core-local",
        subjects: [
          {
            legacySubjectId: subMapped,
            key: "turkce",
            topics: [{ legacyTopicId: topMapped, key: "sozcukte-anlam" }],
          },
        ],
      }),
    );

    const run = await runCensusCli(["--exams-db-url", scratchDbUrl(edgeDb), "--curriculum-snapshot", snapFile]);
    expect(run.exitCode, run.output).toBe(0);
    expect(JSON.parse(run.output)).toEqual({
      census: "w9-exams-historical-census",
      reportVersion: 1,
      transaction: "REPEATABLE READ READ ONLY",
      curriculumMapSource: "SNAPSHOT",
      examsTotal: 3,
      examsByType: { genel_deneme: 1, gy_brans: 0, gk_brans: 1, konu_denemesi: 0, unknown: 1 },
      subjects: {
        rows: 4,
        distinctIds: 3,
        byMappingStatus: { MAPPED: 2, UNMAPPED: 2 },
        distinctByMappingStatus: { MAPPED: 1, UNMAPPED: 2 },
        unmappedShapes: { canonicalUuid: 1, nonCanonicalUuid: 1, nonUuid: 0 },
      },
      topics: {
        rows: 2,
        distinctIds: 2,
        byMappingStatus: { MAPPED: 1, UNMAPPED: 1 },
        distinctByMappingStatus: { MAPPED: 1, UNMAPPED: 1 },
        unmappedShapes: { canonicalUuid: 0, nonCanonicalUuid: 0, nonUuid: 1 },
      },
      users: {
        totalUsers: 3,
        usersWithExams: 2,
        usersWithStreamRow: 2,
        usersWithoutStreamRow: 1,
        usersWithStreamAndNoExams: 1,
        usersWithStreamAndExams: 1,
        maxExamsPerUser: 2,
        maxSubjectResultsPerExam: 2,
        maxTopicResultsPerExam: 1,
      },
      strict: {
        wouldFail: true,
        unmappedSubjectRows: 2,
        unmappedTopicRows: 1,
        unknownExamTypeRows: 1,
      },
    });
    for (const v of [uStreamOnly, uNoStream, uBoth, subMapped, subUnmapped, topMapped, topNonUuid]) {
      expect(run.output.toLowerCase()).not.toContain(v.toLowerCase());
    }
    expect(UUID_ANYWHERE.test(run.output)).toBe(false);
  }, 60_000);

  it("reads in one REPEATABLE READ READ ONLY transaction: writes are rejected", async () => {
    const settings = await withReadOnlySnapshot(edgeDb.sql, async (tx) => {
      const [row] = await tx<{ iso: string; ro: string }[]>`
        SELECT current_setting('transaction_isolation') AS iso, current_setting('transaction_read_only') AS ro`;
      return row;
    });
    expect(settings).toEqual({ iso: "repeatable read", ro: "on" });
    await expect(
      withReadOnlySnapshot(edgeDb.sql, async (tx) =>
        tx`INSERT INTO exams_stream (user_id, last_sequence) VALUES (${randomUUID()}::uuid, 1)`),
    ).rejects.toMatchObject({ code: "25006" });
  }, 60_000);
});
