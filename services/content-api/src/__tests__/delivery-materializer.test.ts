/**
 * W6-M — the materializer against a FAKE owner source and an in-memory backbone port (WAVE6_EXECUTION_BRIEF §3.3 "M is
 * proven against a fake owner source"; §4 W6-M "Tests: delivery-materializer.test.ts"):
 *   - each successful batch = exactly one new sealed generation + one pointer switch; nothing new = nothing written;
 *   - `contentHash` mismatch → incident, no artifact, no cursor advance; a planted `correct_answer` / LEAK-CANARY
 *     sentinel is refused and never written;
 *   - source down → exit 5 while the served generation stays loadable and ready; pinned → exit 4; each of the four
 *     inputs missing → exit 6 with nothing written;
 *   - `learner_question` artifacts are secure under `secure/` (D-W6-13);
 *   - the reader module's import graph does not reach `materializer/config.ts`.
 * The real Spring path (relays → backbone → routes → materializer) is W6-X1's harness IT.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keCanonicalJson } from "@kpss/contracts";
import { loadCurrentGeneration, loadGeneration } from "../delivery/file-generation-store";
import { staticGenerationSource } from "../delivery/generation-store";
import { switchPointer } from "../delivery/generation-writer";
import { BAKED_GENERATIONS_DIR, readPointer } from "../delivery/pointer";
import { GENERATIONS_LOCK_FILE_NAME, acquireGenerationsLock } from "../materializer/lock";
import { MATERIALIZER_EXIT_CODES, materialize, type MaterializeOutcome } from "../materializer/materializer";
import {
  createBackboneReaderOverPort,
  type BackboneCursor,
  type BackboneQueryPort,
  type BackboneRow,
} from "../materializer/platform-backbone-reader";
import { createPublishedVersionHttpClient } from "../materializer/published-version-http-client";
import type { PublishedVersionFetchOutcome, PublishedVersionSource } from "../materializer/published-version-source";
import { MATERIALIZED_STDOUT_PREFIX, runMaterializerCli } from "../materializer-index";

/** The structural slices of the golden owner responses these tests read and mutate. */
interface KeGoldenResponse {
  contentVersionId: string;
  artifactKind: string;
  artifactId: string;
  publishSequence: number;
  contentHash: string;
  deliveryProjectionVersion: string;
  deliveryBody: { artifactId?: string; body?: Record<string, unknown>; [key: string]: unknown };
  deliveryHash: string;
  resolvedBlocks: unknown[];
}
interface QbGoldenResponse {
  questionVersionId: string;
  questionId: string;
  publishSequence: number;
  rationaleReleasePolicy: string;
  contentHash: string;
  artifact: { subject: string; stem: string; difficulty: string | null; conceptIds: string[]; options: Array<{ id: string; text: string }>; [key: string]: unknown };
}
interface ManifestEntryLike {
  artifactKind: string;
  logicalKey: string;
  visibility: string;
  status: string;
  artifactKey: string | null;
  heldReason: string | null;
  [key: string]: unknown;
}

const repoRoot = path.resolve(__dirname, "../../../..");
const keGolden = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "contracts/conformance/knowledge-engine.get-content-version-delivery.v1.golden.json"), "utf8"),
) as { vectors: Array<{ name: string; response: KeGoldenResponse }> };
const qbGolden = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "contracts/conformance/question-bank.get-learner-question-artifact.v1.golden.json"), "utf8"),
) as { vectors: Array<{ name: string; version: { origin: string }; response: QbGoldenResponse }> };

const KE_TYPE = "knowledge_engine.content_version.published";
const QB_TYPE = "question_bank.question_version.published";
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const keResponse = (name: string): KeGoldenResponse => clone(keGolden.vectors.find((v) => v.name === name)!.response);

// ---------------------------------------------------------------------------------------------------------------------
// Envelopes built from owner responses (identity + hash only, exactly what the producers emit)
// ---------------------------------------------------------------------------------------------------------------------

let eventCounter = 0;
const nextEventId = () => `e0000000-0000-4000-8000-${(++eventCounter).toString(16).padStart(12, "0")}`;

function keEvent(response: KeGoldenResponse, eventId = nextEventId()) {
  const seq = response.publishSequence as number;
  const versioned = response.artifactKind === "fact_node" || response.artifactKind === "block";
  return {
    eventId,
    type: KE_TYPE,
    version: "1.0.0",
    occurredAt: "2026-11-18T00:00:00.000Z",
    traceId: "w6m-materializer",
    producer: "platform-knowledge-engine",
    payload: {
      contentVersionId: response.contentVersionId,
      artifactKind: response.artifactKind,
      artifactId: response.artifactId,
      publishSequence: seq,
      legacySemver: versioned ? "1.0.0" : null,
      contentHash: response.contentHash,
      origin: seq === 1 ? "MIGRATION_BASELINE" : "LEGACY_SHADOW",
      publishedAt: "2026-11-18T00:00:00.000000Z",
      publishedAtSource: seq === 1 ? "MIGRATION_TIME" : "LEGACY_FACT",
    },
    correlationId: "w6m-materializer",
    causationId: null,
    aggregateType: "knowledge_engine_artifact",
    aggregateId: response.artifactId,
    aggregateVersion: seq,
  };
}

