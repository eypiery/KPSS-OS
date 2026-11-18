/**
 * W7-K — the TypeScript half of the independent recomputation check (WAVE7_EXECUTION_BRIEF §4 W7-K).
 *
 * The Java `LearningParityIndependentGoldenTest` holds `ExpectedLearningState` (the reconciler's legacy side) to
 * `services/spring-platform/platform-learning/src/test/resources/w7k/independent-recomputation.golden.json`. Here the
 * same legacy pages are recomputed through the D1 / D2 TypeScript mirrors with the fan-in read independently from
 * W7-D2's fixture (a) file by repo-relative path; every checksum, digest, GLK row with contributors, concept-progress
 * row, SR merge and due set must equal the Java output. `expected-learning-state.ts` derives no id (W4-C fence): the
 * curriculum topic ids are an input, built here (test-only) from the KE name-based identity `keNameUuidFromBytes` over the
 * curriculum registry's documented name, independently of the Java output. Also: the W7-N-style placement grep over
 * `expected-learning-state.ts` is clean.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GetLearningBaselineResponse } from "@kpss/contracts";
import { keNameUuidFromBytes } from "@/lib/knowledge-engine/content-hash";
import {
  datasetChecksum,
  expectedLearningState,
  syntheticMappingResolver,
  type SyntheticMappingDocument,
} from "@/lib/migration/learning/expected-learning-state";

const ROOT = path.resolve(__dirname, "../..");
const LRN_RES = path.join(ROOT, "services/spring-platform/platform-learning/src/test/resources");
const read = (p: string) => readFileSync(p, "utf8");

const pages = JSON.parse(read(path.join(LRN_RES, "w7k/legacy-pages.json"))) as GetLearningBaselineResponse;
const golden = JSON.parse(read(path.join(LRN_RES, "w7k/independent-recomputation.golden.json"))) as {
  mappingId: string;
  today: string;
  learners: Array<Record<string, unknown> & { userId: string; datasetChecksums: Record<string, string> }>;
};
const fixture = JSON.parse(read(path.join(LRN_RES, "w7d2/synthetic-mapping/ready/mapping.json"))) as SyntheticMappingDocument;
/** `CurriculumIdentity.versionId("1.0")` = `BaselineTarget.KPSS_V1.curriculumVersionId()`. */
const CURRICULUM_VERSION_ID = "eca4be84-ec50-3637-b097-af5146bcec10";
/**
 * The caller-supplied curriculum topic ids of fixture (a) (`CurriculumIdentity.topicId(version, subject, topic)`), built in
 * the test only: the production recomputation never derives an id (W4-C fence).
 */
const curriculumTopicIds = (doc: SyntheticMappingDocument): Map<string, string> =>
  new Map(
    doc.topics.map((t) => [
      t.topicKey,
      keNameUuidFromBytes(`kpss-os:curriculum-registry:v1:version:${doc.curriculumVersion}:subject:${t.subjectKey}:topic:${t.topicKey}`),
    ]),
  );
const TOPIC_IDS = curriculumTopicIds(fixture);

