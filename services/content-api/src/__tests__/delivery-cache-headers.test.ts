/**
 * W6-F (WAVE6_EXECUTION_BRIEF §2 T6, §4 "W6-F") — the exact cache headers of content-api's one cache policy
 * (`delivery/http/cache-policy.ts`), asserted on the wire through a service-core `HttpServer`:
 *
 *   artifact 200 / 304          `public, max-age=31536000, immutable` + ETag `"sha256-<artifactKey>"`;
 *   manifest 200 / 304          `public, max-age=60, stale-while-revalidate=30` + ETag `"<generationId>"`;
 *   lookup 200 / 304            `public, max-age=60, stale-while-revalidate=30` + ETag `"sha256-<artifactKey>"`;
 *   handler 404 / 503           `no-store`, no ETag — never `public`, never `immutable`;
 *   router-level 404            NO `Cache-Control` header (service-core dispatcher; recorded, not fixed — T6);
 *   legacy helper               `public, max-age=60` + `x-content-generation`, body = what service-core writes for the value;
 *   handler-returned 404 body   byte-identical to the thrown `createNotFoundError` body after dropping `timestamp` /
 *                               `requestId` (C11 rule 3).
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createNotFoundError } from "@kpss/contracts";
import { HttpServer } from "@kpss/service-core";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreView } from "../delivery/generation-store.js";
import {
  CACHE_CONTROL_IMMUTABLE,
  CACHE_CONTROL_LEGACY,
  CACHE_CONTROL_NO_STORE,
  CACHE_CONTROL_REVALIDATE,
  HEADER_CONTENT_GENERATION,
  artifactEtag,
  generationEtag,
  ifNoneMatchMatches,
  legacyJsonResponse,
  noStoreNotFoundResponse,
} from "../delivery/http/cache-policy.js";
import { switchPointer, writeGeneration } from "../delivery/generation-writer.js";
import { registerDeliveryRoutes } from "../routes/delivery.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFORMANCE = path.resolve(HERE, "../../../../contracts/conformance");

const IMMUTABLE = "public, max-age=31536000, immutable";
const REVALIDATE = "public, max-age=60, stale-while-revalidate=30";
const HELD_CV = "00000000-0000-4000-8000-0000006e0001";

let view: GenerationStoreView | null = null;
let baseUrl: string;
const servers: HttpServer[] = [];
const temps: string[] = [];
let catalogKey: string;
let poolKey: string;
let cvId: string;
let cvKey: string;

beforeAll(async () => {
  const artifacts = JSON.parse(await readFile(path.join(CONFORMANCE, "content-delivery.artifacts.v1.golden.json"), "utf8")) as {
    artifacts: Array<{ name: string; body: Record<string, unknown> }>;
  };
  const ke = JSON.parse(await readFile(path.join(CONFORMANCE, "knowledge-engine.get-content-version-delivery.v1.golden.json"), "utf8")) as {
    vectors: Array<{ name: string; response: { contentVersionId: string; publishSequence: number; contentHash: string } }>;
  };
  const art = (name: string) => artifacts.artifacts.find((a) => a.name === name)!.body;
  const assessment = ke.vectors.find((v) => v.name === "block-assessment-learner-projection-no-edges")!.response;
  cvId = assessment.contentVersionId;

  const root = await mkdtemp(path.join(os.tmpdir(), "w6f-cache-headers-"));
  temps.push(root);
  const sealed = await writeGeneration(root, {
    generationSequence: 3,
    parentManifestKey: null,
    createdAt: "2026-11-18T11:00:00.000Z",
    origin: "MATERIALIZED",
    sources: { studyContentRevision: null, backbone: null },
    entries: [
      { artifactKind: "catalog", logicalKey: "catalog", body: art("catalog") },
      { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: art("secure-game-pool") },
      {
        artifactKind: "ke_content_version",
        logicalKey: cvId,
        body: assessment,
        sourceVersionId: cvId,
        sourcePublishSequence: assessment.publishSequence,
        sourceContentHash: assessment.contentHash,
        projectionVersion: "ke-delivery-v1",
      },
      {
        artifactKind: "ke_content_version",
        logicalKey: HELD_CV,
        body: null,
        sourceVersionId: HELD_CV,
        sourcePublishSequence: 4,
        sourceContentHash: "c".repeat(64),
        projectionVersion: "ke-delivery-v1",
        status: "HELD",
        heldReason: "NOT_DELIVERABLE: synthetic",
      },
    ],
  });
  await switchPointer(root, sealed, { reason: "w6f cache headers" });
  view = (await loadCurrentGeneration(root)).view;
  const key = (kind: string) => view!.manifest.entries.find((e) => e.artifactKind === kind && e.status === "READY")!.artifactKey!;
  catalogKey = key("catalog");
  poolKey = key("secure_game_pool");
  cvKey = key("ke_content_version");

  const server = new HttpServer({ serviceName: "w6f-cache-headers-test" });
  registerDeliveryRoutes(server, { generations: { current: () => view, readiness: () => ({ ok: view !== null }) } });
  // two probe routes: the HEAD behaviour (a thrown ServiceError) vs the handler-returned no-store Response
  server.get("/probe/thrown-404", () => {
    throw createNotFoundError("Konu bulunamadı: w6f-probe");
  });
  server.get("/probe/returned-404", () => noStoreNotFoundResponse("Konu bulunamadı: w6f-probe"));
  server.get("/probe/legacy", () => legacyJsonResponse({ slug: "w6f-probe", itemCount: 3, sections: [] }, view!.generationId));
  servers.push(server);
  const { port } = await server.listen(0, "127.0.0.1");
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  for (const s of servers) await s.close().catch(() => undefined);
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

const get = (p: string, headers: Record<string, string> = {}) => fetch(`${baseUrl}${p}`, { headers });

/** Every 404 / 503 seen in this file, checked once more at the end: never public, never immutable. */
const errorResponses: Array<{ where: string; cacheControl: string | null }> = [];

