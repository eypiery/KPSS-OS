/**
 * W6-P — delivery-ready reconciliation (WAVE6_EXECUTION_BRIEF §4 "W6-P" Tests): every injected drift (missing, extra,
 * draft, artifact hash, version hash, dangling entry, forbidden key, raw assessment body with `correct_answer`, wrong
 * `deliveryHash`, public `learner_question`, …) is detected WITH ITS KEY NAMED; a clean synthetic set is CLEAN.
 *
 * Fixtures are synthetic: owner responses come from the W6-C goldens (knowledge-engine.get-content-version-delivery.v1,
 * question-bank.get-learner-question-artifact.v1), envelopes from the KE / QB event goldens with their payloads
 * re-pointed. Generations are written with W6-A's `writeGeneration` into a temp root (never the baked one).
 */

import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keCanonicalJson, rebuildQuestionBankPublishedQuestionBody } from "@kpss/contracts";
import { artifactKeyOf, sha256HexOfText } from "../delivery/artifact-key.js";
import { switchPointer, writeGeneration, type GenerationEntryInput } from "../delivery/generation-writer.js";
import { generationDir } from "../delivery/pointer.js";
import {
  DELIVERY_PARITY_FINDING_CODES,
  TRACKING_RESOLVED_AT_MATERIALIZATION,
  formatDeliveryParityReport,
  readDeliveryReadySet,
  reconcileDelivery,
  type DeliveryParityReport,
} from "../parity/delivery-parity.js";
import { buildPublishedSet, readPublishedSet, type BackboneEnvelopeRow } from "../parity/published-set-reader.js";
import keDeliveryGolden from "../../../../contracts/conformance/knowledge-engine.get-content-version-delivery.v1.golden.json";
import keEventGolden from "../../../../contracts/conformance/knowledge-engine.content-version-published.v1.golden.json";
import qbArtifactGolden from "../../../../contracts/conformance/question-bank.get-learner-question-artifact.v1.golden.json";
import qbEventGolden from "../../../../contracts/conformance/question-bank.question-version-published.v1.golden.json";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- synthetic fixtures are mutated freely; the code under test validates them
type Json = Record<string, any>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sha = (text: string) => sha256HexOfText(text);

const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic owner responses
// ---------------------------------------------------------------------------------------------------------------------

function keVector(name: string): Json {
  const v = (keDeliveryGolden.vectors as Json[]).find((x) => x.name === name);
  if (!v) throw new Error(`no KE delivery golden ${name}`);
  return clone(v.response);
}

const CONCEPT = keVector("concept-verbatim"); // seq 1, MIGRATION_BASELINE
const DEFINITION = keVector("block-definition-verbatim-body"); // block b0001 seq 1
const ASSESSMENT = keVector("block-assessment-learner-projection-no-edges"); // block ab001 seq 2

/** Re-hashes a KE response after editing its deliveryBody (keeps the response self-consistent). */
function withDeliveryHash(r: Json): Json {
  return { ...r, deliveryHash: sha(keCanonicalJson(r.deliveryBody)) };
}

const PAGE_CV = "00000000-0000-4000-8000-000000600031";
const PAGE_ARTIFACT = "00000000-0000-4000-8000-0000000e0031";
function pageResponse(blocks: { blockId: string; blockVersion: string; resolutionMode: string; contentVersionId: string }[]): Json {
  const resolved = blocks.map((b, i) => ({ ...b, position: i }));
  return withDeliveryHash({
    contentVersionId: PAGE_CV,
    artifactKind: "page",
    artifactId: PAGE_ARTIFACT,
    publishSequence: 1,
    contentHash: sha("synthetic page body w6p"),
    deliveryProjectionVersion: "ke-delivery-v1",
    deliveryBody: { blocks: resolved },
    resolvedBlocks: clone(resolved),
  });
}
const PAGE = pageResponse([{ blockId: DEFINITION.artifactId, blockVersion: "1.0.0", resolutionMode: "tracking", contentVersionId: DEFINITION.contentVersionId }]);

const QUESTION = clone((qbArtifactGolden.vectors as Json[])[0]!.response);

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic envelopes
// ---------------------------------------------------------------------------------------------------------------------

let eventCounter = 0;
function nextEventId(): string {
  eventCounter++;
  return `00000000-0000-4000-8000-${(0xe60000000000 + eventCounter).toString(16).padStart(12, "0")}`;
}

