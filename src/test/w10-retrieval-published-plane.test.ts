/**
 * W10-D — retrieval against the REAL content-api over its baked generation (WAVE10 §4 W10-D, D-W10-9, §AI12 / §AI17).
 *
 * content-api runs in process as its real HTTP app (`createContentApp`, no injected source: it loads the generation
 * `CURRENT.json` names under its baked directory, fully verified). ai-api's retrieval port is built by the real factory
 * over `http://127.0.0.1:<port>` and talks HTTP through A1's public client. Proven:
 *   - the index is READY on exactly the generation content-api serves (the manifest's `generationId`);
 *   - every READY public entry was fetched once; no server-only key was ever requested;
 *   - every hit is a public READY manifest entry of that generation; a second refresh is a 304 (no rebuild).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createContentApp, type ContentAppInstance } from "../../services/content-api/src/app.js";
import { createContentDeliveryClient, type ContentDeliveryClient } from "../../services/ai-api/src/retrieval/content-delivery-client.js";
import { createRetrievalPort } from "../../services/ai-api/src/retrieval/index.js";

interface PublicEntry {
  artifactKind: string;
  logicalKey: string;
  visibility: string;
  artifactKey: string | null;
  status: string;
}

let contentApp: ContentAppInstance;
let baseUrl = "";
let manifest: { generationId: string; entries: PublicEntry[] };
let secureKeys: string[] = [];

beforeAll(async () => {
  contentApp = createContentApp({ config: { port: 0, environment: "test", serviceName: "kpss-content-w10-d" } });
  const address = await contentApp.server.listen(0, "127.0.0.1");
  baseUrl = `http://127.0.0.1:${address.port}`;
  const response = await fetch(`${baseUrl}/v1/content/manifest`);
  expect(response.status).toBe(200);
  manifest = (await response.json()) as typeof manifest;
  // the server-only keys of the served generation (from the store view, never from a public route)
  const view = contentApp.generations.current();
  expect(view).not.toBeNull();
  secureKeys = view!.manifest.entries
    .filter((e) => e.visibility !== "public" && e.artifactKey !== null)
    .map((e) => e.artifactKey as string);
});

afterAll(async () => {
  await contentApp?.close();
});

/** Wraps the real HTTP client and records the artifact keys it requests. */
function recording(inner: ContentDeliveryClient) {
  const artifactKeys: string[] = [];
  const manifestEtags: (string | null)[] = [];
  const client: ContentDeliveryClient = {
    getManifest: (etag) => {
      manifestEtags.push(etag);
      return inner.getManifest(etag);
    },
    getArtifact: (key) => {
      artifactKeys.push(key);
      return inner.getArtifact(key);
    },
  };
  return { client, artifactKeys, manifestEtags };
}

describe("W10-D retrieval over the real content-api published plane", () => {
  it("the served generation has public READY entries and at least one server-only entry (the fixture is meaningful)", () => {
    expect(manifest.generationId).toMatch(/^g\d+-[0-9a-f]{12}$/);
    expect(manifest.entries.length).toBeGreaterThan(0);
    for (const entry of manifest.entries) {
      expect(entry.visibility).toBe("public");
      expect(entry.status).toBe("READY");
    }
    expect(secureKeys.length).toBeGreaterThan(0);
  });

  it("indexes READY on that generationId; every hit is a public READY manifest entry; no server-only key is requested", async () => {
    const recorder = recording(createContentDeliveryClient({ baseUrl }));
    const port = createRetrievalPort(
      { retrievalEnabled: true, retrievalVectorEnabled: false, retrievalPollMs: 60_000, content: { baseUrl } },
      { client: recorder.client },
    );

    const outcome = await port.refresh();
    expect(outcome).toMatchObject({ kind: "swapped", generationId: manifest.generationId });
    expect(port.status()).toMatchObject({ state: "RETRIEVAL_INDEX_READY", generationId: manifest.generationId, lastIncident: null });

    const publicKeys = new Set(manifest.entries.map((e) => e.artifactKey as string));
    expect(new Set(recorder.artifactKeys)).toEqual(publicKeys);
    expect(recorder.artifactKeys).toHaveLength(publicKeys.size);
    for (const key of secureKeys) expect(recorder.artifactKeys).not.toContain(key);

    const queries = ["Balkan Savaşı Edirne", "TRABLUSGARP İTALYA", "anayasa yasama yetkisi", "iklim", "osmanli"];
    let total = 0;
    for (const text of queries) {
      const result = await port.search({ text, limit: 5 });
      expect(result.degraded, text).toBeUndefined();
      for (const hit of result.hits!) {
        total += 1;
        expect(hit.generationId).toBe(manifest.generationId);
        expect(publicKeys.has(hit.artifactKey), hit.artifactKey).toBe(true);
        expect(hit.snippet.length).toBeGreaterThan(0);
      }
    }
    expect(total).toBeGreaterThan(0);

    // second poll: 304 on the served ETag, no artifact refetched
    const fetched = recorder.artifactKeys.length;
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
    expect(recorder.manifestEtags).toEqual([null, `"${manifest.generationId}"`]);
    expect(recorder.artifactKeys).toHaveLength(fetched);
  });

  it("content-api's own artifact route answers 404 for a server-only key (the plane the index reads holds none)", async () => {
    for (const key of secureKeys) {
      const response = await fetch(`${baseUrl}/v1/content/artifacts/${key}`);
      expect(response.status).toBe(404);
    }
  });
});