function expectNoStore(res: Response, where: string): void {
  expect(res.headers.get("cache-control"), where).toBe("no-store");
  expect(res.headers.get("etag"), where).toBeNull();
  errorResponses.push({ where, cacheControl: res.headers.get("cache-control") });
}

describe("W6-F cache policy constants", () => {
  it("the exported header strings are exactly the T6 strings", () => {
    expect(CACHE_CONTROL_IMMUTABLE).toBe(IMMUTABLE);
    expect(CACHE_CONTROL_REVALIDATE).toBe(REVALIDATE);
    expect(CACHE_CONTROL_NO_STORE).toBe("no-store");
    expect(CACHE_CONTROL_LEGACY).toBe("public, max-age=60");
    expect(HEADER_CONTENT_GENERATION).toBe("x-content-generation");
    expect(artifactEtag("a".repeat(64))).toBe(`"sha256-${"a".repeat(64)}"`);
    expect(generationEtag("g7-0123456789ab")).toBe('"g7-0123456789ab"');
    expect(() => artifactEtag("A".repeat(64))).toThrow(RangeError);
    expect(() => artifactEtag("a".repeat(63))).toThrow(RangeError);
    expect(() => generationEtag('g1-"x')).toThrow(RangeError);
  });

  it("If-None-Match: weak comparison over a list, `*`, malformed members never match", () => {
    const tag = '"sha256-abc"';
    expect(ifNoneMatchMatches('"sha256-abc"', tag)).toBe(true);
    expect(ifNoneMatchMatches('W/"sha256-abc"', tag)).toBe(true);
    expect(ifNoneMatchMatches('"x", "sha256-abc" , "y"', tag)).toBe(true);
    expect(ifNoneMatchMatches(["\"x\"", "\"sha256-abc\""], tag)).toBe(true);
    expect(ifNoneMatchMatches("*", tag)).toBe(true);
    expect(ifNoneMatchMatches('"sha256-abd"', tag)).toBe(false);
    expect(ifNoneMatchMatches("sha256-abc", tag)).toBe(false); // unquoted = malformed
    expect(ifNoneMatchMatches("", tag)).toBe(false);
    expect(ifNoneMatchMatches(undefined, tag)).toBe(false);
    expect(ifNoneMatchMatches(null, tag)).toBe(false);
  });
});