function keEnvelope(r: Json, overrides: { contentHash?: string } = {}): Json {
  const e = clone((keEventGolden.vectors as Json[])[0]!.event);
  const versioned = r.artifactKind === "fact_node" || r.artifactKind === "block";
  const baseline = r.publishSequence === 1;
  e.eventId = nextEventId();
  e.payload = {
    ...e.payload,
    contentVersionId: r.contentVersionId,
    artifactKind: r.artifactKind,
    artifactId: r.artifactId,
    publishSequence: r.publishSequence,
    legacySemver: versioned ? (r.artifactKind === "block" && r.deliveryBody?.body?.version ? r.deliveryBody.body.version : "1.0.0") : null,
    contentHash: overrides.contentHash ?? r.contentHash,
    origin: baseline ? "MIGRATION_BASELINE" : "LEGACY_SHADOW",
    publishedAtSource: baseline ? "MIGRATION_TIME" : "LEGACY_FACT",
  };
  e.aggregateId = r.artifactId;
  e.aggregateVersion = r.publishSequence;
  return e;
}

function qbEnvelope(r: Json, overrides: { contentHash?: string } = {}): Json {
  const e = clone((qbEventGolden.vectors as Json[])[0]!.event);
  e.eventId = nextEventId();
  e.payload = {
    ...e.payload,
    questionVersionId: r.questionVersionId,
    questionId: r.questionId,
    publishSequence: r.publishSequence,
    origin: "AUTHORED",
    subject: r.artifact.subject,
    difficulty: r.artifact.difficulty,
    conceptIds: [...r.artifact.conceptIds].sort(),
    optionIds: r.artifact.options.map((o: Json) => o.id),
    rationaleReleasePolicy: r.rationaleReleasePolicy,
    contentHash: overrides.contentHash ?? r.contentHash,
  };
  e.aggregateId = r.questionId;
  e.aggregateVersion = r.publishSequence;
  return e;
}

let appendXid = 1000;
function row(envelope: Json): BackboneEnvelopeRow {
  appendXid++;
  return { eventType: envelope.type, appendXid: String(appendXid), eventId: envelope.eventId, envelope };
}

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic generation
// ---------------------------------------------------------------------------------------------------------------------

const CATALOG = { synthetic: "w6p-catalog", subjects: [] };
const SECURE_POOL = { items: [{ id: "x", correct: "server-only", distractors: ["a"], explanation: { kind: "kural", text: "t" } }] };

function keEntry(r: Json, extra: Partial<GenerationEntryInput> = {}): GenerationEntryInput {
  return {
    artifactKind: "ke_content_version",
    logicalKey: r.contentVersionId,
    body: r,
    sourceVersionId: r.contentVersionId,
    sourcePublishSequence: r.publishSequence,
    sourceContentHash: r.contentHash,
    projectionVersion: "ke-delivery-v1",
    ...extra,
  };
}

function lqEntry(r: Json, extra: Partial<GenerationEntryInput> = {}): GenerationEntryInput {
  return {
    artifactKind: "learner_question",
    logicalKey: r.questionVersionId,
    body: r,
    sourceVersionId: r.questionVersionId,
    sourcePublishSequence: r.publishSequence,
    sourceContentHash: r.contentHash,
    projectionVersion: null,
    ...extra,
  };
}

interface Scenario {
  rows: BackboneEnvelopeRow[];
  entries: GenerationEntryInput[];
}

function cleanScenario(): Scenario {
  return {
    rows: [row(keEnvelope(CONCEPT)), row(keEnvelope(DEFINITION)), row(keEnvelope(ASSESSMENT)), row(keEnvelope(PAGE)), row(qbEnvelope(QUESTION))],
    entries: [
      { artifactKind: "catalog", logicalKey: "catalog", body: CATALOG },
      { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: SECURE_POOL },
      keEntry(CONCEPT),
      keEntry(DEFINITION),
      keEntry(ASSESSMENT),
      keEntry(PAGE),
      lqEntry(QUESTION),
    ],
  };
}

let root: string;
let generationSeq = 0;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "w6p-parity-"));
  generationSeq = 0;
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function writeScenario(s: Scenario): Promise<{ seq: number; dir: string; manifestKey: string }> {
  generationSeq++;
  const sorted = [...s.entries].sort((a, b) =>
    a.artifactKind < b.artifactKind ? -1 : a.artifactKind > b.artifactKind ? 1 : a.logicalKey < b.logicalKey ? -1 : a.logicalKey > b.logicalKey ? 1 : 0,
  );
  const sealed = await writeGeneration(root, {
    generationSequence: generationSeq,
    parentManifestKey: null,
    createdAt: "2026-11-18T00:00:00.000Z",
    origin: "MATERIALIZED",
    sources: { studyContentRevision: null, backbone: null },
    entries: sorted,
  });
  await switchPointer(root, sealed, { reason: "w6p test", switchedAt: "2026-11-18T00:00:00.000Z" });
  return { seq: generationSeq, dir: sealed.directory, manifestKey: sealed.manifestKey };
}

