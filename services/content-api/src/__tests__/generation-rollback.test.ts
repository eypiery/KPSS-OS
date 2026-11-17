/**
 * W6-E (WAVE6_EXECUTION_BRIEF §4 W6-E; roadmap §M16 Rollback row) — the generation resolver and rollback = repoint.
 *
 * On temp roots holding a copy of the baked g0 plus a synthetic g1 (one topic retitled) and a corrupt g2:
 *   - resolver: startup loads + verifies the pointed generation; a repoint to g1 is verified and swapped in; a CLI rollback
 *     returns to g0 (pinned); a corrupt g2 is refused, the last good generation keeps serving and the refusal is counted
 *     (metric, code only — no identifier in any key); a pin-only pointer change is adopted without reloading; a missing
 *     root / pointer / corrupt generation at startup leaves nothing servable (readiness not ok, never an empty catalog)
 *     and the resolver recovers once a valid pointer appears;
 *   - HTTP, through the real wiring `startContentApi(process.env)` (needs W6-D's store-backed routes): pointer → g1 serves
 *     g1; rollback → g0 responses byte-equal to the earlier g0 responses; corrupt g2 refused while serving stays byte-equal;
 *     a missing generations root at startup still listens and answers `/health/ready` 503 and the legacy routes 503
 *     (W6-X0 `serve` exemption, W6-X Group 1 bite).
 */

import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { runDeliveryGenerationCli, type CliIo } from "../delivery-generation-cli.js";
import { loadGeneration } from "../delivery/file-generation-store.js";
import { createGenerationResolver, type GenerationResolver } from "../delivery/generation-resolver.js";
import { switchPointer, swapPointer, writeGeneration, type SealedGeneration } from "../delivery/generation-writer.js";
import type { DeliveryManifestEntry } from "../delivery/model.js";
import { BAKED_GENERATIONS_DIR, generationDir, readPointer } from "../delivery/pointer.js";
import { startContentApi } from "../index.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const temps: string[] = [];
const resolvers: GenerationResolver[] = [];

afterEach(() => {
  for (const r of resolvers.splice(0)) r.stop();
});

