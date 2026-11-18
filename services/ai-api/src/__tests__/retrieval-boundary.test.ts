/**
 * W10-D — the published-plane boundary (WAVE10 §4 W10-D "Boundary", D-W10-9, §AI17):
 *  - a server-only kind (`learner_question`, `secure_game_pool`) or a non-public entry listed in the public manifest →
 *    the generation is refused with 0 artifact fetches;
 *  - a planted answer-key sentinel (`correct_answer`, `answerKey`, an option `isCorrect`) or a hash mismatch → refused;
 *  - over real HTTP, the request recorder sees only `GET /v1/content/manifest` and `GET /v1/content/artifacts/<key>`,
 *    with no credential or user header, and a search sends nothing at all;
 *  - static fence: `services/ai-api/src/retrieval/**` names no internal route, no foreign service, no database client,
 *    no Spring URL and no direct `fetch(` — and every check bites on a planted source.
 */

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keCanonicalJson } from "@kpss/contracts";

import {
  CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX,
  CONTENT_DELIVERY_MANIFEST_PATH,
  createContentDeliveryClient,
  type ArtifactFetchResult,
  type ContentDeliveryClient,
  type ManifestFetchResult,
} from "../retrieval/content-delivery-client.js";
import { extractDocuments, GenerationRefusedError, validatePublicManifest, verifyArtifact } from "../retrieval/generation-build.js";
import { createRetrievalPort } from "../retrieval/index.js";
import { createPublishedPlaneRetrieval } from "../retrieval/published-plane-retrieval.js";

const keyOf = (body: unknown): string => createHash("sha256").update(keCanonicalJson(body), "utf8").digest("hex");

interface Artifact {
  readonly artifactKind: string;
  readonly logicalKey: string;
  readonly visibility?: string;
  readonly body: unknown;
}

function topicBody(slug: string, extraSection: Record<string, unknown> = {}) {
  return {
    slug,
    title: `Konu ${slug}`,
    subjectSlug: "tarih",
    subjectLabel: "Tarih",
    itemCount: 1,
    sections: [{ step: 1, title: "Bölüm", rule: `Kural metni ${slug}`, ...extraSection }],
  };
}

function manifestOf(sequence: number, artifacts: readonly Artifact[]) {
  const entries = artifacts.map((a) => ({
    artifactKind: a.artifactKind,
    logicalKey: a.logicalKey,
    visibility: a.visibility ?? "public",
    artifactKey: keyOf(a.body),
    sourceVersionId: null,
    sourcePublishSequence: null,
    sourceContentHash: null,
    projectionVersion: null,
    status: "READY",
    heldReason: null,
  }));
  return {
    generationId: `g${sequence}-${keyOf(entries).slice(0, 12)}`,
    generationSequence: sequence,
    createdAt: "1970-01-01T00:00:00.000Z",
    origin: "STUDY_CONTENT_BASELINE",
    studyContentRevision: null,
    entries,
  };
}

/** In-process client over a manifest + artifact map (for the refusal rules). */
class MapClient implements ContentDeliveryClient {
  readonly artifactCalls: string[] = [];
  constructor(
    private readonly manifest: unknown,
    private readonly artifacts: Map<string, unknown>,
  ) {}
  async getManifest(): Promise<ManifestFetchResult> {
    return { kind: "manifest", etag: '"x"', body: structuredClone(this.manifest) };
  }
  async getArtifact(key: string): Promise<ArtifactFetchResult> {
    this.artifactCalls.push(key);
    const body = this.artifacts.get(key);
    return body === undefined ? { kind: "unavailable", reason: "status" } : { kind: "artifact", body: structuredClone(body) };
  }
}

function clientFor(artifacts: readonly Artifact[]) {
  return new MapClient(manifestOf(1, artifacts), new Map(artifacts.map((a) => [keyOf(a.body), a.body])));
}

const CLEAN: Artifact[] = [
  { artifactKind: "topic", logicalKey: "a-konu", body: topicBody("a-konu") },
  { artifactKind: "topic", logicalKey: "b-konu", body: topicBody("b-konu") },
];

