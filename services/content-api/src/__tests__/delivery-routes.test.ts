/**
 * W6-F (WAVE6_EXECUTION_BRIEF §4 "W6-F", roadmap §M16 step 3; T5, T6; D-W6-13) — the delivery routes over A's
 * `GenerationStoreSource`, on a bare service-core `HttpServer` (independent of W6-D's `routes/index.ts` wiring).
 *
 * Proves: manifest 200 + ETag, then 304; the public manifest projection lists only READY public entries; every listed
 * READY public artifact key answers 200 with body sha256(JCS) = key; secure (`secure_game_pool`, `learner_question`),
 * held, random and malformed keys answer the SAME 404 (no oracle); content-version lookups resolve READY public
 * `ke_content_version` entries only; no question-version route exists; the ETag changes on a switch and on a rollback
 * (and reverts to the earlier generation's); `current()` null → 503 on every route; the baked g0 serves its 65 public
 * artifacts and 404s its secure pool; `routes/delivery.ts` imports no backbone, Spring, Core or database client; the BFF
 * `ContentServiceClient` delivery methods read the routes, verify content addresses and fail closed (null).
 */

import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HEADER_CORRELATION_ID, HEADER_TRACEPARENT } from "@kpss/contracts";
import { HttpServer, SERVICE_AUTH_HEADER, SERVICE_CALLER_HEADER } from "@kpss/service-core";
import { ContentServiceClient } from "../../../../src/lib/api-edge/content-client.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreSource, GenerationStoreView } from "../delivery/generation-store.js";
import { switchPointer, writeGeneration, type GenerationEntryInput } from "../delivery/generation-writer.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";
import { DELIVERY_ROUTE_PATHS, projectPublicManifest, registerDeliveryRoutes } from "../routes/delivery.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");
const CONFORMANCE = path.join(REPO_ROOT, "contracts/conformance");

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic generations built from the W6-C goldens with A's writer
// ---------------------------------------------------------------------------------------------------------------------

interface GoldenArtifact {
  name: string;
  artifactKind: string;
  logicalKey: string;
  artifactKey: string;
  body: Record<string, unknown>;
}
interface KeVector {
  name: string;
  response: { contentVersionId: string; publishSequence: number; contentHash: string } & Record<string, unknown>;
}
interface QbVector {
  name: string;
  response: { questionVersionId: string; publishSequence: number; contentHash: string } & Record<string, unknown>;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(path.join(CONFORMANCE, file), "utf8")) as T;
}

const HELD_EMPTY_CV = "00000000-0000-4000-8000-0000006f0001";
const HELD_WITH_BYTES_CV = "00000000-0000-4000-8000-0000006f0002";
const EXTRA_CV = "00000000-0000-4000-8000-0000006f0003";

let artifactsGolden: GoldenArtifact[];
let keVectors: KeVector[];
let qbVectors: QbVector[];

function baseEntries(): GenerationEntryInput[] {
  const art = (name: string) => artifactsGolden.find((a) => a.name === name)!;
  const entries: GenerationEntryInput[] = [
    { artifactKind: "catalog", logicalKey: "catalog", body: art("catalog").body },
    { artifactKind: "topic", logicalKey: art("topic-with-sections").logicalKey, body: art("topic-with-sections").body },
    { artifactKind: "topic", logicalKey: art("topic-without-items").logicalKey, body: art("topic-without-items").body },
    { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: art("secure-game-pool").body },
  ];
  for (const v of keVectors) {
    entries.push({
      artifactKind: "ke_content_version",
      logicalKey: v.response.contentVersionId,
      body: v.response,
      sourceVersionId: v.response.contentVersionId,
      sourcePublishSequence: v.response.publishSequence,
      sourceContentHash: v.response.contentHash,
      projectionVersion: "ke-delivery-v1",
    });
  }
  // a NOT_DELIVERABLE owner answer: held, no bytes
  entries.push({
    artifactKind: "ke_content_version",
    logicalKey: HELD_EMPTY_CV,
    body: null,
    sourceVersionId: HELD_EMPTY_CV,
    sourcePublishSequence: 7,
    sourceContentHash: "b".repeat(64),
    projectionVersion: "ke-delivery-v1",
    status: "HELD",
    heldReason: "NOT_DELIVERABLE: synthetic held entry",
  });
  // a held entry whose bytes ARE on disk (e.g. a sequence gap): verified and kept, never served
  const concept = keVectors.find((v) => v.name === "concept-verbatim")!.response;
  entries.push({
    artifactKind: "ke_content_version",
    logicalKey: HELD_WITH_BYTES_CV,
    body: { ...concept, contentVersionId: HELD_WITH_BYTES_CV, publishSequence: 9 },
    sourceVersionId: HELD_WITH_BYTES_CV,
    sourcePublishSequence: 9,
    sourceContentHash: concept.contentHash,
    projectionVersion: "ke-delivery-v1",
    status: "HELD",
    heldReason: "PUBLISH_SEQUENCE_GAP: synthetic",
  });
  for (const v of qbVectors) {
    entries.push({
      artifactKind: "learner_question",
      logicalKey: v.response.questionVersionId,
      body: v.response,
      sourceVersionId: v.response.questionVersionId,
      sourcePublishSequence: v.response.publishSequence,
      sourceContentHash: v.response.contentHash,
    });
  }
  return entries;
}