afterAll(async () => {
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

async function tempDir(prefix: string): Promise<string> {
  const d = await mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(d);
  return d;
}

const SILENT_IO: CliIo = { out: () => undefined, err: () => undefined };

/** Sets env keys for one block and restores them (in-process `loadConfig()` reads `process.env`). */
async function withEnv<T>(vars: Record<string, string | undefined>, body: () => Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return await body();
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

function cli(root: string, ...argv: string[]): Promise<number> {
  return withEnv({ CONTENT_GENERATIONS_DIR: root }, () => runDeliveryGenerationCli(argv, SILENT_IO));
}

interface TestRoot {
  root: string;
  g0: { generationSequence: number; manifestKey: string; generationId: string };
  g1: SealedGeneration;
  retitledSlug: string;
  retitledTitle: string;
}

/** Writes generation `seq` = g0 with one topic retitled (topic artifact + its catalog listing). */
async function writeRetitled(root: string, seq: number, slug: string, suffix: string): Promise<{ sealed: SealedGeneration; title: string }> {
  const g0 = await loadGeneration(root, 0);
  let title = "";
  const retitle = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(retitle);
    if (value && typeof value === "object") {
      const o = { ...(value as Record<string, unknown>) };
      for (const k of Object.keys(o)) o[k] = retitle(o[k]);
      if (o.slug === slug && typeof o.title === "string") {
        o.title = `${o.title} ${suffix}`;
        title = o.title as string;
      }
      return o;
    }
    return value;
  };
  const entries = g0.manifest.entries.map((e: Readonly<DeliveryManifestEntry>) => {
    const artifact = e.artifactKey ? g0.getArtifact(e.artifactKey) : null;
    const body: unknown = artifact ? JSON.parse(artifact.canonicalText) : null;
    const changed = e.artifactKind === "topic" || e.artifactKind === "catalog" ? retitle(body) : body;
    return {
      artifactKind: e.artifactKind,
      logicalKey: e.logicalKey,
      body: changed,
      sourceVersionId: e.sourceVersionId,
      sourcePublishSequence: e.sourcePublishSequence,
      sourceContentHash: e.sourceContentHash,
      projectionVersion: e.projectionVersion,
      status: e.status,
      heldReason: e.heldReason,
    };
  });
  const sealed = await writeGeneration(root, {
    generationSequence: seq,
    parentManifestKey: g0.manifestKey,
    createdAt: "2026-11-18T00:00:00.000Z",
    origin: "MATERIALIZED",
    sources: { studyContentRevision: g0.manifest.sources.studyContentRevision, backbone: null },
    entries,
  });
  expect(title).toContain(suffix);
  return { sealed, title };
}

/** A temp copy of the baked g0 plus a sealed g1 (not pointed at). */
async function makeRoot(prefix: string): Promise<TestRoot> {
  const root = await tempDir(prefix);
  await cp(BAKED_GENERATIONS_DIR, root, { recursive: true });
  const pointer = await readPointer(root);
  const g0view = await loadGeneration(root, 0, pointer.manifestKey);
  const retitledSlug = g0view.manifest.entries.find((e) => e.artifactKind === "topic")!.logicalKey;
  const { sealed: g1, title } = await writeRetitled(root, 1, retitledSlug, "(g1)");
  return {
    root,
    g0: { generationSequence: 0, manifestKey: g0view.manifestKey, generationId: g0view.generationId },
    g1,
    retitledSlug,
    retitledTitle: title,
  };
}

/** Writes g2 (another retitle) and then corrupts one byte of its retitled topic artifact on disk. */
async function writeCorruptG2(t: TestRoot): Promise<SealedGeneration> {
  const { sealed } = await writeRetitled(t.root, 2, t.retitledSlug, "(g2)");
  const entry = sealed.manifest.entries.find((e) => e.artifactKind === "topic" && e.logicalKey === t.retitledSlug)!;
  const file = path.join(generationDir(t.root, 2), "artifacts", `${entry.artifactKey}.json`);
  const text = await readFile(file, "utf8");
  await writeFile(file, text.replace("(g2)", "(gX)"), "utf8");
  return sealed;
}

function newResolver(root: string): GenerationResolver {
  const r = createGenerationResolver({ root, pollMs: 60_000 });
  resolvers.push(r);
  return r;
}

const IDENTIFIER_IN_METRIC = /[0-9a-f]{12}|g\d+-/;

describe("W6-E generation resolver (rollback = repoint)", () => {
  it("serves g0, swaps to a verified g1, rolls back to g0 via the CLI (pinned), refuses a corrupt g2 and keeps serving", async () => {
    const t = await makeRoot("w6e-resolver-");
    const resolver = newResolver(t.root);
    await resolver.start();
    expect(resolver.readiness()).toEqual({ ok: true });
    expect(resolver.current()?.generationId).toBe(t.g0.generationId);
    expect(resolver.metrics()).toEqual({ generation_loaded: 1 });

    await switchPointer(t.root, t.g1, { reason: "test: repoint to g1" });
    expect(await resolver.refresh()).toEqual({ kind: "swapped", from: t.g0.generationId, to: t.g1.generationId });
    expect(resolver.current()?.generationId).toBe(t.g1.generationId);
    const g1Topic = resolver.current()!.resolve("topic", t.retitledSlug)!.artifact.body as { title: string };
    expect(g1Topic.title).toBe(t.retitledTitle);
    expect(await resolver.refresh()).toEqual({ kind: "unchanged" });

    expect(await cli(t.root, "rollback")).toBe(0);
    expect(await resolver.refresh()).toEqual({ kind: "swapped", from: t.g1.generationId, to: t.g0.generationId });
    expect(resolver.current()?.generationId).toBe(t.g0.generationId);
    expect(resolver.pointer()?.pinned).toBe(true);
    const g0Topic = resolver.current()!.resolve("topic", t.retitledSlug)!.artifact.body as { title: string };
    expect(g0Topic.title).not.toContain("(g1)");

    const g2 = await writeCorruptG2(t);
    await switchPointer(t.root, g2, { reason: "test: repoint to a corrupt g2" });
    expect(await resolver.refresh()).toEqual({ kind: "rejected", code: "ARTIFACT_HASH_MISMATCH" });
    expect(await resolver.refresh()).toEqual({ kind: "rejected", code: "ARTIFACT_HASH_MISMATCH" });
    expect(resolver.current()?.generationId).toBe(t.g0.generationId);
    expect(resolver.readiness()).toEqual({ ok: true });
    const metrics = resolver.metrics();
    expect(metrics).toEqual({
      "candidate_rejected:ARTIFACT_HASH_MISMATCH": 2,
      generation_loaded: 1,
      generation_swapped: 2,
    });
    for (const key of Object.keys(metrics)) expect(key).not.toMatch(IDENTIFIER_IN_METRIC);
  });

  it("logs a refused candidate once per distinct candidate, never with content, and forwards metrics without identifiers", async () => {
    const t = await makeRoot("w6e-resolver-log-");
    const warnings: Array<{ event: string; meta?: Record<string, unknown> }> = [];
    const forwarded: Array<{ event: string; code: string | null }> = [];
    const resolver = createGenerationResolver({
      root: t.root,
      pollMs: 60_000,
      logger: { info: () => undefined, error: () => undefined, warn: (event, meta) => warnings.push({ event, meta }) },
      onMetric: (m) => forwarded.push({ ...m }),
    });
    resolvers.push(resolver);
    await resolver.start();
    const g2 = await writeCorruptG2(t);
    await switchPointer(t.root, g2, { reason: "test: corrupt" });
    await resolver.refresh();
    await resolver.refresh();
    await resolver.refresh();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.event).toBe("content_generation_candidate_rejected");
    expect(warnings[0]!.meta).toMatchObject({ code: "ARTIFACT_HASH_MISMATCH", keepsServing: t.g0.generationId });
    expect(JSON.stringify(warnings)).not.toContain("(gX)");
    expect(forwarded).toEqual([
      { event: "generation_loaded", code: null },
      { event: "candidate_rejected", code: "ARTIFACT_HASH_MISMATCH" },
      { event: "candidate_rejected", code: "ARTIFACT_HASH_MISMATCH" },
      { event: "candidate_rejected", code: "ARTIFACT_HASH_MISMATCH" },
    ]);
  });

  it("adopts a pin-only pointer change without reloading the generation", async () => {
    const t = await makeRoot("w6e-resolver-pin-");
    const resolver = newResolver(t.root);
    await resolver.start();
    const before = resolver.current();
    const pointer = await readPointer(t.root);
    await swapPointer(t.root, { ...pointer, pinned: true });
    expect(await resolver.refresh()).toEqual({ kind: "pointer_updated" });
    expect(resolver.current()).toBe(before);
    expect(resolver.pointer()?.pinned).toBe(true);
    expect(resolver.metrics()).toEqual({ generation_loaded: 1 });
  });

  it("missing root, missing pointer or corrupt generation at startup → nothing servable (readiness not ok, current null), then recovers", async () => {
    const parent = await tempDir("w6e-resolver-missing-");
    const missingRoot = path.join(parent, "does-not-exist");
    const r1 = newResolver(missingRoot);
    await expect(r1.start()).resolves.toBeUndefined();
    expect(r1.current()).toBeNull();
    expect(r1.readiness()).toEqual({ ok: false, message: "no servable content generation (POINTER_MISSING)" });
    expect(r1.metrics()).toEqual({ "generation_unavailable:POINTER_MISSING": 1 });
    // recovery: a valid root appears at that path
    await cp(BAKED_GENERATIONS_DIR, missingRoot, { recursive: true });
    const outcome = await r1.refresh();
    expect(outcome.kind).toBe("loaded");
    expect(r1.readiness()).toEqual({ ok: true });

    const t = await makeRoot("w6e-resolver-nopointer-");
    await rm(path.join(t.root, "CURRENT.json"));
    const r2 = newResolver(t.root);
    await r2.start();
    expect(r2.current()).toBeNull();
    expect(r2.readiness().ok).toBe(false);

    const t3 = await makeRoot("w6e-resolver-corrupt-start-");
    const g2 = await writeCorruptG2(t3);
    await switchPointer(t3.root, g2, { reason: "test: corrupt at startup" });
    const r3 = newResolver(t3.root);
    await r3.start();
    expect(r3.current()).toBeNull();
    expect(r3.readiness()).toEqual({ ok: false, message: "no servable content generation (ARTIFACT_HASH_MISMATCH)" });

    const t4 = await makeRoot("w6e-resolver-badpointer-");
    await writeFile(path.join(t4.root, "CURRENT.json"), "{not json", "utf8");
    const r4 = newResolver(t4.root);
    await r4.start();
    expect(r4.current()).toBeNull();
    expect(r4.readiness()).toEqual({ ok: false, message: "no servable content generation (POINTER_INVALID)" });
  });

  it("polls on its own timer and stops cleanly", async () => {
    const t = await makeRoot("w6e-resolver-timer-");
    const resolver = createGenerationResolver({ root: t.root, pollMs: 25 });
    resolvers.push(resolver);
    await resolver.start();
    await switchPointer(t.root, t.g1, { reason: "test: timer repoint" });
    const deadline = Date.now() + 10_000;
    while (resolver.current()?.generationId !== t.g1.generationId && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(resolver.current()?.generationId).toBe(t.g1.generationId);
    resolver.stop();
    expect(await resolver.refresh()).toEqual({ kind: "stopped" });
    expect(() => createGenerationResolver({ root: t.root, pollMs: 0 })).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// HTTP through the real wiring (W6-D's store-backed routes)
// ---------------------------------------------------------------------------------------------------------------------

const CAPTURE_PATHS = (slug: string, subject: string) => [
  "/v1/content/version",
  "/v1/content/catalog",
  "/v1/subjects",
  `/v1/subjects/${encodeURIComponent(subject)}/topics`,
  `/v1/topics/${encodeURIComponent(slug)}`,
  "/v1/topics/w6e-unknown-topic-slug",
];

async function capture(baseUrl: string, paths: readonly string[]): Promise<Record<string, { status: number; body: string }>> {
  const out: Record<string, { status: number; body: string }> = {};
  for (const p of paths) {
    const res = await fetch(`${baseUrl}${p}`);
    let body = await res.text();
    if (res.status >= 400) {
      // C11 rule 3: error envelopes carry a timestamp and a request id that differ per call
      const parsed = JSON.parse(body) as { error?: Record<string, unknown> };
      if (parsed.error) {
        delete parsed.error.timestamp;
        delete parsed.error.requestId;
      }
      body = JSON.stringify(parsed);
    }
    out[p] = { status: res.status, body };
  }
  const meta = (await (await fetch(`${baseUrl}/v1/meta`)).json()) as Record<string, unknown>;
  delete meta.uptimeSeconds;
  out["/v1/meta"] = { status: 200, body: JSON.stringify(meta) };
  return out;
}

async function servedGenerationId(baseUrl: string): Promise<string | null> {
  const res = await fetch(`${baseUrl}/v1/content/version`);
  if (res.status !== 200) return null;
  return ((await res.json()) as { generationId?: string }).generationId ?? null;
}

async function waitForGeneration(baseUrl: string, generationId: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    if ((await servedGenerationId(baseUrl)) === generationId) return;
    if (Date.now() > deadline) throw new Error(`content-api did not switch to ${generationId} within 10 s`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

const SERVE_ENV = { CONTENT_GENERATION_POLL_MS: "50", CONTENT_API_PORT: "0", CONTENT_API_HOST: "127.0.0.1" };

describe("W6-E rollback over HTTP (startContentApi wiring, W6-D store-backed routes)", () => {
  let t: TestRoot;
  let subjectSlug: string;

  beforeAll(async () => {
    t = await makeRoot("w6e-http-");
    const catalog = (await loadGeneration(t.root, 0)).resolve("catalog", "catalog")!.artifact.body as {
      subjects: Array<{ slug: string; topics: Array<{ slug: string }> }>;
    };
    subjectSlug = catalog.subjects.find((s) => s.topics.some((x) => x.slug === t.retitledSlug))!.slug;
  });

  it("pointer → g1 serves g1; rollback → g0 byte-equal to the earlier g0 responses; corrupt g2 refused, serving unchanged", async () => {
    const paths = CAPTURE_PATHS(t.retitledSlug, subjectSlug);
    await withEnv({ ...SERVE_ENV, CONTENT_GENERATIONS_DIR: t.root }, async () => {
      const api = await startContentApi(process.env);
      try {
        expect((await fetch(`${api.baseUrl}/health/ready`)).status).toBe(200);
        expect(await servedGenerationId(api.baseUrl)).toBe(t.g0.generationId);
        const g0Responses = await capture(api.baseUrl, paths);
        for (const p of paths.slice(0, 5)) expect(g0Responses[p]!.status, p).toBe(200);
        expect(g0Responses["/v1/topics/w6e-unknown-topic-slug"]!.status).toBe(404);

        await switchPointer(t.root, t.g1, { reason: "test: repoint to g1" });
        await waitForGeneration(api.baseUrl, t.g1.generationId);
        const topic = (await (await fetch(`${api.baseUrl}/v1/topics/${encodeURIComponent(t.retitledSlug)}`)).json()) as { title: string };
        expect(topic.title).toBe(t.retitledTitle);
        const g1Responses = await capture(api.baseUrl, paths);
        expect(g1Responses).not.toEqual(g0Responses);

        expect(await cli(t.root, "rollback")).toBe(0);
        expect((await readPointer(t.root)).pinned).toBe(true);
        await waitForGeneration(api.baseUrl, t.g0.generationId);
        expect(await capture(api.baseUrl, paths)).toEqual(g0Responses);

        const g2 = await writeCorruptG2(t);
        await switchPointer(t.root, g2, { reason: "test: repoint to a corrupt g2" });
        await new Promise((r) => setTimeout(r, 500)); // ≥ 10 poll intervals
        expect(await servedGenerationId(api.baseUrl)).toBe(t.g0.generationId);
        expect(await capture(api.baseUrl, paths)).toEqual(g0Responses);
        expect((await fetch(`${api.baseUrl}/health/ready`)).status).toBe(200);
      } finally {
        await api.close();
      }
    });
  });

  it("a missing generations root at startup still listens: /health/ready 503 and legacy routes 503 (never an empty catalog)", async () => {
    const parent = await tempDir("w6e-http-missing-");
    await withEnv({ ...SERVE_ENV, CONTENT_GENERATIONS_DIR: path.join(parent, "removed-root") }, async () => {
      const api = await startContentApi(process.env);
      try {
        expect((await fetch(`${api.baseUrl}/health/live`)).status).toBe(200);
        const ready = await fetch(`${api.baseUrl}/health/ready`);
        expect(ready.status).toBe(503);
        for (const p of ["/v1/content/catalog", "/v1/content/version", "/v1/subjects", `/v1/topics/${encodeURIComponent(t.retitledSlug)}`]) {
          const res = await fetch(`${api.baseUrl}${p}`);
          expect(res.status, p).toBe(503);
          expect(res.headers.get("cache-control"), p).toBe("no-store");
        }
      } finally {
        await api.close();
      }
    });
  });

  it("refuses an env object other than process.env (config.ts reads process.env only)", async () => {
    await expect(startContentApi({ ...process.env })).rejects.toThrow(TypeError);
  });

  it("REPO_ROOT sanity: the baked root is the repo's services/content-api/generations", () => {
    expect(path.resolve(BAKED_GENERATIONS_DIR)).toBe(path.resolve(REPO_ROOT, "services/content-api/generations"));
  });
});