describe("W6-F exact headers on the wire", () => {
  it("artifact 200 → immutable + ETag; 304 → same Cache-Control + ETag, no body", async () => {
    const ok = await get(`/v1/content/artifacts/${catalogKey}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(ok.headers.get("etag")).toBe(`"sha256-${catalogKey}"`);
    expect(ok.headers.get("content-type")).toBe("application/json");
    await ok.text();
    const nm = await get(`/v1/content/artifacts/${catalogKey}`, { "If-None-Match": `"sha256-${catalogKey}"` });
    expect(nm.status).toBe(304);
    expect(nm.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(nm.headers.get("etag")).toBe(`"sha256-${catalogKey}"`);
    expect(await nm.text()).toBe("");
  });

  it("manifest 200 / 304 → revalidate + ETag \"<generationId>\"", async () => {
    const ok = await get("/v1/content/manifest");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe(REVALIDATE);
    expect(ok.headers.get("etag")).toBe(`"${view!.generationId}"`);
    await ok.text();
    const nm = await get("/v1/content/manifest", { "If-None-Match": `"${view!.generationId}"` });
    expect(nm.status).toBe(304);
    expect(nm.headers.get("cache-control")).toBe(REVALIDATE);
    expect(nm.headers.get("etag")).toBe(`"${view!.generationId}"`);
  });

  it("content-version lookup 200 / 304 → revalidate + ETag \"sha256-<artifactKey>\"", async () => {
    const ok = await get(`/v1/content/content-versions/${cvId}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe(REVALIDATE);
    expect(ok.headers.get("etag")).toBe(`"sha256-${cvKey}"`);
    await ok.text();
    const nm = await get(`/v1/content/content-versions/${cvId}`, { "If-None-Match": `"sha256-${cvKey}"` });
    expect(nm.status).toBe(304);
    expect(nm.headers.get("cache-control")).toBe(REVALIDATE);
  });

  it("handler-produced 404s (secure, unknown, held key; unknown / held lookup) → no-store, no ETag", async () => {
    for (const p of [
      `/v1/content/artifacts/${poolKey}`,
      `/v1/content/artifacts/${"f".repeat(64)}`,
      `/v1/content/content-versions/${HELD_CV}`,
      "/v1/content/content-versions/00000000-0000-4000-8000-0000006effff",
    ]) {
      const res = await get(p, { "If-None-Match": "*" }); // a validator never turns a miss into a 304
      expect(res.status, p).toBe(404);
      expectNoStore(res, p);
      await res.text();
    }
  });

  it("current() null → 503 no-store on every delivery route", async () => {
    const saved = view;
    view = null;
    try {
      for (const p of ["/v1/content/manifest", `/v1/content/artifacts/${catalogKey}`, `/v1/content/content-versions/${cvId}`]) {
        const res = await get(p);
        expect(res.status, p).toBe(503);
        expectNoStore(res, p);
        await res.text();
      }
    } finally {
      view = saved;
    }
  });

  it("a router-level 404 (unmatched path) carries NO Cache-Control header (service-core dispatcher; recorded, T6)", async () => {
    const res = await get("/v1/content/not-a-route");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBeNull();
    expect(res.headers.get("etag")).toBeNull();
    await res.text();
  });

  it("legacy helper → public, max-age=60 + x-content-generation; body = JSON.stringify(value)", async () => {
    const res = await get("/probe/legacy");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(res.headers.get("x-content-generation")).toBe(view!.generationId);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.headers.get("etag")).toBeNull();
    expect(await res.text()).toBe(JSON.stringify({ slug: "w6f-probe", itemCount: 3, sections: [] }));
  });

  it("a handler-returned 404 is byte-identical to the thrown createNotFoundError after C11 rule 3, plus no-store", async () => {
    const thrown = await get("/probe/thrown-404");
    const returned = await get("/probe/returned-404");
    expect(returned.status).toBe(thrown.status);
    expect(returned.headers.get("content-type")).toBe(thrown.headers.get("content-type"));
    expect(thrown.headers.get("cache-control")).toBeNull();
    expectNoStore(returned, "/probe/returned-404");
    const normalize = (text: string) => {
      const body = JSON.parse(text) as { error: Record<string, unknown> };
      delete body.error.timestamp;
      delete body.error.requestId;
      return JSON.stringify(body);
    };
    const t = await thrown.text();
    const r = await returned.text();
    expect(normalize(r)).toBe(normalize(t));
    // same member order on the wire, not just equal after re-serialization
    expect(Object.keys(JSON.parse(r).error)).toEqual(Object.keys(JSON.parse(t).error));
  });

  it("no 404 / 503 seen in this file was ever public or immutable", () => {
    expect(errorResponses.length).toBeGreaterThanOrEqual(8);
    for (const { where, cacheControl } of errorResponses) {
      expect(cacheControl, where).not.toMatch(/public|immutable|max-age/);
    }
  });
});