function qbEvent(vector: { version: { origin: string }; response: QbGoldenResponse }, eventId = nextEventId()) {
  const r = vector.response;
  return {
    eventId,
    type: QB_TYPE,
    version: "1.0.0",
    occurredAt: "2026-11-18T00:00:00.000Z",
    traceId: "w6m-materializer",
    producer: "platform-question-bank",
    payload: {
      questionVersionId: r.questionVersionId,
      questionId: r.questionId,
      publishSequence: r.publishSequence,
      origin: vector.version.origin,
      subject: r.artifact.subject,
      difficulty: r.artifact.difficulty,
      conceptIds: r.artifact.conceptIds,
      optionIds: r.artifact.options.map((o: { id: string }) => o.id),
      examMappings: [],
      rationaleReleasePolicy: r.rationaleReleasePolicy,
      contentHash: r.contentHash,
      publishedAt: "2026-11-18T00:00:00.000000Z",
    },
    correlationId: "w6m-materializer",
    causationId: null,
    aggregateType: "question_bank_question",
    aggregateId: r.questionId,
    aggregateVersion: r.publishSequence,
  };
}

/** A synthetic block CV = the golden block-definition delivery under another CV / artifact id (Node checks identity + hashes only). */
function syntheticBlock(contentVersionId: string, artifactId: string): KeGoldenResponse {
  return { ...keResponse("block-definition-verbatim-body"), contentVersionId, artifactId };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------------------------------------------------

class FakeBackbone implements BackboneQueryPort {
  private rows: Array<BackboneRow & { xid: bigint }> = [];
  private xid = 100;
  fail: Error | null = null;

  publish(eventType: string, envelope: { eventId: string }): void {
    const xid = ++this.xid;
    this.rows.push({ eventType, appendXid: String(xid), xid: BigInt(xid), eventId: envelope.eventId, envelopeJson: JSON.stringify(envelope) });
  }

  private after(r: { xid: bigint; eventId: string }, c: BackboneCursor) {
    const x = BigInt(c.appendXid);
    return r.xid > x || (r.xid === x && r.eventId > c.eventId);
  }

  async selectSettledAfter(eventType: string, cursor: BackboneCursor, limit: number): Promise<BackboneRow[]> {
    if (this.fail) throw this.fail;
    return this.rows.filter((r) => r.eventType === eventType && this.after(r, cursor)).slice(0, limit);
  }

  async selectSameXidAfter(eventType: string, appendXid: string, afterEventId: string, limit: number): Promise<BackboneRow[]> {
    return this.rows.filter((r) => r.eventType === eventType && r.appendXid === appendXid && r.eventId > afterEventId).slice(0, limit);
  }

  async countAfter(eventType: string, cursor: BackboneCursor): Promise<number> {
    return this.rows.filter((r) => r.eventType === eventType && this.after(r, cursor)).length;
  }
}

class FakeSource implements PublishedVersionSource {
  readonly answers = new Map<string, PublishedVersionFetchOutcome>();
  down = false;
  calls: string[] = [];

  ok(id: string, body: unknown): void {
    this.answers.set(id, { kind: "OK", body });
  }

  private answer(id: string): PublishedVersionFetchOutcome {
    this.calls.push(id);
    if (this.down) return { kind: "UNAVAILABLE", reason: "owner route unreachable (TypeError)" };
    return this.answers.get(id) ?? { kind: "NOT_FOUND" };
  }

  async fetchKeContentVersionDelivery(id: string) {
    return this.answer(id);
  }

  async fetchLearnerQuestionArtifact(id: string) {
    return this.answer(id);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixture: a temp copy of the committed g0, the golden KE / QB publications
// ---------------------------------------------------------------------------------------------------------------------

const CV = {
  concept: "00000000-0000-4000-8000-000000600001",
  fact: "00000000-0000-4000-8000-000000600002",
  block1: "00000000-0000-4000-8000-000000600011",
  block3: "00000000-0000-4000-8000-000000600013",
  page: "00000000-0000-4000-8000-000000600021",
  nd: "00000000-0000-4000-8000-000000600031",
};

let root: string;
let backbone: FakeBackbone;
let source: FakeSource;

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(path.relative(root, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

const run = (overrides: Partial<Parameters<typeof materialize>[0]> = {}): Promise<MaterializeOutcome> =>
  materialize({
    generationsDir: root,
    reader: createBackboneReaderOverPort(backbone),
    source,
    now: () => new Date("2026-11-18T01:02:03.004Z"),
    ...overrides,
  });

function publishFirstBatch(): void {
  for (const name of ["concept-verbatim", "block-definition-verbatim-body", "page-resolved-blocks", "fact-node-verbatim"]) {
    const r = keResponse(name);
    source.ok(r.contentVersionId, r);
    backbone.publish(KE_TYPE, keEvent(r));
  }
  for (const v of qbGolden.vectors) {
    source.ok(v.response.questionVersionId, clone(v.response));
    backbone.publish(QB_TYPE, qbEvent(v));
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "w6m-materializer-"));
  fs.cpSync(BAKED_GENERATIONS_DIR, root, { recursive: true });
  backbone = new FakeBackbone();
  source = new FakeSource();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const entryOf = (manifest: { entries: ReadonlyArray<unknown> }, logicalKey: string): ManifestEntryLike =>
  (manifest.entries as ReadonlyArray<ManifestEntryLike>).find((e) => e.logicalKey === logicalKey)!;

describe("W6-M materializer (fake owner source)", () => {
  it("seals exactly one new generation per successful batch and switches the pointer once", async () => {
    const g0 = await loadCurrentGeneration(root);
    publishFirstBatch();

    const outcome = await run();
    expect(outcome.status).toBe("MATERIALIZED");
    if (outcome.status !== "MATERIALIZED") return;
    expect(MATERIALIZER_EXIT_CODES.MATERIALIZED).toBe(0);
    expect(outcome.generationSequence).toBe(1);

    const dirs = fs.readdirSync(root).filter((d) => /^\d{6}$/.test(d)).sort();
    expect(dirs).toEqual(["000000", "000001"]);
    expect(fs.readdirSync(root).filter((d) => d.startsWith(".staging-") || d === GENERATIONS_LOCK_FILE_NAME)).toEqual([]);

    const pointer = await readPointer(root);
    expect(pointer).toMatchObject({ generationSequence: 1, manifestKey: outcome.manifestKey, previousManifestKey: g0.pointer.manifestKey, pinned: false });
    const { view } = await loadCurrentGeneration(root);
    expect(view.generationId).toBe(outcome.generationId);
    const m = view.manifest;
    expect(m).toMatchObject({ origin: "MATERIALIZED", parentManifestKey: g0.view.manifestKey, generationSequence: 1, createdAt: "2026-11-18T01:02:03.004Z" });
    expect(m.sources.studyContentRevision).toBe(g0.view.manifest.sources.studyContentRevision);

    // every g0 entry carried forward byte-identically
    for (const e of g0.view.manifest.entries) {
      expect(entryOf(m, e.logicalKey)).toEqual(e);
      if (e.artifactKey) expect(view.getArtifact(e.artifactKey)?.canonicalText).toBe(g0.view.getArtifact(e.artifactKey)?.canonicalText);
    }

    // KE: concept + block READY; the page waits for block CV …013 (closure); the fact node (sequence 3) is a gap
    expect(entryOf(m, CV.concept)).toMatchObject({ artifactKind: "ke_content_version", visibility: "public", status: "READY", projectionVersion: "ke-delivery-v1", sourcePublishSequence: 1 });
    expect(entryOf(m, CV.block1)).toMatchObject({ status: "READY", heldReason: null });
    expect(entryOf(m, CV.page).status).toBe("HELD");
    expect(entryOf(m, CV.page).heldReason).toMatch(new RegExp(`^PAGE_BLOCK_NOT_READY .*${CV.block3}`));
    expect(view.getArtifact(entryOf(m, CV.page).artifactKey!)).toBeNull(); // held bytes are kept, never served
    expect(entryOf(m, CV.fact).heldReason).toMatch(/^SEQUENCE_GAP artifact=00000000-0000-4000-8000-0000000f0001 publishSequence=3/);

    // QB: every learner_question entry is SECURE and stored under secure/ (D-W6-13); sequence 2 / 3 versions are gaps
    const lq = m.entries.filter((e) => e.artifactKind === "learner_question");
    expect(lq).toHaveLength(4);
    for (const e of lq) {
      expect(e.visibility).toBe("secure");
      if (e.artifactKey) expect(fs.existsSync(path.join(root, "000001", "secure", `${e.artifactKey}.json`))).toBe(true);
      if (e.artifactKey) expect(fs.existsSync(path.join(root, "000001", "artifacts", `${e.artifactKey}.json`))).toBe(false);
    }
    expect(lq.filter((e) => e.status === "READY").map((e) => e.sourcePublishSequence)).toEqual([1, 1]);
    expect(lq.filter((e) => e.status === "HELD").every((e) => /^SEQUENCE_GAP /.test(e.heldReason ?? ""))).toBe(true);
    expect(m.entries.some((e) => e.artifactKind === "learner_question" && e.visibility === "public")).toBe(false);

    // each artifact is the verbatim owner response, keyed by sha256(JCS(body))
    const concept = entryOf(m, CV.concept);
    expect(concept.artifactKey).toBe(sha256(keCanonicalJson(keResponse("concept-verbatim"))));
    expect(view.getArtifact(concept.artifactKey!)?.body).toEqual(keResponse("concept-verbatim"));

    // the backbone cursor is sealed inside the manifest
    expect(Object.keys(m.sources.backbone ?? {}).sort()).toEqual([KE_TYPE, QB_TYPE]);

    // nothing new → exit 2, nothing written
    const before = listFiles(root);
    const again = await run();
    expect(again).toEqual({ status: "NOTHING_NEW", generationId: outcome.generationId });
    expect(MATERIALIZER_EXIT_CODES[again.status]).toBe(2);
    expect(listFiles(root)).toEqual(before);
  });

  it("releases a held page when its block arrives and records an owner NOT_DELIVERABLE answer as HELD without bytes", async () => {
    publishFirstBatch();
    const g1 = await run();
    expect(g1.status).toBe("MATERIALIZED");
    const g1Files = listFiles(root).filter((f) => f.startsWith("000001/"));

    const block3 = syntheticBlock(CV.block3, "00000000-0000-4000-8000-0000000b0002");
    source.ok(CV.block3, block3);
    backbone.publish(KE_TYPE, keEvent(block3));
    const nd = syntheticBlock(CV.nd, "00000000-0000-4000-8000-0000000b0031");
    source.answers.set(CV.nd, { kind: "NOT_DELIVERABLE", reason: "worked_example is held until an allow-list is ratified" });
    backbone.publish(KE_TYPE, keEvent(nd));

    const g2 = await run();
    expect(g2.status).toBe("MATERIALIZED");
    if (g2.status !== "MATERIALIZED") return;
    expect(g2.generationSequence).toBe(2);
    expect(g2.newEntries).toBe(2);
    const { view } = await loadCurrentGeneration(root);
    const m = view.manifest;
    expect(entryOf(m, CV.block3).status).toBe("READY");
    expect(entryOf(m, CV.page)).toMatchObject({ status: "READY", heldReason: null });
    expect(view.resolve("ke_content_version", CV.page)?.artifact.body).toEqual(keResponse("page-resolved-blocks"));
    expect(entryOf(m, CV.nd)).toMatchObject({
      status: "HELD",
      artifactKey: null,
      heldReason: "NOT_DELIVERABLE artifact=00000000-0000-4000-8000-0000000b0031 publishSequence=1: worked_example is held until an allow-list is ratified",
    });
    expect(view.resolve("ke_content_version", CV.nd)).toBeNull();
    // g1 is untouched on disk
    expect(listFiles(root).filter((f) => f.startsWith("000001/"))).toEqual(g1Files);
    await expect(loadGeneration(root, 1, (g1 as { manifestKey: string }).manifestKey)).resolves.toBeDefined();

    // a third run carries the NOT_DELIVERABLE entry forward unchanged (re-derived from its held reason)
    const extra = keResponse("concept-verbatim");
    const extraCv = { ...extra, contentVersionId: "00000000-0000-4000-8000-000000600041", artifactId: "00000000-0000-4000-8000-0000000c0041", deliveryBody: { ...extra.deliveryBody, artifactId: "00000000-0000-4000-8000-0000000c0041" } };
    extraCv.deliveryHash = sha256(keCanonicalJson(extraCv.deliveryBody));
    source.ok(extraCv.contentVersionId, extraCv);
    backbone.publish(KE_TYPE, keEvent(extraCv));
    const g3 = await run();
    expect(g3.status).toBe("MATERIALIZED");
    const third = (await loadCurrentGeneration(root)).view.manifest;
    expect(entryOf(third, CV.nd)).toEqual(entryOf(m, CV.nd));
    expect(entryOf(third, extraCv.contentVersionId).status).toBe("READY");
  });

  it("contentHash mismatch → incident: nothing sealed, no artifact written, cursor not advanced", async () => {
    const r = keResponse("concept-verbatim");
    const tampered = { ...r, contentHash: "f".repeat(64) };
    source.ok(r.contentVersionId, tampered);
    backbone.publish(KE_TYPE, keEvent(r));
    const pointerBefore = await readPointer(root);
    const filesBefore = listFiles(root);

    const outcome = await run();
    expect(outcome.status).toBe("INCIDENT");
    if (outcome.status !== "INCIDENT") return;
    expect(MATERIALIZER_EXIT_CODES.INCIDENT).toBe(3);
    expect(outcome.incident.kind).toBe("CONTENT_HASH_MISMATCH");
    expect(path.basename(outcome.incidentPath)).toMatch(/^2026-11-18T01-02-03\.004Z-CONTENT_HASH_MISMATCH\.json$/);
    const record = JSON.parse(fs.readFileSync(outcome.incidentPath, "utf8"));
    expect(record).toMatchObject({ kind: "CONTENT_HASH_MISMATCH", eventType: KE_TYPE, versionId: r.contentVersionId, currentGenerationId: (await loadCurrentGeneration(root)).view.generationId });

    expect(await readPointer(root)).toEqual(pointerBefore);
    expect(listFiles(root).filter((f) => !f.startsWith("incidents/"))).toEqual(filesBefore);
    const key = sha256(keCanonicalJson(tampered));
    expect(listFiles(root).some((f) => f.includes(key))).toBe(false);

    // the cursor did not advance: once the owner answers correctly the same event is materialized
    source.ok(r.contentVersionId, r);
    const retry = await run();
    expect(retry.status).toBe("MATERIALIZED");
    expect(entryOf((await loadCurrentGeneration(root)).view.manifest, r.contentVersionId).status).toBe("READY");
  });

  it("refuses a planted correct_answer / LEAK-CANARY sentinel (deliveryHash recomputed, so only the leak scan can catch it) and never writes it", async () => {
    // a verbatim block body is open below `body`, so only the leak scan can refuse these (the response stays valid)
    const plants: Array<[string, (body: Record<string, unknown>) => void]> = [
      ["forbidden key", (body) => (body.correct_answer = "W6M-PLANTED-ANSWER-VALUE")],
      ["sentinel value", (body) => (body.note = "W6M-LEAK-CANARY-SOLUTION")],
    ];
    for (const [name, plant] of plants) {
      fs.rmSync(root, { recursive: true, force: true });
      fs.cpSync(BAKED_GENERATIONS_DIR, root, { recursive: true });
      backbone = new FakeBackbone();
      source = new FakeSource();
      const r = keResponse("block-definition-verbatim-body");
      const planted = clone(r);
      plant(planted.deliveryBody.body!);
      planted.deliveryHash = sha256(keCanonicalJson(planted.deliveryBody));
      source.ok(r.contentVersionId, planted);
      backbone.publish(KE_TYPE, keEvent(r));

      const outcome = await run();
      expect(outcome, name).toMatchObject({ status: "INCIDENT", incident: { kind: "LEAK_SCAN_HIT" } });
      for (const file of listFiles(root)) {
        const text = fs.readFileSync(path.join(root, file), "utf8");
        expect(text, file).not.toContain("W6M-PLANTED-ANSWER-VALUE");
        expect(text, file).not.toContain("W6M-LEAK-CANARY");
      }
      expect(listFiles(root).some((f) => f.includes(sha256(keCanonicalJson(planted))))).toBe(false);
      expect(fs.readdirSync(root).filter((d) => /^\d{6}$/.test(d))).toEqual(["000000"]);
    }
  });

  it("rejects a QB answer whose rebuilt published body does not hash to contentHash (C24)", async () => {
    const v = qbGolden.vectors[0]!;
    const forged = clone(v.response);
    forged.artifact.stem = `${forged.artifact.stem} (forged)`;
    source.ok(v.response.questionVersionId, forged);
    backbone.publish(QB_TYPE, qbEvent(v));
    expect(await run()).toMatchObject({ status: "INCIDENT", incident: { kind: "CONTENT_HASH_MISMATCH", eventType: QB_TYPE } });
  });

  it("turns owner NOT_FOUND / INTEGRITY_FAILURE, identity drift, an invalid envelope and a version conflict into incidents", async () => {
    const cases: Array<[string, () => void]> = [
      ["OWNER_NOT_FOUND", () => backbone.publish(KE_TYPE, keEvent(keResponse("concept-verbatim")))],
      [
        "OWNER_INTEGRITY_FAILURE",
        () => {
          source.answers.set(CV.concept, { kind: "INTEGRITY_FAILURE", reason: "stored body does not hash" });
          backbone.publish(KE_TYPE, keEvent(keResponse("concept-verbatim")));
        },
      ],
      [
        "IDENTITY_MISMATCH",
        () => {
          const r = keResponse("concept-verbatim");
          source.ok(r.contentVersionId, { ...r, publishSequence: 2 });
          backbone.publish(KE_TYPE, keEvent(r));
        },
      ],
      ["ENVELOPE_INVALID", () => backbone.publish(KE_TYPE, { ...keEvent(keResponse("concept-verbatim")), producer: 42 } as never)],
    ];
    for (const [kind, seed] of cases) {
      fs.rmSync(root, { recursive: true, force: true });
      fs.cpSync(BAKED_GENERATIONS_DIR, root, { recursive: true });
      backbone = new FakeBackbone();
      source = new FakeSource();
      seed();
      const outcome = await run();
      expect(outcome, kind).toMatchObject({ status: "INCIDENT", incident: { kind } });
      expect(fs.readdirSync(root).filter((d) => /^\d{6}$/.test(d)), kind).toEqual(["000000"]);
    }

    // a version already in the generation re-published with a different identity
    fs.rmSync(root, { recursive: true, force: true });
    fs.cpSync(BAKED_GENERATIONS_DIR, root, { recursive: true });
    backbone = new FakeBackbone();
    source = new FakeSource();
    const r = keResponse("concept-verbatim");
    source.ok(r.contentVersionId, r);
    backbone.publish(KE_TYPE, keEvent(r));
    expect((await run()).status).toBe("MATERIALIZED");
    backbone.publish(KE_TYPE, keEvent({ ...r, contentHash: "e".repeat(64) }));
    expect(await run()).toMatchObject({ status: "INCIDENT", incident: { kind: "VERSION_CONFLICT" } });
  });

  it("refuses to build on a current generation that makes a learner_question public (incident, nothing sealed)", async () => {
    publishFirstBatch();
    expect((await run()).status).toBe("MATERIALIZED");
    const manifestPath = path.join(root, "000001", "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const lq = (manifest.entries as ManifestEntryLike[]).find((e) => e.artifactKind === "learner_question" && e.status === "READY")!;
    lq.visibility = "public";
    const text = keCanonicalJson(manifest);
    fs.writeFileSync(manifestPath, text);
    await switchPointer(root, { generationSequence: 1, manifestKey: sha256(text) }, { reason: "test: tampered visibility" });
    backbone.publish(KE_TYPE, keEvent(keResponse("concept-verbatim")));

    const outcome = await run();
    expect(outcome).toMatchObject({ status: "INCIDENT", incident: { kind: "CURRENT_GENERATION_INVALID" } });
    expect(fs.readdirSync(root).filter((d) => /^\d{6}$/.test(d))).toEqual(["000000", "000001"]);
  });

  it("source down → exit 5 with nothing written, while the served generation stays loadable and ready", async () => {
    publishFirstBatch();
    source.down = true;
    const before = listFiles(root);
    const outcome = await run();
    expect(outcome.status).toBe("SOURCE_UNAVAILABLE");
    expect(MATERIALIZER_EXIT_CODES[outcome.status]).toBe(5);
    expect(listFiles(root)).toEqual(before);
    const { view } = await loadCurrentGeneration(root);
    expect(staticGenerationSource(view).readiness()).toEqual({ ok: true });
    expect(view.resolve("catalog", "catalog")).not.toBeNull();

    // backbone down → exit 5 as well
    source.down = false;
    backbone.fail = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    expect(await run()).toMatchObject({ status: "SOURCE_UNAVAILABLE" });
    expect(listFiles(root)).toEqual(before);
  });

  it("pinned → exit 4 (rollback hold), and a held lock → nothing written", async () => {
    publishFirstBatch();
    const g0 = await readPointer(root);
    await switchPointer(root, g0, { reason: "test: rollback hold", pinned: true });
    const before = listFiles(root);
    const pinned = await run();
    expect(pinned.status).toBe("PINNED");
    expect(MATERIALIZER_EXIT_CODES[pinned.status]).toBe(4);
    expect(source.calls).toEqual([]);
    expect(listFiles(root)).toEqual(before);

    await switchPointer(root, g0, { reason: "test: unpin" });
    const lock = await acquireGenerationsLock(root, "test");
    try {
      const busy = await run();
      expect(busy.status).toBe("LOCK_HELD");
      expect(MATERIALIZER_EXIT_CODES[busy.status]).toBe(5);
      expect(fs.readdirSync(root).filter((d) => /^\d{6}$/.test(d))).toEqual(["000000"]);
    } finally {
      await lock.release();
    }
  });

  it("the reader module's import graph does not reach materializer/config.ts", () => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = fs.readFileSync(file, "utf8");
      for (const m of text.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+["'](\.[^"']+)["']/gm)) {
        const target = path.resolve(path.dirname(file), m[1]!.replace(/\.js$/, ".ts"));
        if (fs.existsSync(target)) visit(target);
      }
    };
    const readerFile = path.resolve(__dirname, "../materializer/platform-backbone-reader.ts");
    visit(readerFile);
    expect(seen.size).toBeGreaterThanOrEqual(1);
    expect([...seen].some((f) => f.replace(/\\/g, "/").endsWith("materializer/config.ts"))).toBe(false);
    expect(fs.readFileSync(readerFile, "utf8")).not.toMatch(/process\.env/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The HTTP owner-route adapter: paths, workload identity, status mapping
// ---------------------------------------------------------------------------------------------------------------------

describe("W6-M published-version HTTP client", () => {
  const KE_ID = "00000000-0000-4000-8000-000000600001";
  const QB_ID = "6b3ffea9-043e-3d4f-8c4a-938d5ee933ab";

  function clientAnswering(status: number, body: unknown, seen: Array<{ url: string; headers: Record<string, string> }> = []) {
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(url), headers: { ...(init?.headers as Record<string, string>) } });
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    return createPublishedVersionHttpClient({ baseUrl: "http://platform.test:8080/", serviceSecret: "w6m-secret", fetchImpl });
  }

  it("calls the two W6-S / W6-T routes as the content-api workload", async () => {
    const seen: Array<{ url: string; headers: Record<string, string> }> = [];
    const client = clientAnswering(200, { ok: true }, seen);
    await client.fetchKeContentVersionDelivery(KE_ID);
    await client.fetchLearnerQuestionArtifact(QB_ID);
    expect(seen.map((s) => s.url)).toEqual([
      `http://platform.test:8080/v1/internal/knowledge-engine/content-versions/${KE_ID}/delivery`,
      `http://platform.test:8080/v1/internal/question-bank/question-versions/${QB_ID}/learner-artifact`,
    ]);
    for (const s of seen) {
      expect(s.headers["x-service-caller"]).toBe("content-api");
      expect(s.headers["x-service-auth"]).toBe("w6m-secret");
    }
  });

  it("maps owner answers to fetch outcomes (fail closed: anything unexpected is UNAVAILABLE)", async () => {
    expect(await clientAnswering(200, { a: 1 }).fetchKeContentVersionDelivery(KE_ID)).toEqual({ kind: "OK", body: { a: 1 } });
    expect(await clientAnswering(200, "{not json").fetchKeContentVersionDelivery(KE_ID)).toEqual({ kind: "OK", body: undefined });
    // a 404 is NOT_FOUND only with the route's own unknown-version message (the real platform bodies, ApiError shape)
    const apiError404 = (message: string) => ({ code: "NOT_FOUND", category: "NOT_FOUND", message, requestId: "r", timestamp: "t" });
    expect(await clientAnswering(404, apiError404("No content version with that id.")).fetchKeContentVersionDelivery(KE_ID)).toEqual({ kind: "NOT_FOUND" });
    expect(await clientAnswering(404, apiError404("No published question version with that id.")).fetchLearnerQuestionArtifact(QB_ID)).toEqual({
      kind: "NOT_FOUND",
    });
    // the route flag off (default): PlatformExceptionHandler answers the SAME code NOT_FOUND — must be exit 5, not an incident
    const routeOff = await clientAnswering(404, apiError404("Route not found.")).fetchKeContentVersionDelivery(KE_ID);
    expect(routeOff.kind).toBe("UNAVAILABLE");
    expect((routeOff as { reason: string }).reason).toMatch(/not registered/);
    expect((await clientAnswering(404, apiError404("Route not found.")).fetchLearnerQuestionArtifact(QB_ID)).kind).toBe("UNAVAILABLE");
    // the other route's message, a bare code or a non-platform body never count as an unknown version
    expect((await clientAnswering(404, apiError404("No published question version with that id.")).fetchKeContentVersionDelivery(KE_ID)).kind).toBe("UNAVAILABLE");
    expect((await clientAnswering(404, { code: "NOT_FOUND" }).fetchKeContentVersionDelivery(KE_ID)).kind).toBe("UNAVAILABLE");
    expect((await clientAnswering(404, { status: 404, error: "Not Found" }).fetchKeContentVersionDelivery(KE_ID)).kind).toBe("UNAVAILABLE");
    expect(
      await clientAnswering(422, { code: "NOT_DELIVERABLE", message: "held", details: { reason: "BLOCK_TYPE_HELD" } }).fetchKeContentVersionDelivery(KE_ID),
    ).toEqual({ kind: "NOT_DELIVERABLE", reason: "BLOCK_TYPE_HELD" });
    expect((await clientAnswering(422, { code: "NOT_DELIVERABLE" }).fetchLearnerQuestionArtifact(QB_ID)).kind).toBe("UNAVAILABLE");
    expect((await clientAnswering(422, { code: "SOMETHING_ELSE" }).fetchKeContentVersionDelivery(KE_ID)).kind).toBe("UNAVAILABLE");
    expect(await clientAnswering(500, { code: "INTEGRITY_FAILURE", message: "The content version failed its integrity check." }).fetchKeContentVersionDelivery(KE_ID)).toEqual({
      kind: "INTEGRITY_FAILURE",
      reason: "The content version failed its integrity check.",
    });
    expect((await clientAnswering(500, { code: "INTERNAL_ERROR" }).fetchKeContentVersionDelivery(KE_ID)).kind).toBe("UNAVAILABLE");
    expect((await clientAnswering(403, { code: "FORBIDDEN" }).fetchLearnerQuestionArtifact(QB_ID)).kind).toBe("UNAVAILABLE");

    const throwing = createPublishedVersionHttpClient({
      baseUrl: "http://platform.test",
      serviceSecret: "w6m-secret",
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    expect(await throwing.fetchKeContentVersionDelivery(KE_ID)).toEqual({ kind: "UNAVAILABLE", reason: "owner route unreachable (TypeError)" });
    await expect(throwing.fetchKeContentVersionDelivery("NOT-A-UUID")).rejects.toThrow(/lowercase UUID/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The entry point (invocation contract): exit 6 / 4 / 5 through runMaterializerCli and a real child process
// ---------------------------------------------------------------------------------------------------------------------

const INPUTS = ["PLATFORM_EVENT_BACKBONE_DATABASE_URL", "CONTENT_API_PLATFORM_BASE_URL", "CONTENT_API_PLATFORM_SERVICE_SECRET", "CONTENT_GENERATIONS_DIR"] as const;
const DEAD_BACKBONE = "postgres://w6m:w6m@127.0.0.1:1/w6m_dead";

describe("W6-M materializer-index invocation contract", () => {
  let saved: Record<string, string | undefined>;
  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { stdout: (l: string) => out.push(l), stderr: (l: string) => err.push(l) } };
  };
  const setEnv = (values: Partial<Record<(typeof INPUTS)[number], string>>) => {
    for (const k of INPUTS) {
      if (values[k] === undefined) delete process.env[k];
      else process.env[k] = values[k];
    }
  };
  const full = () => ({
    PLATFORM_EVENT_BACKBONE_DATABASE_URL: DEAD_BACKBONE,
    CONTENT_API_PLATFORM_BASE_URL: "http://127.0.0.1:1",
    CONTENT_API_PLATFORM_SERVICE_SECRET: "w6m-test-secret",
    CONTENT_GENERATIONS_DIR: root,
  });

  beforeEach(() => {
    saved = Object.fromEntries(INPUTS.map((k) => [k, process.env[k]]));
  });
  afterEach(() => {
    for (const k of INPUTS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("each of the four inputs missing → exit 6 with nothing written (no lock, no connection)", async () => {
    const before = listFiles(root);
    const beforeTop = fs.readdirSync(root).sort();
    for (const missing of INPUTS) {
      setEnv({ ...full(), [missing]: undefined });
      const t = io();
      expect(await runMaterializerCli(t.io), missing).toBe(6);
      expect(t.err.join("\n"), missing).toContain(missing);
      expect(t.err.join("\n")).not.toContain("w6m-test-secret");
      expect(t.out).toEqual([]);
    }
    expect(listFiles(root)).toEqual(before);
    expect(fs.readdirSync(root).sort()).toEqual(beforeTop);
  });

  it("malformed inputs → exit 6 (the baked root, a relative root, a non-postgres backbone, a non-http base URL)", async () => {
    const cases: Array<Partial<ReturnType<typeof full>>> = [
      { CONTENT_GENERATIONS_DIR: BAKED_GENERATIONS_DIR },
      { CONTENT_GENERATIONS_DIR: "relative/generations" },
      { PLATFORM_EVENT_BACKBONE_DATABASE_URL: "mysql://127.0.0.1/x" },
      { PLATFORM_EVENT_BACKBONE_DATABASE_URL: "not a url" },
      { CONTENT_API_PLATFORM_BASE_URL: "ftp://127.0.0.1" },
      { CONTENT_API_PLATFORM_BASE_URL: "http://127.0.0.1:8080/?x=1" },
      { CONTENT_API_PLATFORM_SERVICE_SECRET: "   " },
    ];
    for (const c of cases) {
      setEnv({ ...full(), ...c });
      expect(await runMaterializerCli(io().io), JSON.stringify(c)).toBe(6);
    }
  });

  it("a pinned root → exit 4 before any backbone connection; an unreachable backbone → exit 5", async () => {
    const g0 = await readPointer(root);
    await switchPointer(root, g0, { reason: "test: pinned", pinned: true });
    setEnv(full());
    expect(await runMaterializerCli(io().io)).toBe(4);

    await switchPointer(root, g0, { reason: "test: unpinned" });
    const before = listFiles(root);
    const t = io();
    expect(await runMaterializerCli(t.io)).toBe(5);
    expect(t.out).toEqual([]);
    expect(listFiles(root)).toEqual(before);
  }, 30_000);

  it("the real entry module (child process) refuses with exit 6 when an input is missing and prints no MATERIALIZED line", () => {
    const tsxCli = path.join(repoRoot, "node_modules/tsx/dist/cli.mjs");
    expect(fs.existsSync(tsxCli)).toBe(true);
    const env: Record<string, string | undefined> = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...full() };
    delete env.CONTENT_API_PLATFORM_SERVICE_SECRET;
    const child = spawnSync(process.execPath, [tsxCli, path.join(repoRoot, "services/content-api/src/materializer-index.ts")], {
      cwd: repoRoot,
      env: env as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(child.status, child.stderr).toBe(6);
    expect(child.stdout).not.toContain(MATERIALIZED_STDOUT_PREFIX.trim());
    expect(child.stderr).toContain("CONTENT_API_PLATFORM_SERVICE_SECRET");
  }, 70_000);
});