describe("W7-K independent Learning reconciliation recomputation", () => {
  it("the curriculum topic ids are an input: the version id matches the KE identity, and a missing topic id is refused", () => {
    expect(keNameUuidFromBytes("kpss-os:curriculum-registry:v1:version:1.0")).toBe(CURRICULUM_VERSION_ID);
    const resolver = syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, TOPIC_IDS);
    const first = fixture.topics[0]!;
    expect(resolver.curriculumTopicId(first.topicKey)).toBe(TOPIC_IDS.get(first.topicKey));
    expect(resolver.curriculumTopicId("no-such-topic-key")).toBeNull();
    const partial = new Map(TOPIC_IDS);
    partial.delete(first.topicKey);
    expect(() => syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, partial)).toThrow(/no caller-supplied curriculum topic id/);
    expect(() => syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, new Map())).toThrow(/no caller-supplied curriculum topic id/);
  });

  it("recomputes the Java golden exactly from the same legacy pages and the fixture (a) fan-in", () => {
    expect(fixture.mappingId).toBe(golden.mappingId);
    const resolver = syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, TOPIC_IDS);
    const actual = expectedLearningState(pages.learners, resolver, fixture.mappingId, golden.today);
    expect(actual).toEqual(golden);
  });

  it("every per-user dataset checksum equals the Java report, learner by learner", () => {
    const resolver = syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, TOPIC_IDS);
    const actual = expectedLearningState(pages.learners, resolver, fixture.mappingId, golden.today) as {
      learners: Array<{ userId: string; datasetChecksums: Record<string, string> }>;
    };
    expect(actual.learners.map((l) => l.userId)).toEqual(golden.learners.map((l) => l.userId));
    actual.learners.forEach((l, i) => expect(l.datasetChecksums).toEqual(golden.learners[i]!.datasetChecksums));
    // an empty dataset hashes the canonical empty object
    expect(datasetChecksum(new Map())).toBe(golden.learners[2]!.datasetChecksums.study_session);
  });

  it("a one-character drift in any legacy column changes that learner's checksum (the check bites)", () => {
    const resolver = syntheticMappingResolver(fixture, CURRICULUM_VERSION_ID, TOPIC_IDS);
    const drifted = structuredClone(pages);
    drifted.learners[0]!.srItems[0]!.nextReviewDate = "2026-11-02";
    const actual = expectedLearningState(drifted.learners, resolver, fixture.mappingId, golden.today) as {
      learners: Array<{ datasetChecksums: Record<string, string> }>;
    };
    expect(actual.learners[0]!.datasetChecksums.sr_item).not.toBe(golden.learners[0]!.datasetChecksums.sr_item);
    expect(actual.learners[0]!.datasetChecksums.study_session).toBe(golden.learners[0]!.datasetChecksums.study_session);
  });

  it("expected-learning-state.ts holds no Progress SQL text and no .from(<dataset>) call (W7-N placement grep)", () => {
    const source = read(path.join(ROOT, "src/lib/migration/learning/expected-learning-state.ts"));
    const tables = "user_topic_progress|wrong_answers|sr_items|sr_reviews|study_sessions|domain_outbox|learning_fact_stream";
    expect(source).not.toMatch(new RegExp(`\\b(?:DELETE\\s+FROM|FROM|INTO)\\s+["'\`]?(?:${tables})\\b`, "i"));
    expect(source).not.toMatch(/\.from\(\s*(?:studySessions|srItems|srReviews|wrongAnswers|topicProgress|userTopicProgress)\b/);
    expect(source).not.toMatch(/process\.env|from\s+["'](?:postgres|pg|drizzle-orm)/);
  });

  it("expected-learning-state.ts derives no id: no name-based UUID code, no md5/sha1, no identity namespace (W4-C fence)", () => {
    const source = read(path.join(ROOT, "src/lib/migration/learning/expected-learning-state.ts"));
    expect(source).not.toMatch(/nameUUIDFromBytes|NameUuid|md5|sha1|createHash|from\s+["']uuid["']/i);
    expect(source).not.toMatch(/0x30|0x50|0x0f|0x3f/i);
    expect(source).not.toMatch(/kpss-os:(?:curriculum-registry|preparation)|baseline:user:/i);
  });
});

describe("W7-K run-parity launcher (scripts/learning/run-parity.ts)", () => {
  const base = [
    "--baseline-url", "http://127.0.0.1:8085",
    "--learning-jdbc-url", "jdbc:postgresql://127.0.0.1:54371/kpss_platform", "--learning-user", "kpss_learning_app",
    "--curriculum-jdbc-url", "jdbc:postgresql://localhost:54371/kpss_platform", "--curriculum-user", "kpss_curriculum_registry_app",
    "--consumer", "learning-shadow", "--out", "report.json",
  ];

  it("refuses non-local URLs, unknown arguments and half a KE pair before spawning anything", async () => {
    const { parseLearningParityArgs, runLearningParity, EXIT_REFUSED } = await import("../../scripts/learning/run-parity");
    expect(() => parseLearningParityArgs([...base.slice(0, 1), "http://progress.example.com", ...base.slice(2)])).toThrow(/non-loopback/);
    expect(() => parseLearningParityArgs([...base, "--ke-user", "k"])).toThrow(/go together/);
    expect(() => parseLearningParityArgs([...base, "--bogus"])).toThrow(/unknown argument/);
    const nonLocalJdbc = [...base];
    nonLocalJdbc[3] = "jdbc:postgresql://db.example.com:5432/x";
    expect((await runLearningParity(nonLocalJdbc, {})).code).toBe(EXIT_REFUSED);
  });

  it("a missing recorded classpath is a FAILURE (exit 3), never a skip (T17)", async () => {
    const { runLearningParity, EXIT_FAILED } = await import("../../scripts/learning/run-parity");
    const run = await runLearningParity([...base, "--classpath-file", path.join(ROOT, "no-such-dir/classpath.txt")], {});
    expect(run.code).toBe(EXIT_FAILED);
    expect(run.stderr).toMatch(/no recorded classpath/);
  });

  it("always passes --enable and forwards only the documented arguments", async () => {
    const { learningParityCliArgs, parseLearningParityArgs } = await import("../../scripts/learning/run-parity");
    const args = learningParityCliArgs(parseLearningParityArgs([...base, "--record", "--test-profile", "--page-size", "5"]));
    expect(args[0]).toBe("--enable");
    expect(args).toContain("--record");
    expect(args).toContain("--test-profile");
    expect(args.join(" ")).toContain("--page-size 5");
    expect(args.join(" ")).not.toContain("--classpath-file");
  });
});