function extraEntry(): GenerationEntryInput {
  const concept = keVectors.find((v) => v.name === "concept-verbatim")!.response;
  return {
    artifactKind: "ke_content_version",
    logicalKey: EXTRA_CV,
    body: { ...concept, contentVersionId: EXTRA_CV, publishSequence: 11 },
    sourceVersionId: EXTRA_CV,
    sourcePublishSequence: 11,
    sourceContentHash: concept.contentHash,
    projectionVersion: "ke-delivery-v1",
  };
}

/** A source whose served view the test swaps (stands in for W6-E's resolver). */
class SwitchableSource implements GenerationStoreSource {
  view: GenerationStoreView | null = null;
  current() {
    return this.view;
  }
  readiness() {
    return this.view ? { ok: true } : { ok: false, message: "no generation" };
  }
}

async function startServer(source: GenerationStoreSource): Promise<{ server: HttpServer; baseUrl: string }> {
  const server = new HttpServer({ serviceName: "w6f-delivery-routes-test" });
  registerDeliveryRoutes(server, { generations: source });
  const { port } = await server.listen(0, "127.0.0.1");
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

const temps: string[] = [];
const servers: HttpServer[] = [];
let root: string;
const source = new SwitchableSource();
let baseUrl: string;
let g1: GenerationStoreView;
let g2: GenerationStoreView;

beforeAll(async () => {
  artifactsGolden = (await readJson<{ artifacts: GoldenArtifact[] }>("content-delivery.artifacts.v1.golden.json")).artifacts;
  keVectors = (await readJson<{ vectors: KeVector[] }>("knowledge-engine.get-content-version-delivery.v1.golden.json")).vectors;
  qbVectors = (await readJson<{ vectors: QbVector[] }>("question-bank.get-learner-question-artifact.v1.golden.json")).vectors;

  root = await mkdtemp(path.join(os.tmpdir(), "w6f-delivery-routes-"));
  temps.push(root);
  const common = { origin: "MATERIALIZED" as const, sources: { studyContentRevision: null, backbone: null } };
  const s1 = await writeGeneration(root, {
    ...common,
    generationSequence: 1,
    parentManifestKey: null,
    createdAt: "2026-11-18T10:00:00.000Z",
    entries: baseEntries(),
  });
  const s2 = await writeGeneration(root, {
    ...common,
    generationSequence: 2,
    parentManifestKey: s1.manifestKey,
    createdAt: "2026-11-18T10:05:00.000Z",
    entries: [...baseEntries(), extraEntry()],
  });
  await switchPointer(root, s1, { reason: "w6f test g1" });
  g1 = (await loadCurrentGeneration(root)).view;
  await switchPointer(root, s2, { reason: "w6f test g2" });
  g2 = (await loadCurrentGeneration(root)).view;
  await switchPointer(root, s1, { reason: "w6f test back to g1" });

  source.view = g1;
  const started = await startServer(source);
  servers.push(started.server);
  baseUrl = started.baseUrl;
});

afterAll(async () => {
  for (const s of servers) await s.close().catch(() => undefined);
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

const get = (url: string, headers: Record<string, string> = {}) => fetch(url, { headers });

function publicReadyEntries(view: GenerationStoreView) {
  return view.manifest.entries.filter((e) => e.visibility === "public" && e.status === "READY");
}

function keyOf(view: GenerationStoreView, kind: string, logicalKey: string): string {
  const e = view.manifest.entries.find((x) => x.artifactKind === kind && x.logicalKey === logicalKey);
  if (!e?.artifactKey) throw new Error(`no artifact for ${kind} ${logicalKey}`);
  return e.artifactKey;
}

async function expect404NoStore(res: Response, where: string): Promise<{ code: string; message: string; statusCode: number }> {
  expect(res.status, where).toBe(404);
  expect(res.headers.get("cache-control"), where).toBe("no-store");
  expect(res.headers.get("etag"), where).toBeNull();
  const body = (await res.json()) as { success: boolean; error: { code: string; message: string; statusCode: number } };
  expect(body.success, where).toBe(false);
  return { code: body.error.code, message: body.error.message, statusCode: body.error.statusCode };
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W6-F manifest route", () => {
  beforeAll(() => {
    source.view = g1;
  });

  it("GET /v1/content/manifest → 200 with ETag \"<generationId>\", then 304 on If-None-Match", async () => {
    const res = await get(`${baseUrl}/v1/content/manifest`);
    expect(res.status).toBe(200);
    const etag = res.headers.get("etag");
    expect(etag).toBe(`"${g1.generationId}"`);
    const text = await res.text();
    const body = JSON.parse(text) as ReturnType<typeof projectPublicManifest>;
    expect(body.generationId).toBe(g1.generationId);
    expect(body.generationSequence).toBe(1);
    expect(body).toEqual(projectPublicManifest(g1));

    const again = await get(`${baseUrl}/v1/content/manifest`);
    expect(await again.text()).toBe(text); // byte-identical across requests

    const notModified = await get(`${baseUrl}/v1/content/manifest`, { "If-None-Match": etag! });
    expect(notModified.status).toBe(304);
    expect(await notModified.text()).toBe("");
    expect(notModified.headers.get("etag")).toBe(etag);

    const weak = await get(`${baseUrl}/v1/content/manifest`, { "If-None-Match": `"other", W/${etag}` });
    expect(weak.status).toBe(304);
    const stale = await get(`${baseUrl}/v1/content/manifest`, { "If-None-Match": '"g0-000000000000"' });
    expect(stale.status).toBe(200);
  });

  it("the public projection lists exactly the READY public entries — no secure, no HELD entry, no backbone cursor", async () => {
    const body = (await (await get(`${baseUrl}/v1/content/manifest`)).json()) as ReturnType<typeof projectPublicManifest>;
    const expected = publicReadyEntries(g1);
    expect(body.entries).toEqual(expected);
    expect(expected.length).toBe(1 + 2 + keVectors.length); // catalog + 2 topics + 5 KE (held / secure excluded)
    expect(body.entries.some((e) => e.visibility !== "public")).toBe(false);
    expect(body.entries.some((e) => e.status !== "READY")).toBe(false);
    expect(body.entries.some((e) => e.artifactKind === "learner_question" || e.artifactKind === "secure_game_pool")).toBe(false);
    expect(Object.keys(body).sort()).toEqual(["createdAt", "entries", "generationId", "generationSequence", "origin", "studyContentRevision"]);
    // the full manifest does hold the secure and held entries the projection omits (non-vacuity)
    expect(g1.manifest.entries.filter((e) => e.visibility === "secure").length).toBe(1 + qbVectors.length);
    expect(g1.manifest.entries.filter((e) => e.status === "HELD").length).toBe(2);
  });
});

describe("W6-F artifact route", () => {
  beforeAll(() => {
    source.view = g1;
  });

  it("every READY public artifact key → 200 with body sha256(JCS) = key, ETag \"sha256-<key>\", then 304", async () => {
    const manifest = (await (await get(`${baseUrl}/v1/content/manifest`)).json()) as ReturnType<typeof projectPublicManifest>;
    expect(manifest.entries.length).toBeGreaterThan(0);
    for (const entry of manifest.entries) {
      const key = entry.artifactKey!;
      const res = await get(`${baseUrl}/v1/content/artifacts/${key}`);
      expect(res.status, entry.logicalKey).toBe(200);
      expect(res.headers.get("etag")).toBe(`"sha256-${key}"`);
      expect(res.headers.get("content-type")).toBe("application/json");
      const text = await res.text();
      expect(sha256(text), entry.logicalKey).toBe(key);
      expect(text).toBe(g1.getArtifact(key)!.canonicalText);
      const cached = await get(`${baseUrl}/v1/content/artifacts/${key}`, { "If-None-Match": `"sha256-${key}"` });
      expect(cached.status).toBe(304);
      expect(await cached.text()).toBe("");
    }
  });

  it("secure (secure_game_pool, learner_question), held, random and malformed keys → the SAME 404 no-store", async () => {
    const secureKeys = g1.manifest.entries.filter((e) => e.visibility === "secure").map((e) => e.artifactKey!);
    expect(secureKeys.length).toBe(1 + qbVectors.length);
    // the store WOULD return them (READY) — the route refuses them by visibility
    for (const k of secureKeys) expect(g1.getArtifact(k)?.visibility).toBe("secure");
    const heldKey = keyOf(g1, "ke_content_version", HELD_WITH_BYTES_CV);
    const misses = [
      ...secureKeys,
      heldKey,
      "0".repeat(64),
      sha256("w6f-random"),
      keyOf(g1, "catalog", "catalog").toUpperCase(),
      keyOf(g1, "catalog", "catalog").slice(0, 63),
      "not-a-key",
    ];
    const bodies = new Set<string>();
    for (const key of misses) {
      const err = await expect404NoStore(await get(`${baseUrl}/v1/content/artifacts/${encodeURIComponent(key)}`), key);
      bodies.add(JSON.stringify(err));
    }
    expect(bodies.size).toBe(1); // a secure key is indistinguishable from an unknown one (never 403)
    expect([...bodies][0]).not.toContain(secureKeys[0]!);
  });
});

describe("W6-F content-version lookup route", () => {
  beforeAll(() => {
    source.view = g1;
  });

  it("every READY ke_content_version id → 200 with that artifact's exact bytes and ETag \"sha256-<artifactKey>\", then 304", async () => {
    for (const v of keVectors) {
      const id = v.response.contentVersionId;
      const key = keyOf(g1, "ke_content_version", id);
      const res = await get(`${baseUrl}/v1/content/content-versions/${id}`);
      expect(res.status, v.name).toBe(200);
      expect(res.headers.get("etag")).toBe(`"sha256-${key}"`);
      const text = await res.text();
      expect(sha256(text)).toBe(key);
      expect(JSON.parse(text)).toEqual(v.response);
      const cached = await get(`${baseUrl}/v1/content/content-versions/${id}`, { "If-None-Match": `"sha256-${key}"` });
      expect(cached.status).toBe(304);
    }
  });

  it("held, learner-question, secure-pool, unknown and non-canonical ids → 404 no-store", async () => {
    const ids = [
      HELD_EMPTY_CV,
      HELD_WITH_BYTES_CV,
      ...qbVectors.map((v) => v.response.questionVersionId),
      "secure_game_pool",
      "catalog",
      "00000000-0000-4000-8000-0000006fffff",
      `${keVectors[0]!.response.contentVersionId} `, // non-canonical spelling of a known id (exact match only)
      `{${keVectors[0]!.response.contentVersionId}}`,
    ];
    for (const id of ids) {
      const err = await expect404NoStore(await get(`${baseUrl}/v1/content/content-versions/${encodeURIComponent(id)}`), id);
      expect(err.code).toBe("NOT_FOUND");
    }
  });

  it("no question-version route exists (D-W6-13): exactly the three delivery routes are registered", async () => {
    const qv = qbVectors[0]!.response.questionVersionId;
    for (const p of [`/v1/content/question-versions/${qv}`, `/v1/content/learner-questions/${qv}`]) {
      const res = await get(`${baseUrl}${p}`);
      expect(res.status, p).toBe(404);
    }
    const registered = [...(servers[0] as unknown as { routes: Map<string, unknown> }).routes.keys()].sort();
    expect(registered).toEqual(
      [
        "GET /v1/content/manifest",
        "GET /v1/content/artifacts/:artifactKey",
        "GET /v1/content/content-versions/:contentVersionId",
      ].sort(),
    );
    expect(Object.values(DELIVERY_ROUTE_PATHS).map((p) => `GET ${p}`).sort()).toEqual(registered);
  });
});

describe("W6-F switch and rollback", () => {
  it("the manifest ETag changes on a switch (g1 → g2) and on a rollback (g2 → g1, back to g1's own ETag)", async () => {
    source.view = g1;
    const e1 = (await get(`${baseUrl}/v1/content/manifest`)).headers.get("etag");
    source.view = g2;
    const r2 = await get(`${baseUrl}/v1/content/manifest`, { "If-None-Match": e1! });
    expect(r2.status).toBe(200); // the g1 validator no longer matches
    const e2 = r2.headers.get("etag");
    expect(e2).toBe(`"${g2.generationId}"`);
    expect(e2).not.toBe(e1);
    const b2 = (await r2.json()) as ReturnType<typeof projectPublicManifest>;
    expect(b2.entries.some((e) => e.logicalKey === EXTRA_CV)).toBe(true);
    const extraRes = await get(`${baseUrl}/v1/content/content-versions/${EXTRA_CV}`);
    expect(extraRes.status).toBe(200);

    // rollback: the pointer names g1 again; a freshly loaded g1 view serves g1's bytes and validator
    const reloaded = (await loadCurrentGeneration(root)).view;
    expect(reloaded.generationId).toBe(g1.generationId);
    source.view = reloaded;
    const r1 = await get(`${baseUrl}/v1/content/manifest`, { "If-None-Match": e2! });
    expect(r1.status).toBe(200);
    expect(r1.headers.get("etag")).toBe(e1);
    expect(r1.headers.get("etag")).not.toBe(e2);
    const b1 = (await r1.json()) as ReturnType<typeof projectPublicManifest>;
    expect(b1).toEqual(projectPublicManifest(g1));
    await expect404NoStore(await get(`${baseUrl}/v1/content/content-versions/${EXTRA_CV}`), "rolled-back version");
    // the shared immutable artifacts keep the same key and bytes across both generations
    const catalogKey = keyOf(g1, "catalog", "catalog");
    expect(keyOf(g2, "catalog", "catalog")).toBe(catalogKey);
    expect((await get(`${baseUrl}/v1/content/artifacts/${catalogKey}`)).status).toBe(200);
    source.view = g1;
  });

  it("current() null → every delivery route answers 503 no-store, never 200 or an empty manifest", async () => {
    source.view = null;
    try {
      const key = keyOf(g1, "catalog", "catalog");
      for (const p of ["/v1/content/manifest", `/v1/content/artifacts/${key}`, `/v1/content/content-versions/${keVectors[0]!.response.contentVersionId}`]) {
        const res = await get(`${baseUrl}${p}`);
        expect(res.status, p).toBe(503);
        expect(res.headers.get("cache-control"), p).toBe("no-store");
        expect(res.headers.get("etag"), p).toBeNull();
        const body = (await res.json()) as { success: boolean; error: { code: string } };
        expect(body.success).toBe(false);
        expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
      }
    } finally {
      source.view = g1;
    }
  });
});

describe("W6-F over the baked g0", () => {
  let g0: GenerationStoreView;
  let g0Url: string;

  beforeAll(async () => {
    g0 = (await loadCurrentGeneration(BAKED_GENERATIONS_DIR)).view;
    const started = await startServer({ current: () => g0, readiness: () => ({ ok: true }) });
    servers.push(started.server);
    g0Url = started.baseUrl;
  }, 60_000);

  it("the public manifest lists the 65 public g0 entries (catalog + 64 topics); each key → 200 with sha256(body) = key", async () => {
    const manifest = (await (await get(`${g0Url}/v1/content/manifest`)).json()) as ReturnType<typeof projectPublicManifest>;
    expect(manifest.generationId).toBe(g0.generationId);
    expect(manifest.origin).toBe("STUDY_CONTENT_BASELINE");
    expect(manifest.entries.length).toBe(65);
    expect(manifest.entries.filter((e) => e.artifactKind === "topic").length).toBe(64);
    expect(manifest.entries.some((e) => e.visibility !== "public")).toBe(false);
    for (const e of manifest.entries) {
      const res = await get(`${g0Url}/v1/content/artifacts/${e.artifactKey}`);
      expect(res.status, e.logicalKey).toBe(200);
      expect(sha256(await res.text()), e.logicalKey).toBe(e.artifactKey);
    }
  }, 60_000);

  it("the g0 secure_game_pool key → 404 no-store (server-only; internal-game reads it in-process)", async () => {
    const poolKey = keyOf(g0, "secure_game_pool", "secure_game_pool");
    await expect404NoStore(await get(`${g0Url}/v1/content/artifacts/${poolKey}`), "g0 secure pool");
  });
});

describe("W6-F static: routes/delivery.ts reaches no backbone, Spring, Core or database client", () => {
  const FILES = ["routes/delivery.ts", "delivery/http/cache-policy.ts", "delivery/http/delivery-scan.ts"];
  const FORBIDDEN = /postgres|drizzle|@supabase|supabase|pg$|materializer|backbone|spring|platform|knex|mysql|redis|\.\.\/config|study-content|node:(fs|net|child_process|http)/i;

  function importsOf(file: string, text: string): string[] {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const out: string[] = [];
    const visit = (node: ts.Node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        out.push(node.moduleSpecifier.text);
      }
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        out.push(node.arguments[0].text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return out;
  }

  it("every import of the F modules (and of the store modules delivery.ts reaches) is allow-listed", async () => {
    const SRC = path.resolve(HERE, "..");
    const seen = new Set<string>();
    const queue = [...FILES];
    const external = new Set<string>();
    while (queue.length > 0) {
      const rel = queue.shift()!;
      if (seen.has(rel)) continue;
      seen.add(rel);
      const text = await readFile(path.join(SRC, rel), "utf8");
      for (const spec of importsOf(rel, text)) {
        expect(FORBIDDEN.test(spec), `${rel} imports ${spec}`).toBe(false);
        if (spec.startsWith(".")) {
          queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)).replace(/\.js$/, ".ts"));
        } else external.add(spec);
      }
    }
    expect(seen.has("delivery/generation-store.ts")).toBe(true);
    expect(seen.has("delivery/http/cache-policy.ts")).toBe(true);
    for (const x of external) expect(["@kpss/contracts", "@kpss/service-core", "node:crypto"], `external import ${x}`).toContain(x);
  });
});

