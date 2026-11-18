/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 2) — the generation writer and the generation comparison.
 *
 * Proves: put-if-absent is idempotent and refuses a hash conflict; a seal is atomic (staging → rename), never overwrites
 * a sequence and refuses a public secure-kind entry (D-W6-13) or an unput / unreferenced artifact; the pointer swap is
 * atomic under concurrent readers and records the previous manifest; READY/HELD entries resolve correctly; g0 vs g0
 * compares clean, a one-field mutation is reported with its logical key (function and CLI), and a known-difference rule
 * moves it out of the unexpected list.
 */

import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { artifactKeyOf, canonicalText } from "../delivery/artifact-key.js";
import { loadCurrentGeneration, loadGeneration, listGenerationSequences } from "../delivery/file-generation-store.js";
import { compareGenerationViews } from "../delivery/generation-store.js";
import {
  GenerationBuilder,
  putArtifact,
  removeStaleStaging,
  swapPointer,
  switchPointer,
  writeGeneration,
  type GenerationEntryInput,
} from "../delivery/generation-writer.js";
import { GenerationIntegrityError } from "../delivery/integrity.js";
import { DELIVERY_POINTER_VERSION, type DeliveryManifestEntry, type DeliveryPointer, type DeliveryTopicArtifact } from "../delivery/model.js";
import { parsePointer, pointerPath, withSharingRetry } from "../delivery/pointer.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G0_DIR = path.join(REPO_ROOT, "services/content-api/generations");
const run = promisify(execFile);
const temps: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const d = await mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(d);
  return d;
}