async function reconcile(s: Scenario, mutate?: (g: { seq: number; dir: string; manifestKey: string }) => Promise<void>, seq?: number): Promise<DeliveryParityReport> {
  const g = await writeScenario(s);
  if (mutate) await mutate(g);
  const ready = await readDeliveryReadySet(root, seq);
  return reconcileDelivery(buildPublishedSet(s.rows), ready);
}

function codesFor(report: DeliveryParityReport, key: string): string[] {
  return report.findings.filter((f) => f.key === key).map((f) => f.code);
}

/** Rewrites the manifest of generation `seq` via `edit` (re-canonicalized); the pointer is NOT updated. */
async function editManifest(dir: string, edit: (m: Json) => void): Promise<void> {
  const file = path.join(dir, "manifest.json");
  const m = JSON.parse(await readFile(file, "utf8")) as Json;
  edit(m);
  await writeFile(file, keCanonicalJson(m), "utf8");
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W6-P delivery-ready reconciliation", () => {
  it("fixture sanity: the synthetic owner responses are self-consistent", () => {
    expect(sha(keCanonicalJson(rebuildQuestionBankPublishedQuestionBody(QUESTION as never)))).toBe(QUESTION.contentHash);
    for (const r of [CONCEPT, DEFINITION, ASSESSMENT, PAGE]) expect(sha(keCanonicalJson(r.deliveryBody))).toBe(r.deliveryHash);
    const set = buildPublishedSet(cleanScenario().rows);
    expect(set.findings).toEqual([]);
    expect(set.versions.size).toBe(5);
  });

  it("a clean synthetic set is CLEAN", async () => {
    const report = await reconcile(cleanScenario());
    expect(report.findings).toEqual([]);
    expect(report.status).toBe("CLEAN");
    expect(report.counts).toEqual({ readyMaterialized: 5, held: 0, baseline: 2, findings: 0, knownDifferences: 0 });
    expect(report.published).toEqual({ eventCount: 5, keContentVersions: 4, questionVersions: 1 });
    expect(report.generation.pointerManifestKey).toBe(report.generation.manifestKey);
  });

  it("the report is deterministic (same inputs → identical bytes) and lists findings sorted", async () => {
    const s = cleanScenario();
    s.entries = s.entries.filter((e) => e.logicalKey !== QUESTION.questionVersionId && e.logicalKey !== CONCEPT.contentVersionId);
    await writeScenario(s);
    const a = formatDeliveryParityReport(reconcileDelivery(buildPublishedSet(s.rows), await readDeliveryReadySet(root)));
    const b = formatDeliveryParityReport(reconcileDelivery(buildPublishedSet(s.rows), await readDeliveryReadySet(root)));
    expect(a).toBe(b);
    const parsed = JSON.parse(a) as DeliveryParityReport;
    expect(parsed.findings.map((f) => f.key)).toEqual([CONCEPT.contentVersionId, QUESTION.questionVersionId]);
  });

  it("MISSING: a published version with no entry is named", async () => {
    const s = cleanScenario();
    s.entries = s.entries.filter((e) => e.logicalKey !== QUESTION.questionVersionId);
    const report = await reconcile(s);
    expect(report.status).toBe("FINDINGS");
    expect(codesFor(report, QUESTION.questionVersionId)).toEqual(["MISSING"]);
  });

  it("EXTRA: an entry whose artifact was never published is named", async () => {
    const s = cleanScenario();
    const ghost = withDeliveryHash({ ...clone(CONCEPT), contentVersionId: "00000000-0000-4000-8000-000000609999", artifactId: "00000000-0000-4000-8000-0000000c9999", deliveryBody: { ...clone(CONCEPT.deliveryBody), artifactId: "00000000-0000-4000-8000-0000000c9999" } });
    s.entries.push(keEntry(ghost));
    const report = await reconcile(s);
    expect(codesFor(report, ghost.contentVersionId)).toEqual(["EXTRA"]);
  });

  it("DRAFT: an entry for an unpublished version of a published artifact is named", async () => {
    const s = cleanScenario();
    const draft = clone(QUESTION);
    draft.questionVersionId = "00000000-0000-4000-8000-00000f00d001";
    draft.artifact.questionVersionId = draft.questionVersionId;
    draft.publishSequence = 2;
    s.entries.push(lqEntry(draft));
    const report = await reconcile(s);
    expect(codesFor(report, draft.questionVersionId)).toEqual(["DRAFT"]);
  });

  it("ARTIFACT_HASH_MISMATCH: a tampered artifact byte is named by its entry key", async () => {
    const report = await reconcile(cleanScenario(), async (g) => {
      const file = path.join(g.dir, "artifacts", `${artifactKeyOf(CONCEPT)}.json`);
      const text = await readFile(file, "utf8");
      await writeFile(file, text.replace("Anayasa Mahkemesi", "Anayasa Mahkemesİ"), "utf8");
    });
    expect(codesFor(report, CONCEPT.contentVersionId)).toEqual(["ARTIFACT_HASH_MISMATCH"]);
  });

  it("ARTIFACT_NOT_CANONICAL: a non-canonical file whose name matches its bytes is named", async () => {
    const report = await reconcile(cleanScenario(), async (g) => {
      // keep the name = sha(bytes) invariant but break canonical form: re-key the file and the manifest entry
      const oldKey = artifactKeyOf(CATALOG);
      const pretty = JSON.stringify(CATALOG, null, 2);
      const newKey = sha(pretty);
      await unlink(path.join(g.dir, "artifacts", `${oldKey}.json`));
      await writeFile(path.join(g.dir, "artifacts", `${newKey}.json`), pretty, "utf8");
      await editManifest(g.dir, (m) => {
        m.entries.find((e: Json) => e.artifactKind === "catalog").artifactKey = newKey;
      });
    }, 1);
    expect(codesFor(report, "catalog")).toEqual(["ARTIFACT_NOT_CANONICAL"]);
  });

  it("VERSION_HASH_MISMATCH: an entry whose sourceContentHash differs from the published event is named", async () => {
    const s = cleanScenario();
    s.rows[0] = row(keEnvelope(CONCEPT, { contentHash: sha("another published body") }));
    const report = await reconcile(s);
    expect(codesFor(report, CONCEPT.contentVersionId)).toEqual(["VERSION_HASH_MISMATCH"]);
  });

  it("PUBLISH_SEQUENCE_MISMATCH: entry and event disagree on the per-artifact sequence", async () => {
    const s = cleanScenario();
    const e = keEntry(ASSESSMENT, { sourcePublishSequence: 3 });
    s.entries = s.entries.map((x) => (x.logicalKey === ASSESSMENT.contentVersionId ? e : x));
    const report = await reconcile(s);
    expect(codesFor(report, ASSESSMENT.contentVersionId)).toEqual(["ARTIFACT_PROVENANCE_MISMATCH", "PUBLISH_SEQUENCE_MISMATCH"]);
  });

  it("DANGLING_ENTRY: a READY entry whose artifact file is gone is named", async () => {
    const report = await reconcile(cleanScenario(), async (g) => {
      await unlink(path.join(g.dir, "secure", `${artifactKeyOf(QUESTION)}.json`));
    });
    expect(codesFor(report, QUESTION.questionVersionId)).toEqual(["DANGLING_ENTRY"]);
  });

  it("ORPHAN_ARTIFACT: a file no entry names is reported", async () => {
    const stray = { stray: true };
    const report = await reconcile(cleanScenario(), async (g) => {
      await writeFile(path.join(g.dir, "artifacts", `${artifactKeyOf(stray)}.json`), keCanonicalJson(stray), "utf8");
    });
    expect(codesFor(report, artifactKeyOf(stray))).toEqual(["ORPHAN_ARTIFACT"]);
  });

  it("FORBIDDEN_KEY: a public artifact carrying a forbidden learner key is named with the path", async () => {
    const s = cleanScenario();
    const leaky = withDeliveryHash({ ...clone(DEFINITION), deliveryBody: { type: "definition", body: { ...clone(DEFINITION.deliveryBody.body), explanation: "x" } } });
    s.entries = s.entries.map((x) => (x.logicalKey === DEFINITION.contentVersionId ? keEntry(leaky) : x));
    const report = await reconcile(s);
    const f = report.findings.filter((x) => x.key === DEFINITION.contentVersionId);
    expect(f.map((x) => x.code)).toEqual(["FORBIDDEN_KEY"]);
    expect(f[0]!.detail).toContain("$.deliveryBody.body.explanation");
  });

  it("FORBIDDEN_KEY: a raw assessment body with correct_answer is named (and its edges flagged)", async () => {
    const s = cleanScenario();
    const raw = clone(ASSESSMENT);
    delete raw.deliveryBody.body.edges;
    raw.deliveryBody.body.correct_answer = 1;
    const rawAssessment = withDeliveryHash(raw);
    s.entries = s.entries.map((x) => (x.logicalKey === ASSESSMENT.contentVersionId ? keEntry(rawAssessment) : x));
    const report = await reconcile(s);
    const codes = codesFor(report, ASSESSMENT.contentVersionId);
    expect(codes).toContain("FORBIDDEN_KEY");
    expect(codes).toContain("ASSESSMENT_EDGES_NOT_EMPTY");
    expect(report.findings.find((x) => x.code === "FORBIDDEN_KEY")!.detail).toContain("$.deliveryBody.body.correct_answer");
  });

  it("ASSESSMENT_EDGES_NOT_EMPTY: a delivered assessment with edges is named (C7 no-edge rule)", async () => {
    const s = cleanScenario();
    const withEdges = clone(ASSESSMENT);
    withEdges.deliveryBody.body.edges = [{ type: "requires", targetConceptId: CONCEPT.artifactId }];
    s.entries = s.entries.map((x) => (x.logicalKey === ASSESSMENT.contentVersionId ? keEntry(withDeliveryHash(withEdges)) : x));
    const report = await reconcile(s);
    expect(codesFor(report, ASSESSMENT.contentVersionId)).toEqual(["ASSESSMENT_EDGES_NOT_EMPTY"]);
  });

  it("SENTINEL_VALUE: a leak-canary value in a public artifact is named", async () => {
    const s = cleanScenario();
    const canary = withDeliveryHash({ ...clone(DEFINITION), deliveryBody: { type: "definition", body: { ...clone(DEFINITION.deliveryBody.body), text: "KE-LEAK-CANARY-CORRECT-ANSWER-41be07" } } });
    s.entries = s.entries.map((x) => (x.logicalKey === DEFINITION.contentVersionId ? keEntry(canary) : x));
    const report = await reconcile(s);
    expect(codesFor(report, DEFINITION.contentVersionId)).toEqual(["SENTINEL_VALUE"]);
  });

  it("DELIVERY_HASH_MISMATCH: a wrong deliveryHash is named", async () => {
    const s = cleanScenario();
    const wrong = { ...clone(CONCEPT), deliveryHash: sha("not the delivery body") };
    s.entries = s.entries.map((x) => (x.logicalKey === CONCEPT.contentVersionId ? keEntry(wrong) : x));
    const report = await reconcile(s);
    expect(codesFor(report, CONCEPT.contentVersionId)).toEqual(["DELIVERY_HASH_MISMATCH"]);
  });

  it("PROJECTION_VERSION_MISMATCH: an artifact or entry not at ke-delivery-v1 is named", async () => {
    const s = cleanScenario();
    const v2 = { ...clone(CONCEPT), deliveryProjectionVersion: "ke-delivery-v2" };
    s.entries = s.entries.map((x) => (x.logicalKey === CONCEPT.contentVersionId ? keEntry(v2) : x));
    const report = await reconcile(s);
    expect(codesFor(report, CONCEPT.contentVersionId)).toEqual(["ARTIFACT_SHAPE_INVALID", "PROJECTION_VERSION_MISMATCH"]);
  });

  it("PUBLIC_LEARNER_QUESTION: a learner_question entry marked public is named", async () => {
    const report = await reconcile(
      cleanScenario(),
      async (g) => {
        await editManifest(g.dir, (m) => {
          m.entries.find((e: Json) => e.artifactKind === "learner_question").visibility = "public";
        });
      },
      1,
    );
    expect(codesFor(report, QUESTION.questionVersionId)).toContain("PUBLIC_LEARNER_QUESTION");
    expect(report.status).toBe("FINDINGS");
  });

  it("PUBLIC_LEARNER_QUESTION: a learner_question artifact stored in the public folder is named", async () => {
    const report = await reconcile(cleanScenario(), async (g) => {
      const key = artifactKeyOf(QUESTION);
      const bytes = await readFile(path.join(g.dir, "secure", `${key}.json`));
      await unlink(path.join(g.dir, "secure", `${key}.json`));
      await writeFile(path.join(g.dir, "artifacts", `${key}.json`), bytes);
    });
    expect(codesFor(report, QUESTION.questionVersionId)).toEqual(["PUBLIC_LEARNER_QUESTION"]);
  });

  it("LEARNER_QUESTION_HASH_MISMATCH: an artifact whose rebuilt body does not hash to sourceContentHash is named", async () => {
    const s = cleanScenario();
    const edited = clone(QUESTION);
    edited.artifact.stem = "Değiştirilmiş kök (sentetik)";
    s.entries = s.entries.map((x) => (x.logicalKey === QUESTION.questionVersionId ? lqEntry(edited) : x));
    const report = await reconcile(s);
    expect(codesFor(report, QUESTION.questionVersionId)).toEqual(["LEARNER_QUESTION_HASH_MISMATCH"]);
  });

  it("KIND_MISMATCH: a KE version delivered as a learner_question is named", async () => {
    const s = cleanScenario();
    s.rows.push(row(keEnvelope({ ...clone(CONCEPT), contentVersionId: "00000000-0000-4000-8000-00000f00e001", artifactId: "00000000-0000-4000-8000-0000000c7777" })));
    const mis = clone(QUESTION);
    mis.questionVersionId = "00000000-0000-4000-8000-00000f00e001";
    mis.artifact.questionVersionId = mis.questionVersionId;
    s.entries.push(lqEntry(mis));
    const report = await reconcile(s);
    expect(codesFor(report, mis.questionVersionId)).toContain("KIND_MISMATCH");
  });

  it("HELD entries are listed with their reasons and not counted as missing", async () => {
    const s = cleanScenario();
    s.entries = s.entries.map((x) =>
      x.logicalKey === QUESTION.questionVersionId ? lqEntry(QUESTION, { body: null, status: "HELD", heldReason: "SEQUENCE_GAP: waiting for publishSequence 1" }) : x,
    );
    const report = await reconcile(s);
    expect(report.findings).toEqual([]);
    expect(report.status).toBe("CLEAN");
    expect(report.held).toEqual([
      { artifactKind: "learner_question", logicalKey: QUESTION.questionVersionId, heldReason: "SEQUENCE_GAP: waiting for publishSequence 1", published: true },
    ]);
    expect(report.counts.held).toBe(1);
  });

  it("a HELD entry whose sourceContentHash differs from the event is still a finding", async () => {
    const s = cleanScenario();
    s.entries = s.entries.map((x) =>
      x.logicalKey === QUESTION.questionVersionId ? lqEntry(QUESTION, { body: null, status: "HELD", heldReason: "NOT_DELIVERABLE", sourceContentHash: sha("x") }) : x,
    );
    const report = await reconcile(s);
    expect(codesFor(report, QUESTION.questionVersionId)).toEqual(["VERSION_HASH_MISMATCH"]);
  });

  it("TRACKING_RESOLVED_AT_MATERIALIZATION: a page resolved to an older block CV is a known difference, not drift", async () => {
    const s = cleanScenario();
    const newer = withDeliveryHash({
      ...clone(DEFINITION),
      contentVersionId: "00000000-0000-4000-8000-000000600019",
      publishSequence: 2,
      contentHash: sha("definition block v1.0.1 (synthetic)"),
      deliveryBody: { type: "definition", body: { ...clone(DEFINITION.deliveryBody.body), text: "Güncellenmiş tanım (sentetik)." } },
    });
    s.rows.push(row(keEnvelope(newer)));
    s.entries.push(keEntry(newer));
    const report = await reconcile(s);
    expect(report.findings).toEqual([]);
    expect(report.status).toBe("CLEAN");
    expect(report.knownDifferences).toEqual([
      {
        reason: TRACKING_RESOLVED_AT_MATERIALIZATION,
        pageContentVersionId: PAGE_CV,
        blockId: DEFINITION.artifactId,
        resolvedContentVersionId: DEFINITION.contentVersionId,
        latestPublishedContentVersionId: newer.contentVersionId,
      },
    ]);
  });

  it("PAGE_BLOCK_NOT_READY / PAGE_BLOCK_UNPUBLISHED: a READY page whose resolved block is not delivered or not published is named", async () => {
    const s = cleanScenario();
    s.entries = s.entries.map((x) => (x.logicalKey === DEFINITION.contentVersionId ? keEntry(DEFINITION, { body: null, status: "HELD", heldReason: "NOT_DELIVERABLE" }) : x));
    const unpublishedBlockCv = "00000000-0000-4000-8000-000000608888";
    const page = pageResponse([
      { blockId: DEFINITION.artifactId, blockVersion: "1.0.0", resolutionMode: "tracking", contentVersionId: DEFINITION.contentVersionId },
      { blockId: "00000000-0000-4000-8000-0000000b8888", blockVersion: "1.0.0", resolutionMode: "pinned", contentVersionId: unpublishedBlockCv },
    ]);
    s.entries = s.entries.map((x) => (x.logicalKey === PAGE_CV ? keEntry(page) : x));
    s.rows = s.rows.map((r) => (r.envelope && (r.envelope as Json).payload?.contentVersionId === PAGE_CV ? row(keEnvelope(page)) : r));
    const report = await reconcile(s);
    expect(codesFor(report, PAGE_CV)).toEqual(["PAGE_BLOCK_NOT_READY", "PAGE_BLOCK_UNPUBLISHED"]);
  });

  it("PAGE_BLOCK_BINDING_MISMATCH: a READY page bound to a published READY CV of another block or of a concept is drift, not a known difference", async () => {
    const s = cleanScenario();
    const page = pageResponse([
      // a READY published CV, but of the assessment block, listed under the definition block
      { blockId: DEFINITION.artifactId, blockVersion: "1.0.0", resolutionMode: "tracking", contentVersionId: ASSESSMENT.contentVersionId },
      // a READY published CV of a concept, listed under a block id
      { blockId: "00000000-0000-4000-8000-0000000b7777", blockVersion: "1.0.0", resolutionMode: "pinned", contentVersionId: CONCEPT.contentVersionId },
    ]);
    s.entries = s.entries.map((x) => (x.logicalKey === PAGE_CV ? keEntry(page) : x));
    s.rows = s.rows.map((r) => (r.envelope && (r.envelope as Json).payload?.contentVersionId === PAGE_CV ? row(keEnvelope(page)) : r));
    const report = await reconcile(s);
    expect(codesFor(report, PAGE_CV)).toEqual(["PAGE_BLOCK_BINDING_MISMATCH", "PAGE_BLOCK_BINDING_MISMATCH"]);
    expect(report.status).not.toBe("CLEAN");
    expect(report.knownDifferences).toEqual([]);
  });

  it("MANIFEST_KEY_MISMATCH and MANIFEST_INVALID: an edited manifest under an unchanged pointer is reported", async () => {
    const report = await reconcile(cleanScenario(), async (g) => {
      await editManifest(g.dir, (m) => {
        m.entries.reverse(); // breaks the sort order rule and the pointer's manifestKey
      });
    });
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain("MANIFEST_KEY_MISMATCH");
    expect(codes).toContain("MANIFEST_INVALID");
    // nothing is trusted from an invalid manifest: every published version is unaccounted for
    expect(report.findings.filter((f) => f.code === "MISSING")).toHaveLength(5);
  });

  it("refuses (throws) when the generation cannot be read: no pointer, no manifest — never an empty CLEAN set", async () => {
    await expect(readDeliveryReadySet(root)).rejects.toThrow(/POINTER_MISSING/);
    await expect(readDeliveryReadySet(root, 7)).rejects.toThrow(/GENERATION_MISSING/);
  });

  it("the finding-code vocabulary has no duplicates", () => {
    expect(new Set(DELIVERY_PARITY_FINDING_CODES).size).toBe(DELIVERY_PARITY_FINDING_CODES.length);
  });
});