describe("W6-F BFF ContentServiceClient delivery methods", () => {
  beforeAll(() => {
    source.view = g1;
  });

  it("getManifest / getArtifact / getContentVersionArtifact read the routes and verify what they return", async () => {
    const client = new ContentServiceClient({ baseUrl, timeoutMs: 3000 });
    const manifest = await client.getManifest();
    expect(manifest).toEqual(projectPublicManifest(g1));
    const catalogKey = keyOf(g1, "catalog", "catalog");
    expect(await client.getArtifact(catalogKey)).toEqual(g1.getArtifact(catalogKey)!.body);
    for (const v of keVectors) {
      expect(await client.getContentVersionArtifact(v.response.contentVersionId)).toEqual(v.response);
    }
  });

  it("secure, held, unknown and malformed keys / ids → null (the client never surfaces a miss as data)", async () => {
    const client = new ContentServiceClient({ baseUrl, timeoutMs: 3000 });
    for (const e of g1.manifest.entries.filter((x) => x.visibility === "secure")) expect(await client.getArtifact(e.artifactKey!)).toBeNull();
    expect(await client.getArtifact(keyOf(g1, "ke_content_version", HELD_WITH_BYTES_CV))).toBeNull();
    expect(await client.getArtifact("0".repeat(64))).toBeNull();
    expect(await client.getArtifact("../manifest")).toBeNull();
    expect(await client.getContentVersionArtifact(HELD_EMPTY_CV)).toBeNull();
    expect(await client.getContentVersionArtifact(qbVectors[0]!.response.questionVersionId)).toBeNull();
    source.view = null;
    try {
      expect(await client.getManifest()).toBeNull(); // 503 → null, never an empty manifest
    } finally {
      source.view = g1;
    }
    expect(await new ContentServiceClient({ baseUrl: "http://127.0.0.1:1", timeoutMs: 500 }).getManifest()).toBeNull();
  });

  it("fails closed on a tampered body, a wrong ETag, a wrong version id, a leaked answer key; emits lineage headers", async () => {
    const catalogKey = keyOf(g1, "catalog", "catalog");
    const cv = keVectors[0]!.response;
    const cvKey = keyOf(g1, "ke_content_version", cv.contentVersionId);
    const cvText = g1.getArtifact(cvKey)!.canonicalText;
    let mode = "tampered";
    let lastHeaders: Record<string, string | string[] | undefined> = {};
    const fake: Server = createServer((req, res) => {
      lastHeaders = req.headers;
      res.setHeader("content-type", "application/json");
      if (req.url?.startsWith("/v1/content/artifacts/")) {
        res.end(mode === "tampered" ? g1.getArtifact(catalogKey)!.canonicalText.replace("1.0.0", "1.0.1") : '{"correctIndex":0}');
        return;
      }
      if (req.url?.startsWith("/v1/content/content-versions/")) {
        if (mode === "wrong-etag") res.setHeader("etag", `"sha256-${"0".repeat(64)}"`);
        else res.setHeader("etag", `"sha256-${cvKey}"`);
        res.end(cvText);
        return;
      }
      if (req.url === "/v1/content/manifest") {
        res.end(JSON.stringify({ ...projectPublicManifest(g1), entries: [{ ...g1.manifest.entries.find((e) => e.visibility === "secure")! }] }));
        return;
      }
      res.statusCode = 404;
      res.end("{}");
    });
    await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
    try {
      const address = fake.address();
      const port = typeof address === "object" && address ? address.port : 0;
      // a configured service secret must never reach the unauthenticated public delivery routes
      const serviceSecret = "synthetic-content-service-secret-must-not-leak";
      const client = new ContentServiceClient({ baseUrl: `http://127.0.0.1:${port}`, timeoutMs: 3000, serviceSecret });
      const expectNoServiceCredential = () => {
        const names = Object.keys(lastHeaders).map((name) => name.toLowerCase());
        expect(names).not.toContain(SERVICE_AUTH_HEADER);
        expect(names).not.toContain(SERVICE_CALLER_HEADER);
        expect(names).not.toContain("authorization");
        expect(JSON.stringify(lastHeaders)).not.toContain(serviceSecret);
      };
      expect(await client.getArtifact(catalogKey)).toBeNull(); // body does not hash to the key
      expect(String(lastHeaders[HEADER_CORRELATION_ID] ?? "").length).toBeGreaterThan(0);
      expect(String(lastHeaders[HEADER_TRACEPARENT] ?? "")).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[0-9a-f]$/);
      expectNoServiceCredential();
      mode = "leak";
      expect(await client.getArtifact(sha256('{"correctIndex":0}'))).toBeNull(); // hashes fine, but carries an answer key
      mode = "wrong-etag";
      expect(await client.getContentVersionArtifact(cv.contentVersionId)).toBeNull();
      mode = "ok";
      expect(await client.getContentVersionArtifact(cv.contentVersionId)).toEqual(cv);
      expectNoServiceCredential();
      expect(await client.getContentVersionArtifact(keVectors[1]!.response.contentVersionId)).toBeNull(); // names another version
      expect(await client.getManifest()).toBeNull(); // a non-public entry is refused, never passed on
      expectNoServiceCredential();
    } finally {
      await new Promise<void>((resolve) => fake.close(() => resolve()));
    }
  });
});