describe("W10-D refusal rules", () => {
  it("baseline: a clean public generation is indexed", async () => {
    const client = clientFor(CLEAN);
    const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
    expect(await port.refresh()).toMatchObject({ kind: "swapped", artifactCount: 2 });
  });

  for (const kind of ["learner_question", "secure_game_pool"]) {
    it(`a ${kind} entry listed as public → refused, 0 artifact fetches, N kept`, async () => {
      const incidents: unknown[] = [];
      const good = clientFor(CLEAN);
      const port = createPublishedPlaneRetrieval({ client: good, pollMs: 60_000, onIncident: (i) => incidents.push(i) });
      await port.refresh();
      const servedGeneration = port.status().generationId;

      const planted = [...CLEAN, { artifactKind: kind, logicalKey: kind === "secure_game_pool" ? kind : "0d6f1d1e-0000-4000-8000-000000000001", visibility: "public", body: { items: [] } }];
      const bad = clientFor(planted);
      const refused = createPublishedPlaneRetrieval({ client: bad, pollMs: 60_000, onIncident: (i) => incidents.push(i) });
      expect(await refused.refresh()).toMatchObject({ kind: "refused", code: "SECURE_KIND_LISTED_PUBLIC" });
      expect(bad.artifactCalls).toEqual([]);
      expect(refused.status().state).toBe("NO_INDEX");
      expect(incidents).toEqual([expect.objectContaining({ code: "SECURE_KIND_LISTED_PUBLIC", artifactKey: null })]);
      expect(port.status().generationId).toBe(servedGeneration);
    });
  }

  it("a public kind with visibility != public, an unknown kind, a HELD or keyless entry → refused before any fetch", async () => {
    const cases: [Artifact[], string, ((m: ReturnType<typeof manifestOf>) => void)?][] = [
      [[...CLEAN, { artifactKind: "topic", logicalKey: "c-konu", visibility: "secure", body: topicBody("c-konu") }], "NON_PUBLIC_VISIBILITY"],
      [[...CLEAN, { artifactKind: "game_bundle", logicalKey: "x", body: { x: 1 } }], "UNKNOWN_KIND"],
      [CLEAN, "MANIFEST_INVALID", (m) => Object.assign(m.entries[0], { status: "HELD", heldReason: "held" })],
      [CLEAN, "MANIFEST_INVALID", (m) => Object.assign(m.entries[1], { artifactKey: null })],
      [CLEAN, "MANIFEST_INVALID", (m) => Object.assign(m, { generationId: "not-a-generation" })],
    ];
    for (const [artifacts, code, mutate] of cases) {
      const manifest = manifestOf(1, artifacts);
      mutate?.(manifest);
      const client = new MapClient(manifest, new Map(artifacts.map((a) => [keyOf(a.body), a.body])));
      const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
      expect(await port.refresh(), code).toMatchObject({ kind: "refused", code });
      expect(client.artifactCalls, code).toEqual([]);
    }
    expect(() => validatePublicManifest(null)).toThrow(GenerationRefusedError);
    expect(() => validatePublicManifest({ generationId: "g1-000000000000" })).toThrow(GenerationRefusedError);
  });

  it("each planted answer-key sentinel → refused (correct_answer, answerKey, option isCorrect, leak canary)", async () => {
    const plants: Record<string, unknown>[] = [
      { correct_answer: "B" },
      { answerKey: { correctOptionId: "o1" } },
      { options: [{ id: "o1", text: "A", isCorrect: true }] },
      { note: "LEAK-CANARY-0001" },
    ];
    for (const plant of plants) {
      const artifacts: Artifact[] = [CLEAN[0], { artifactKind: "topic", logicalKey: "b-konu", body: topicBody("b-konu", plant) }];
      const client = clientFor(artifacts);
      const port = createPublishedPlaneRetrieval({ client, pollMs: 60_000 });
      const outcome = await port.refresh();
      expect(outcome, JSON.stringify(plant)).toMatchObject({ kind: "refused", code: "ANSWER_KEY_SENTINEL" });
      expect(port.status().state).toBe("NO_INDEX");
    }
  });

  it("a body that does not hash to its artifactKey → refused; a body of the wrong shape → refused", async () => {
    const body = topicBody("a-konu");
    expect(() => verifyArtifact("g1-000000000000", keyOf(body), { ...body, title: "x" })).toThrow(/ARTIFACT_HASH_MISMATCH/);
    expect(() => verifyArtifact("g1-000000000000", keyOf(body), body)).not.toThrow();

    const wrongSlug: Artifact[] = [{ artifactKind: "topic", logicalKey: "other-slug", body: topicBody("a-konu") }];
    expect(await createPublishedPlaneRetrieval({ client: clientFor(wrongSlug), pollMs: 60_000 }).refresh()).toMatchObject({
      kind: "refused",
      code: "ARTIFACT_INVALID",
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// ke_content_version: verification + extraction pinned on the W6-C conformance golden
// ---------------------------------------------------------------------------------------------------------------------

interface GoldenArtifact {
  readonly name: string;
  readonly artifactKind: string;
  readonly visibility: string;
  readonly logicalKey: string;
  readonly artifactKey: string;
  readonly body: Record<string, unknown>;
}

const ARTIFACTS_GOLDEN = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../contracts/conformance/content-delivery.artifacts.v1.golden.json",
);

describe("W10-D ke_content_version (conformance golden ke-content-version-assessment)", () => {
  const golden = JSON.parse(readFileSync(ARTIFACTS_GOLDEN, "utf8")) as { artifacts: GoldenArtifact[] };
  const ke = golden.artifacts.find((a) => a.name === "ke-content-version-assessment");
  const GEN = "g1-000000000000";

  it("the fixture is the public KE kind and its key is sha256(JCS(body))", () => {
    expect(ke).toBeDefined();
    expect(ke!.artifactKind).toBe("ke_content_version");
    expect(ke!.visibility).toBe("public");
    expect(keyOf(ke!.body)).toBe(ke!.artifactKey);
  });

  it("verifies, and extracts the learner text only (ids, versions and bookkeeping members skipped)", () => {
    const entry = { artifactKind: "ke_content_version" as const, logicalKey: ke!.logicalKey, artifactKey: ke!.artifactKey };
    expect(() => verifyArtifact(GEN, ke!.artifactKey, ke!.body)).not.toThrow();
    const documents = extractDocuments(GEN, entry, ke!.body);
    expect(documents).toEqual([
      {
        artifactKey: ke!.artifactKey,
        artifactKind: "ke_content_version",
        subject: null,
        topic: null,
        text: "assessment — Ekvator'un enlem değeri kaçtır? (sentetik) — 90° — 0° — 45° — 180° — lo-enlem-01 — orta",
      },
    ]);
    const text = documents[0]!.text;
    for (const id of [ke!.logicalKey, "00000000-0000-4000-8000-0000000ab001", "1.2.0", "ke-delivery-v1"]) {
      expect(text, id).not.toContain(id);
    }
  });

  it("a mismatched contentVersionId, or a missing deliveryBody → ARTIFACT_INVALID", () => {
    const entry = { artifactKind: "ke_content_version" as const, logicalKey: ke!.logicalKey, artifactKey: ke!.artifactKey };
    const otherId = { ...ke!.body, contentVersionId: "00000000-0000-4000-8000-000000600099" };
    expect(() => extractDocuments(GEN, entry, otherId)).toThrow(/ARTIFACT_INVALID/);
    const noBody: Record<string, unknown> = { ...ke!.body };
    delete noBody.deliveryBody;
    expect(() => extractDocuments(GEN, entry, noBody)).toThrow(/ARTIFACT_INVALID/);
    expect(() => extractDocuments(GEN, { ...entry, logicalKey: "00000000-0000-4000-8000-000000600099" }, ke!.body)).toThrow(
      /ARTIFACT_INVALID/,
    );
  });

  it("a generation carrying the KE content version is built, swapped and searchable; a mismatched logical key refuses it", async () => {
    const artifacts: Artifact[] = [...CLEAN, { artifactKind: "ke_content_version", logicalKey: ke!.logicalKey, body: ke!.body }];
    const port = createPublishedPlaneRetrieval({ client: clientFor(artifacts), pollMs: 60_000 });
    expect(await port.refresh()).toMatchObject({ kind: "swapped", artifactCount: 3 });
    const result = await port.search({ text: "ekvator enlem", limit: 3 });
    expect(result.hits?.[0]).toMatchObject({ artifactKey: ke!.artifactKey });

    const wrongKey: Artifact[] = [...CLEAN, { artifactKind: "ke_content_version", logicalKey: "00000000-0000-4000-8000-000000600099", body: ke!.body }];
    expect(await createPublishedPlaneRetrieval({ client: clientFor(wrongKey), pollMs: 60_000 }).refresh()).toMatchObject({
      kind: "refused",
      code: "ARTIFACT_INVALID",
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Request recorder over real HTTP
// ---------------------------------------------------------------------------------------------------------------------

interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
}

describe("W10-D request recorder (real HTTP through the public client)", () => {
  const artifacts: Artifact[] = [...CLEAN, { artifactKind: "topic", logicalKey: "c-konu", body: topicBody("c-konu") }];
  const manifest = manifestOf(3, artifacts);
  const bodies = new Map(artifacts.map((a) => [keyOf(a.body), keCanonicalJson(a.body)]));
  const recorded: RecordedRequest[] = [];
  let server: Server;
  let baseUrl = "";

  beforeAll(async () => {
    server = createServer((req, res) => {
      recorded.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
      const etag = `"${manifest.generationId}"`;
      if (req.url === CONTENT_DELIVERY_MANIFEST_PATH) {
        if (req.headers["if-none-match"] === etag) {
          res.writeHead(304, { etag }).end();
          return;
        }
        res.writeHead(200, { "content-type": "application/json", etag }).end(keCanonicalJson(manifest));
        return;
      }
      const key = req.url?.startsWith(CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX) ? req.url.slice(CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX.length) : "";
      const body = bodies.get(key);
      if (body === undefined) {
        res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
        return;
      }
      res.writeHead(200, { "content-type": "application/json" }).end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("sees only the two delivery paths, GET only, no credential or user header; 304 on the second poll; search sends nothing", async () => {
    const port = createRetrievalPort(
      { retrievalEnabled: true, retrievalVectorEnabled: false, retrievalPollMs: 60_000, content: { baseUrl } },
    );
    expect(recorded).toHaveLength(0); // constructing makes no request
    expect(await port.refresh()).toMatchObject({ kind: "swapped", generationId: manifest.generationId, artifactCount: 3 });
    expect(await port.refresh()).toEqual({ kind: "not_modified" });

    const allowed = new Set([CONTENT_DELIVERY_MANIFEST_PATH, ...[...bodies.keys()].map((k) => `${CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX}${k}`)]);
    expect(recorded.length).toBe(5);
    for (const request of recorded) {
      expect(request.method).toBe("GET");
      expect(allowed.has(request.url), request.url).toBe(true);
      for (const banned of ["x-service-auth", "x-service-caller", "authorization", "cookie", "x-user-id"]) {
        expect(request.headers[banned], banned).toBeUndefined();
      }
    }
    expect(recorded.filter((r) => r.url === CONTENT_DELIVERY_MANIFEST_PATH).map((r) => r.headers["if-none-match"])).toEqual([
      undefined,
      `"${manifest.generationId}"`,
    ]);

    const before = recorded.length;
    const learnerText = "Ben 33333333-3333-4333-8333-000000000001 numaralı öğrenciyim, Konu a-konu nedir?";
    const result = await port.search({ text: learnerText, limit: 3 });
    expect(result.hits!.length).toBeGreaterThan(0);
    expect(recorded.length).toBe(before);
  });

  it("the client refuses a malformed artifact key (no request is built from it)", async () => {
    const client = createContentDeliveryClient({ baseUrl });
    const before = recorded.length;
    await expect(client.getArtifact("../internal")).rejects.toThrow(/64 lowercase hex/);
    expect(recorded.length).toBe(before);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Static fence over services/ai-api/src/retrieval/**
// ---------------------------------------------------------------------------------------------------------------------

const RETRIEVAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../retrieval");

/** Each rule bans one class of reach outside the public published plane. Scanned over the whole file text. */
const FENCE_RULES: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: "internal route", pattern: /\/v1\/internal\// },
  { name: "foreign content owner (KE)", pattern: /knowledge-engine/i },
  { name: "foreign content owner (QB)", pattern: /question-bank/i },
  { name: "authoring plane", pattern: /authoring/i },
  { name: "server-only artifact folder", pattern: /secure\// },
  { name: "database client", pattern: /postgres|drizzle-orm|@supabase\/|DATABASE_URL/i },
  { name: "Spring URL", pattern: /SPRING_|KPSS_PLATFORM_|PLATFORM_BASE_URL|:8080\b|spring-platform/ },
  { name: "direct fetch", pattern: /\bfetch\s*\(/ },
];

function fenceViolations(text: string): string[] {
  return FENCE_RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.name);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const abs = path.join(dir, name);
    return statSync(abs).isDirectory() ? listFiles(abs) : [abs];
  });
}

describe("W10-D static fence: AI/retrieval/** reaches only the public published plane", () => {
  it("the shipped retrieval files exist and none trips a rule", () => {
    const files = listFiles(RETRIEVAL_DIR).filter((f) => f.endsWith(".ts"));
    expect(files.map((f) => path.basename(f)).sort()).toEqual([
      "content-delivery-client.ts",
      "generation-build.ts",
      "index.ts",
      "lexical-index.ts",
      "published-plane-retrieval.ts",
      "text.ts",
    ]);
    for (const file of files) expect(fenceViolations(readFileSync(file, "utf8")), path.basename(file)).toEqual([]);
  });

  it("only the client names the delivery paths, and it sends through A1's owner-http public client", () => {
    for (const file of listFiles(RETRIEVAL_DIR)) {
      const text = readFileSync(file, "utf8");
      const namesPath = text.includes("/v1/content/");
      expect(namesPath, path.basename(file)).toBe(path.basename(file) === "content-delivery-client.ts");
    }
    const client = readFileSync(path.join(RETRIEVAL_DIR, "content-delivery-client.ts"), "utf8");
    expect(client).toMatch(/from "\.\.\/sources\/owner-http\.js"/);
    expect(client).toContain("createPublicHttpClient");
    expect(client).not.toContain("createOwnerHttpClient");
  });

  it("every rule bites on a planted source", () => {
    const plants: Record<string, string> = {
      "internal route": 'client.get({ path: "/v1/internal/progress/ai-context" });',
      "foreign content owner (KE)": 'import x from "../../knowledge-engine/x.js";',
      "foreign content owner (QB)": 'const url = "http://question-bank:3000";',
      "authoring plane": "const AUTHORING_URL = 1;",
      "server-only artifact folder": 'const p = "secure/" + key;',
      "database client": 'import postgres from "postgres";',
      "Spring URL": 'const base = process.env.SPRING_PLATFORM_BASE_URL ?? "http://127.0.0.1:8080";',
      "direct fetch": "await fetch (url);",
    };
    expect(Object.keys(plants).sort()).toEqual(FENCE_RULES.map((r) => r.name).sort());
    for (const [name, source] of Object.entries(plants)) expect(fenceViolations(source), name).toContain(name);
    expect(fenceViolations("const ok = createPublicHttpClient({ baseUrl, timeoutMs });")).toEqual([]);
  });
});