describe("W6-P PublishedSet", () => {
  it("INVALID_ENVELOPE: an envelope failing its v1 validator is named by its event id (never skipped)", () => {
    const bad = keEnvelope(CONCEPT);
    bad.payload.contentHash = "not-a-hash";
    const r = row(bad);
    const set = buildPublishedSet([r]);
    expect(set.findings).toEqual([expect.objectContaining({ code: "INVALID_ENVELOPE", key: r.eventId })]);
    expect(set.versions.size).toBe(0);
  });

  it("an envelope given as JSON text (the raw `envelope` column) is accepted; garbage text is INVALID_ENVELOPE", () => {
    const e = keEnvelope(CONCEPT);
    const ok = buildPublishedSet([{ ...row(e), envelope: JSON.stringify(e) }]);
    expect(ok.findings).toEqual([]);
    expect(ok.versions.get(CONCEPT.contentVersionId)?.contentHash).toBe(CONCEPT.contentHash);
    const garbage = buildPublishedSet([{ eventType: e.type, appendXid: "1", eventId: e.eventId, envelope: "{not json" }]);
    expect(garbage.findings.map((f) => f.code)).toEqual(["INVALID_ENVELOPE"]);
  });

  it("dedupes by version id, never by event id (C25); a conflicting re-publication is PUBLISHED_VERSION_CONFLICT", () => {
    const a = qbEnvelope(QUESTION);
    const b = qbEnvelope(QUESTION); // same version, new event id
    const set = buildPublishedSet([row(a), row(b)]);
    expect(set.findings).toEqual([]);
    expect(set.eventCount).toBe(2);
    expect(set.versions.size).toBe(1);
    const c = qbEnvelope(QUESTION, { contentHash: sha("other") });
    const conflict = buildPublishedSet([row(a), row(c)]);
    expect(conflict.findings).toEqual([expect.objectContaining({ code: "PUBLISHED_VERSION_CONFLICT", key: QUESTION.questionVersionId })]);
  });

  it("latest KE version per artifact is the max per-artifact publishSequence; a tie is a conflict", () => {
    const v2 = { ...clone(DEFINITION), contentVersionId: "00000000-0000-4000-8000-000000600019", publishSequence: 2, contentHash: sha("v2") };
    const set = buildPublishedSet([row(keEnvelope(v2)), row(keEnvelope(DEFINITION))]);
    expect(set.latestKeByArtifact.get(DEFINITION.artifactId)?.versionId).toBe(v2.contentVersionId);
    const tie = { ...clone(v2), contentVersionId: "00000000-0000-4000-8000-000000600018", contentHash: sha("v2b") };
    const tied = buildPublishedSet([row(keEnvelope(v2)), row(keEnvelope(tie))]);
    expect(tied.findings).toEqual([expect.objectContaining({ code: "PUBLISHED_VERSION_CONFLICT", key: DEFINITION.artifactId })]);
  });

  it("readPublishedSet drains both subscribed types page by page through the injected pager, cursor after cursor", async () => {
    const ke = [row(keEnvelope(CONCEPT)), row(keEnvelope(DEFINITION)), row(keEnvelope(ASSESSMENT))];
    const qb = [row(qbEnvelope(QUESTION))];
    const calls: string[] = [];
    const set = await readPublishedSet("postgres://w6p:unused@127.0.0.1:1/never", {
      pagerFor: () => ({
        async readPage(eventType, after) {
          calls.push(`${eventType}@${after ? after.eventId : "start"}`);
          const all = eventType === "knowledge_engine.content_version.published" ? ke : qb;
          const start = after ? all.findIndex((r) => r.eventId === after.eventId) + 1 : 0;
          return all.slice(start, start + 2);
        },
      }),
    });
    expect(set.findings).toEqual([]);
    expect(set.versions.size).toBe(4);
    expect(calls).toEqual([
      `knowledge_engine.content_version.published@start`,
      `knowledge_engine.content_version.published@${ke[1]!.eventId}`,
      `knowledge_engine.content_version.published@${ke[2]!.eventId}`,
      `question_bank.question_version.published@start`,
      `question_bank.question_version.published@${qb[0]!.eventId}`,
    ]);
  });

  it("readPublishedSet fails closed when the pager returns a row of another type", async () => {
    const qbRow = row(qbEnvelope(QUESTION));
    await expect(
      readPublishedSet("postgres://w6p:unused@127.0.0.1:1/never", { pagerFor: () => ({ readPage: async () => [qbRow] }) }),
    ).rejects.toThrow(/returned a question_bank/);
  });
});