afterAll(async () => {
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toBeInstanceOf(GenerationIntegrityError);
  await expect(p).rejects.toMatchObject({ code });
};

const CV_ID = "11111111-1111-4111-8111-111111111111";
const QV_ID = "22222222-2222-4222-8222-222222222222";
const HELD_ID = "33333333-3333-4333-8333-333333333333";
const HASH = "a".repeat(64);

function syntheticEntries(): GenerationEntryInput[] {
  return [
    {
      artifactKind: "catalog",
      logicalKey: "catalog",
      body: { contentVersion: { version: "1.0.0", revision: "rev-test", totalQuestions: 0, totalTopics: 1 }, totalItems: 0, totalTopics: 1, subjects: [] },
    },
    {
      artifactKind: "topic",
      logicalKey: "t-1",
      body: { slug: "t-1", title: "Topic", subjectSlug: "s", subjectLabel: "S", itemCount: 0, sections: [{ step: 1, title: "x", rule: "y" }] },
    },
    { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: { items: [] } },
    {
      artifactKind: "ke_content_version",
      logicalKey: CV_ID,
      body: { contentVersionId: CV_ID, note: "synthetic" },
      sourceVersionId: CV_ID,
      sourcePublishSequence: 1,
      sourceContentHash: HASH,
      projectionVersion: "ke-delivery-v1",
    },
    {
      artifactKind: "learner_question",
      logicalKey: QV_ID,
      body: { questionVersionId: QV_ID, note: "synthetic" },
      sourceVersionId: QV_ID,
      sourcePublishSequence: 1,
      sourceContentHash: HASH,
    },
    {
      artifactKind: "ke_content_version",
      logicalKey: HELD_ID,
      body: null,
      sourceVersionId: HELD_ID,
      sourcePublishSequence: 2,
      sourceContentHash: HASH,
      projectionVersion: "ke-delivery-v1",
      status: "HELD",
      heldReason: "NOT_DELIVERABLE: owner answered not deliverable",
    },
  ];
}

const baseSeal = {
  parentManifestKey: null,
  createdAt: "2026-11-13T00:00:00.000Z",
  origin: "MATERIALIZED" as const,
  sources: { studyContentRevision: "rev-test", backbone: null },
};

describe("W6-A writer: put-if-absent artifacts", () => {
  it("putting the same body twice writes one file; the second put is a no-op", async () => {
    const dir = await tempDir("w6a-put-");
    const body = { b: 2, a: [1, "ç"] };
    const first = await putArtifact(dir, "public", body);
    const second = await putArtifact(dir, "public", { a: [1, "ç"], b: 2 }); // same JSON value, different member order
    expect(first).toEqual({ artifactKey: artifactKeyOf(body), written: true });
    expect(second).toEqual({ artifactKey: first.artifactKey, written: false });
    expect(await readdir(path.join(dir, "artifacts"))).toEqual([`${first.artifactKey}.json`]);
    expect(await readFile(path.join(dir, "artifacts", `${first.artifactKey}.json`), "utf8")).toBe(canonicalText(body));
  });

  it("same key with different bytes on disk is refused: ARTIFACT_HASH_CONFLICT", async () => {
    const dir = await tempDir("w6a-conflict-");
    const { artifactKey } = await putArtifact(dir, "secure", { x: 1 });
    await writeFile(path.join(dir, "secure", `${artifactKey}.json`), '{"x":2}', "utf8");
    await expectCode(putArtifact(dir, "secure", { x: 1 }), "ARTIFACT_HASH_CONFLICT");
  });
});

describe("W6-A writer: sealing", () => {
  it("writeGeneration seals a loadable generation; READY resolves, HELD never resolves; secure kinds are secure", async () => {
    const root = await tempDir("w6a-seal-");
    const sealed = await writeGeneration(root, { generationSequence: 1, ...baseSeal, entries: syntheticEntries() });
    expect(sealed.generationId).toBe(`g1-${sealed.manifestKey.slice(0, 12)}`);
    const view = await loadGeneration(root, 1, sealed.manifestKey);
    expect(view.generationId).toBe(sealed.generationId);
    expect(view.manifest.entries.map((e) => `${e.artifactKind}/${e.logicalKey}`)).toEqual([
      "catalog/catalog",
      `ke_content_version/${CV_ID}`,
      `ke_content_version/${HELD_ID}`,
      `learner_question/${QV_ID}`,
      "secure_game_pool/secure_game_pool",
      "topic/t-1",
    ]);
    expect(view.resolve("ke_content_version", CV_ID)?.artifact.visibility).toBe("public");
    expect(view.resolve("ke_content_version", HELD_ID)).toBeNull();
    expect(view.resolve("learner_question", QV_ID)?.artifact.visibility).toBe("secure");
    expect(view.manifest.entries.find((e) => e.logicalKey === QV_ID)?.visibility).toBe("secure");
    expect(await listGenerationSequences(root)).toEqual([1]);
    expect((await readdir(root)).filter((n) => n.startsWith(".staging-"))).toEqual([]);
  });

  it("HELD bytes are verified and kept but never servable: getArtifact returns only artifacts named by a READY entry", async () => {
    const root = await tempDir("w6a-held-bytes-");
    const entries = syntheticEntries();
    const heldBody = { contentVersionId: HELD_ID, note: "withheld verified bytes" };
    entries[5] = { ...entries[5]!, body: heldBody }; // the HELD entry now names real bytes
    const sealed = await writeGeneration(root, { generationSequence: 1, ...baseSeal, entries });
    const heldKey = artifactKeyOf(heldBody);
    expect(sealed.manifest.entries.find((e) => e.logicalKey === HELD_ID)?.artifactKey).toBe(heldKey);
    const view = await loadGeneration(root, 1, sealed.manifestKey); // the HELD bytes were still verified on load
    expect(view.resolve("ke_content_version", HELD_ID)).toBeNull();
    expect(view.getArtifact(heldKey)).toBeNull();
    const readyKey = view.resolve("ke_content_version", CV_ID)!.entry.artifactKey!;
    expect(view.getArtifact(readyKey)?.artifactKey).toBe(readyKey);
  });

  it("a topic entry whose logicalKey is not its artifact's slug fails the load: MANIFEST_INVALID", async () => {
    const root = await tempDir("w6a-slug-");
    const entries = syntheticEntries();
    entries[1] = { ...entries[1]!, logicalKey: "t-2" }; // body.slug stays "t-1"
    const sealed = await writeGeneration(root, { generationSequence: 1, ...baseSeal, entries });
    await expectCode(loadGeneration(root, 1, sealed.manifestKey), "MANIFEST_INVALID");
  });

  it("a manifest createdAt naming an impossible date is refused at seal: MANIFEST_INVALID", async () => {
    const root = await tempDir("w6a-date-");
    await expectCode(
      writeGeneration(root, { generationSequence: 1, ...baseSeal, createdAt: "2026-13-45T00:00:00.000Z", entries: syntheticEntries() }),
      "MANIFEST_INVALID",
    );
    expect(await listGenerationSequences(root)).toEqual([]);
  });

  it("an existing sequence is never overwritten: GENERATION_EXISTS", async () => {
    const root = await tempDir("w6a-exists-");
    await writeGeneration(root, { generationSequence: 2, ...baseSeal, entries: syntheticEntries() });
    await expectCode(writeGeneration(root, { generationSequence: 2, ...baseSeal, entries: syntheticEntries() }), "GENERATION_EXISTS");
  });

  it("a racing writer that seals the same sequence first makes the later seal fail with GENERATION_EXISTS and leaves no staging", async () => {
    const root = await tempDir("w6a-race-");
    const late = await GenerationBuilder.begin(root, 3); // passes the begin-time existence check
    const lateBody = syntheticEntries()[0]!.body;
    const { artifactKey } = await late.putArtifact("public", lateBody);
    await writeGeneration(root, { generationSequence: 3, ...baseSeal, entries: syntheticEntries() }); // the racer wins
    const entry: DeliveryManifestEntry = {
      artifactKind: "catalog",
      logicalKey: "catalog",
      visibility: "public",
      artifactKey,
      sourceVersionId: null,
      sourcePublishSequence: null,
      sourceContentHash: null,
      projectionVersion: null,
      status: "READY",
      heldReason: null,
    };
    await expectCode(late.seal({ ...baseSeal, entries: [entry] }), "GENERATION_EXISTS");
    expect((await readdir(root)).filter((n) => n.startsWith(".staging-"))).toEqual([]);
    expect(await listGenerationSequences(root)).toEqual([3]);
  });

  it("a public learner_question / secure_game_pool entry is refused at seal (D-W6-13): VISIBILITY_VIOLATION", async () => {
    const root = await tempDir("w6a-vis-");
    const builder = await GenerationBuilder.begin(root, 3);
    const { artifactKey } = await builder.putArtifact("public", { questionVersionId: QV_ID });
    const entry: DeliveryManifestEntry = {
      artifactKind: "learner_question",
      logicalKey: QV_ID,
      visibility: "public",
      artifactKey,
      sourceVersionId: QV_ID,
      sourcePublishSequence: 1,
      sourceContentHash: HASH,
      projectionVersion: null,
      status: "READY",
      heldReason: null,
    };
    await expectCode(builder.seal({ ...baseSeal, entries: [entry] }), "VISIBILITY_VIOLATION");
    await builder.abort();
    expect(await listGenerationSequences(root)).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });

  it("an entry whose artifact was put with the other visibility, or never put, is refused; an unreferenced put is refused", async () => {
    const root = await tempDir("w6a-ref-");
    const topicBody: DeliveryTopicArtifact = { slug: "t", title: "T", subjectSlug: "s", subjectLabel: "S", itemCount: 0, sections: [] };
    const topic = (artifactKey: string): DeliveryManifestEntry => ({
      artifactKind: "topic",
      logicalKey: "t",
      visibility: "public",
      artifactKey,
      sourceVersionId: null,
      sourcePublishSequence: null,
      sourceContentHash: null,
      projectionVersion: null,
      status: "READY",
      heldReason: null,
    });
    const a = await GenerationBuilder.begin(root, 4);
    const put = await a.putArtifact("secure", topicBody);
    await expectCode(a.seal({ ...baseSeal, entries: [topic(put.artifactKey)] }), "VISIBILITY_VIOLATION");
    await a.abort();
    const b = await GenerationBuilder.begin(root, 4);
    await expectCode(b.seal({ ...baseSeal, entries: [topic("b".repeat(64))] }), "ARTIFACT_MISSING");
    await b.abort();
    const c = await GenerationBuilder.begin(root, 4);
    await c.putArtifact("public", { stray: true });
    await expectCode(c.seal({ ...baseSeal, entries: [] }), "MANIFEST_INVALID");
    await c.abort();
    expect(await listGenerationSequences(root)).toEqual([]);
  });

  it("writeGeneration aborts its staging directory on failure; removeStaleStaging clears crash leftovers", async () => {
    const root = await tempDir("w6a-abort-");
    const bad = syntheticEntries();
    bad[1] = { ...bad[1]!, logicalKey: "" }; // invalid logicalKey
    await expectCode(writeGeneration(root, { generationSequence: 5, ...baseSeal, entries: bad }), "MANIFEST_INVALID");
    expect(await readdir(root)).toEqual([]);
    const left = await GenerationBuilder.begin(root, 6); // simulate a crash: never sealed nor aborted
    await left.putArtifact("public", { y: 1 });
    expect((await removeStaleStaging(root)).length).toBe(1);
    expect(await readdir(root)).toEqual([]);
  });
});

describe("W6-A writer: atomic pointer swap", () => {
  it("switchPointer records the previous manifest; concurrent readers only ever see a whole valid pointer", async () => {
    const root = await tempDir("w6a-ptr-");
    const g1 = await writeGeneration(root, { generationSequence: 1, ...baseSeal, entries: syntheticEntries() });
    const entries2 = syntheticEntries();
    entries2[1] = { ...entries2[1]!, body: { ...(entries2[1]!.body as object), title: "Topic v2" } };
    const g2 = await writeGeneration(root, { generationSequence: 2, ...baseSeal, parentManifestKey: g1.manifestKey, entries: entries2 });

    const p1 = await switchPointer(root, g1, { reason: "test: first", switchedAt: "2026-11-13T00:00:01.000Z" });
    expect(p1.previousManifestKey).toBeNull();
    const p2 = await switchPointer(root, g2, { reason: "test: second" });
    expect(p2.previousManifestKey).toBe(g1.manifestKey);
    expect(p2.pinned).toBe(false);
    expect((await loadCurrentGeneration(root)).view.generationId).toBe(g2.generationId);

    const valid = new Set([g1.manifestKey, g2.manifestKey]);
    let stop = false;
    let reads = 0;
    const seen: string[] = [];
    const reader = (async () => {
      while (!stop) {
        // a transient Windows sharing violation is retried (never a torn read); ENOENT would fail the test
        const text = await withSharingRetry(() => readFile(pointerPath(root), "utf8"));
        const p = parsePointer(text); // throws on a torn / partial file
        seen.push(p.manifestKey);
        reads += 1;
        // poll every ~50 ms (E's resolver polls every 200 ms+); a reader that never closes the file would starve a
        // Windows rename, which is not a torn read but an unrealistic load. 10 ms starved the rename for > 15 s on a
        // loaded Windows host (W6 evidence run, WAVE6 §7 R3-1); 50 ms still interleaves many reads with the 40 swaps.
        await new Promise((r) => setTimeout(r, 50));
      }
    })();
    try {
      for (let i = 0; i < 40; i++) {
        const target = i % 2 === 0 ? g1 : g2;
        await switchPointer(root, target, { reason: `test: swap ${i}`, pinned: i === 39 });
      }
    } finally {
      stop = true;
      await reader;
    }
    expect(seen.every((k) => valid.has(k))).toBe(true);
    expect(reads).toBeGreaterThan(0);
    const last = parsePointer(await readFile(pointerPath(root), "utf8"));
    expect(last.pinned).toBe(true);
    expect(last.manifestKey).toBe(g2.manifestKey);
    // no temp file is left behind
    expect((await readdir(root)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });

  it("swapPointer refuses an invalid pointer and leaves the old one in place", async () => {
    const root = await tempDir("w6a-ptr-bad-");
    const g1 = await writeGeneration(root, { generationSequence: 1, ...baseSeal, entries: syntheticEntries() });
    const good: DeliveryPointer = {
      pointerVersion: DELIVERY_POINTER_VERSION,
      generationSequence: 1,
      manifestKey: g1.manifestKey,
      previousManifestKey: null,
      pinned: false,
      switchedAt: "2026-11-13T00:00:00.000Z",
      reason: "test",
    };
    await swapPointer(root, good);
    await expectCode(swapPointer(root, { ...good, manifestKey: "nope" }), "POINTER_INVALID");
    expect(parsePointer(await readFile(pointerPath(root), "utf8"))).toEqual(good);
  });
});

describe("W6-A compare-generations", () => {
  it("g0 vs g0 = no differences", async () => {
    const { view } = await loadCurrentGeneration(G0_DIR);
    const report = compareGenerationViews(view, view);
    expect(report.differences).toEqual([]);
    expect(report.known).toEqual([]);
  });

  it("a one-field mutation is reported with its logical key and body path; a known-difference rule moves it out", async () => {
    const root = await tempDir("w6a-cmp-");
    await cp(G0_DIR, root, { recursive: true });
    const { view: g0 } = await loadCurrentGeneration(root);
    const target = g0.manifest.entries.find((e) => e.artifactKind === "topic")!;
    const entries: GenerationEntryInput[] = g0.manifest.entries.map((e) => {
      const body = g0.getArtifact(e.artifactKey!)!.body as Record<string, unknown>;
      return {
        artifactKind: e.artifactKind,
        logicalKey: e.logicalKey,
        body: e.logicalKey === target.logicalKey ? { ...body, title: `${String(body.title)} (mutated)` } : body,
      };
    });
    const g1 = await writeGeneration(root, {
      generationSequence: 1,
      parentManifestKey: g0.manifestKey,
      createdAt: "2026-11-13T00:00:00.000Z",
      origin: "MATERIALIZED",
      sources: g0.manifest.sources,
      entries,
    });
    const v1 = await loadGeneration(root, 1, g1.manifestKey);
    const report = compareGenerationViews(g0, v1);
    expect(report.differences).toEqual([
      { artifactKind: "topic", logicalKey: target.logicalKey, type: "ARTIFACT_CHANGED", fields: ["artifactKey"], bodyPaths: ["$.title"] },
    ]);
    const known = compareGenerationViews(g0, v1, [{ artifactKind: "topic", logicalKey: target.logicalKey, reason: "test: title edit" }]);
    expect(known.differences).toEqual([]);
    expect(known.known.map((d) => [d.logicalKey, d.knownReason])).toEqual([[target.logicalKey, "test: title edit"]]);

    // the thin CLI reports the same difference and exits 1 (0 for identical generations)
    const tsxCli = path.join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs");
    const cli = "scripts/content-delivery/compare-generations.ts";
    const same = await run(process.execPath, [tsxCli, cli, "--root", root, "--from", "0", "--to", "0"], { cwd: REPO_ROOT, timeout: 120_000 });
    expect(JSON.parse(same.stdout).differences).toEqual([]);
    const diff = await run(process.execPath, [tsxCli, cli, "--root", root, "--from", "0", "--to", "1"], { cwd: REPO_ROOT, timeout: 120_000 }).then(
      () => {
        throw new Error("expected exit 1");
      },
      (err: { code: number; stdout: string }) => err,
    );
    expect(diff.code).toBe(1);
    expect(JSON.parse(diff.stdout).differences.map((d: { logicalKey: string }) => d.logicalKey)).toEqual([target.logicalKey]);
  }, 240_000);
});