describe("W6-P CLI (scripts/content-delivery/run-delivery-parity.ts)", () => {
  it("parses the pinned flags and refuses bad usage", async () => {
    const { parseArgs } = await import("../../../../scripts/content-delivery/run-delivery-parity.js");
    expect(parseArgs(["--backbone-url", "postgres://u:p@h:1/db", "--generations-root", root, "--out", "x.json"])).toMatchObject({ root, out: "x.json" });
    expect(() => parseArgs(["--generations-root", root])).toThrow(/--backbone-url is required/);
    expect(() => parseArgs(["--backbone-url", "http://x", "--generations-root", root])).toThrow(/postgres/);
    expect(() => parseArgs(["--backbone-url", "postgres://h/db", "--generations-root", root, "--bogus", "1"])).toThrow(/unknown argument/);
    expect(() => parseArgs(["--backbone-url", "postgres://h/db", "--generations-root", root, "--generation", "x"])).toThrow(/generation sequence/);
  });

  it("exits 2 (own refusal) on an unreachable backbone, writes no report and never prints the URL", async () => {
    await writeScenario(cleanScenario());
    const out = path.join(root, "report.json");
    const url = "postgres://w6p-user:w6p-secret@127.0.0.1:1/none";
    const tsx = path.join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
    const res = spawnSync(process.execPath, [tsx, "scripts/content-delivery/run-delivery-parity.ts", "--backbone-url", url, "--generations-root", root, "--out", out], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(res.error).toBeUndefined();
    expect(res.status).toBe(2);
    expect(`${res.stdout}${res.stderr}`).not.toContain("w6p-secret");
    await expect(readFile(out)).rejects.toThrow();
  }, 90_000);
});

describe("W6-P generation-dir sanity", () => {
  it("writes into the temp root, never the baked one", async () => {
    const g = await writeScenario(cleanScenario());
    expect(g.dir).toBe(generationDir(root, g.seq));
  });
});
