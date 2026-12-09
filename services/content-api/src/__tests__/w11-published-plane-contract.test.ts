/**
 * W11-CD (WAVE11_EXECUTION_BRIEF §4 "W11-CD", test 1) — the published-plane contract
 * `docs/architecture/CONTENT_DELIVERY_PUBLISHED_PLANE.md` against the running content-api.
 *
 * Proves:
 *   - the doc's §1 route table (between the `w11-cd:route-inventory` markers) equals the routes `createContentApp`
 *     registers, and its `delivery` rows are exactly W6-F's `DELIVERY_ROUTE_PATHS`;
 *   - every registered public delivery route's 200 response validates (Ajv) against the W6-C `content-delivery.v1`
 *     `$defs` its doc row names: over a synthetic generation built from the W6-C / KE / QB goldens with A's writer
 *     (READY public catalog, topics and KE content versions; a HELD KE version; secure pool and learner questions) and
 *     over the baked g0. The manifest envelope has no W6-C `$def` (doc §9), so it is validated by a schema composed
 *     only of W6-C parts;
 *   - the legacy `/v1/topics/:slug` body validates against `DeliveryTopicArtifact` and `/v1/content/version` minus the
 *     additive `generationId` against `DeliveryContentVersion` (the two legacy schema claims of the doc);
 *   - the validation bites (an extra key on a served body, an extra manifest key, a secure-pool body).
 *
 * Read-only over the repo: the doc, the goldens and the registered schemas; generations are written to a temp root.
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { createContentApp, type ContentAppInstance } from "../app.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import { staticGenerationSource, type GenerationStoreView } from "../delivery/generation-store.js";
import { switchPointer, writeGeneration, type GenerationEntryInput } from "../delivery/generation-writer.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";
import { DELIVERY_ROUTE_PATHS } from "../routes/delivery.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../../..");
const DOC_PATH = path.join(REPO_ROOT, "docs/architecture/CONTENT_DELIVERY_PUBLISHED_PLANE.md");
const CONFORMANCE = path.join(REPO_ROOT, "contracts/conformance");
const SCHEMA_ID = "https://contracts.kpss-os.dev/schema/shared/content-delivery.v1.json";

const TEST_CONFIG = Object.freeze({
  serviceName: "kpss-content-api-w11cd",
  environment: "w11cd-published-plane",
  port: 0,
  serviceAuthCallersJson: JSON.stringify({ core: "w11cd-synthetic-core-credential" }),
});

// ---------------------------------------------------------------------------------------------------------------------
// The doc's route table
// ---------------------------------------------------------------------------------------------------------------------

type Plane = "delivery" | "legacy" | "ops" | "internal";
interface DocRoute {
  method: string;
  path: string;
  plane: Plane;
  /** Backticked identifiers of the "200 body schema" cell (`$defs` names and DTO names). */
  schemaIdentifiers: string[];
}

const BEGIN = "<!-- w11-cd:route-inventory:begin -->";
const END = "<!-- w11-cd:route-inventory:end -->";
const PLANES: readonly Plane[] = ["delivery", "legacy", "ops", "internal"];

function splitRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) throw new Error(`not a table row: ${line}`);
  return trimmed.slice(1, -1).split("|").map((c) => c.trim());
}

const unquote = (cell: string) => cell.replace(/^`|`$/g, "");

/** Parses the route table between the markers (exactly one block; header + separator + rows). */
function parseRouteInventory(doc: string): DocRoute[] {
  const start = doc.indexOf(BEGIN);
  const end = doc.indexOf(END);
  if (start < 0 || end < 0 || end < start) throw new Error("route-inventory markers missing or out of order");
  if (doc.indexOf(BEGIN, start + 1) >= 0 || doc.indexOf(END, end + 1) >= 0) throw new Error("route-inventory markers repeated");
  const lines = doc
    .slice(start + BEGIN.length, end)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const [header, separator, ...rows] = lines;
  if (!header || !separator) throw new Error("route table has no header");
  const columns = splitRow(header);
  if (columns.slice(0, 4).join("|") !== "Method|Path|Plane|200 body schema") throw new Error(`unexpected columns: ${columns.join("|")}`);
  if (!splitRow(separator).every((c) => /^:?-+:?$/.test(c))) throw new Error("route table separator missing");
  return rows.map((line) => {
    const cells = splitRow(line);
    if (cells.length !== columns.length) throw new Error(`row has ${cells.length} cells, header ${columns.length}: ${line}`);
    const plane = cells[2] as Plane;
    if (!PLANES.includes(plane)) throw new Error(`unknown plane ${cells[2]}`);
    const schemaIdentifiers = [...cells[3]!.matchAll(/`([A-Z][A-Za-z0-9]*(?:\[\])?)`/g)].map((m) => m[1]!.replace(/\[\]$/, ""));
    return { method: cells[0]!, path: unquote(cells[1]!), plane, schemaIdentifiers };
  });
}

const routeKey = (r: { method: string; path: string }) => `${r.method} ${r.path}`;

// ---------------------------------------------------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------------------------------------------------

type Validate = ((v: unknown) => boolean) & { errors?: unknown };

/** The `$defs` each delivery route's 200 body is validated against (must equal the doc row's W6-C identifiers). */
const DELIVERY_DEFS: Record<string, readonly string[]> = {
  [`GET ${DELIVERY_ROUTE_PATHS.manifest}`]: ["DeliveryManifest", "DeliveryManifestEntry", "DeliveryManifestOrigin", "DeliveryManifestSources"],
  [`GET ${DELIVERY_ROUTE_PATHS.artifact}`]: ["DeliveryCatalogArtifact", "DeliveryTopicArtifact", "KeContentVersionDeliveryArtifact"],
  [`GET ${DELIVERY_ROUTE_PATHS.contentVersion}`]: ["KeContentVersionDeliveryArtifact"],
};

const ARTIFACT_DEF_BY_KIND: Record<string, string> = {
  catalog: "DeliveryCatalogArtifact",
  topic: "DeliveryTopicArtifact",
  ke_content_version: "KeContentVersionDeliveryArtifact",
};

const PUBLIC_MANIFEST_SCHEMA_ID = "urn:kpss:w11-cd:public-delivery-manifest";
/** The public manifest projection, composed ONLY of W6-C parts (no envelope `$def` exists; doc §9). */
const PUBLIC_MANIFEST_SCHEMA = {
  $id: PUBLIC_MANIFEST_SCHEMA_ID,
  type: "object",
  additionalProperties: false,
  required: ["generationId", "generationSequence", "createdAt", "origin", "studyContentRevision", "entries"],
  properties: {
    // T2: "g" + generationSequence + "-" + manifestKey[0:12]
    generationId: { type: "string", pattern: "^g(0|[1-9][0-9]*)-[0-9a-f]{12}$" },
    generationSequence: { $ref: `${SCHEMA_ID}#/$defs/DeliveryManifest/properties/generationSequence` },
    createdAt: { $ref: `${SCHEMA_ID}#/$defs/DeliveryManifest/properties/createdAt` },
    origin: { $ref: `${SCHEMA_ID}#/$defs/DeliveryManifestOrigin` },
    studyContentRevision: { $ref: `${SCHEMA_ID}#/$defs/DeliveryManifestSources/properties/studyContentRevision` },
    entries: { type: "array", items: { $ref: `${SCHEMA_ID}#/$defs/DeliveryManifestEntry` } },
  },
} as const;

let defOf: (def: string) => Validate;
let publicManifestValidate: Validate;

const expectValid = (validate: Validate, value: unknown, what: string) => {
  expect(validate(value), `${what}: ${JSON.stringify(validate.errors)}`).toBe(true);
};

// ---------------------------------------------------------------------------------------------------------------------
// Synthetic generation from the goldens (A's writer)
// ---------------------------------------------------------------------------------------------------------------------

interface GoldenArtifact {
  name: string;
  artifactKind: string;
  logicalKey: string;
  body: Record<string, unknown>;
}
interface VersionVector {
  name: string;
  response: Record<string, unknown> & { publishSequence: number; contentHash: string };
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(path.join(CONFORMANCE, file), "utf8")) as T;
}

const HELD_CV = "00000000-0000-4000-8000-0000011c0001";

function syntheticEntries(artifacts: GoldenArtifact[], ke: VersionVector[], qb: VersionVector[]): GenerationEntryInput[] {
  const art = (name: string) => {
    const found = artifacts.find((a) => a.name === name);
    if (!found) throw new Error(`golden artifact ${name} missing`);
    return found;
  };
  const entries: GenerationEntryInput[] = [
    { artifactKind: "catalog", logicalKey: "catalog", body: art("catalog").body },
    { artifactKind: "topic", logicalKey: art("topic-with-sections").logicalKey, body: art("topic-with-sections").body },
    { artifactKind: "topic", logicalKey: art("topic-without-items").logicalKey, body: art("topic-without-items").body },
    { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: art("secure-game-pool").body },
  ];
  for (const v of ke) {
    const id = v.response.contentVersionId as string;
    entries.push({
      artifactKind: "ke_content_version",
      logicalKey: id,
      body: v.response,
      sourceVersionId: id,
      sourcePublishSequence: v.response.publishSequence,
      sourceContentHash: v.response.contentHash,
      projectionVersion: "ke-delivery-v1",
    });
  }
  entries.push({
    artifactKind: "ke_content_version",
    logicalKey: HELD_CV,
    body: null,
    sourceVersionId: HELD_CV,
    sourcePublishSequence: 3,
    sourceContentHash: "c".repeat(64),
    projectionVersion: "ke-delivery-v1",
    status: "HELD",
    heldReason: "NOT_DELIVERABLE: w11-cd synthetic held entry",
  });
  for (const v of qb) {
    const id = v.response.questionVersionId as string;
    entries.push({
      artifactKind: "learner_question",
      logicalKey: id,
      body: v.response,
      sourceVersionId: id,
      sourcePublishSequence: v.response.publishSequence,
      sourceContentHash: v.response.contentHash,
    });
  }
  return entries;
}

// ---------------------------------------------------------------------------------------------------------------------

const temps: string[] = [];
const apps: ContentAppInstance[] = [];
let docRoutes: DocRoute[];
let synthetic: GenerationStoreView;
let syntheticUrl: string;
let keIds: string[];

async function serve(view: GenerationStoreView): Promise<{ app: ContentAppInstance; baseUrl: string }> {
  const app = createContentApp({ config: TEST_CONFIG, generations: staticGenerationSource(view) });
  apps.push(app);
  const { port } = await app.server.listen(0, "127.0.0.1");
  return { app, baseUrl: `http://127.0.0.1:${port}` };
}

function registeredRoutes(app: ContentAppInstance): string[] {
  return [...(app.server as unknown as { routes: Map<string, unknown> }).routes.keys()].sort();
}

beforeAll(async () => {
  docRoutes = parseRouteInventory(await readFile(DOC_PATH, "utf8"));

  const reg = (await loadRegistry()) as { modules: Array<{ id: string; doc: object }> };
  expect(reg.modules.some((m) => m.id === SCHEMA_ID), "content-delivery.v1 is registered (W6-C)").toBe(true);
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  ajv.addSchema(PUBLIC_MANIFEST_SCHEMA);
  defOf = (def: string) => {
    const v = ajv.getSchema(`${SCHEMA_ID}#/$defs/${def}`) as Validate | undefined;
    if (!v) throw new Error(`content-delivery.v1 has no $defs/${def}`);
    return v;
  };
  publicManifestValidate = ajv.getSchema(PUBLIC_MANIFEST_SCHEMA_ID) as Validate;

  const artifacts = (await readJson<{ artifacts: GoldenArtifact[] }>("content-delivery.artifacts.v1.golden.json")).artifacts;
  const ke = (await readJson<{ vectors: VersionVector[] }>("knowledge-engine.get-content-version-delivery.v1.golden.json")).vectors;
  const qb = (await readJson<{ vectors: VersionVector[] }>("question-bank.get-learner-question-artifact.v1.golden.json")).vectors;
  keIds = ke.map((v) => v.response.contentVersionId as string);

  const root = await mkdtemp(path.join(os.tmpdir(), "w11cd-published-plane-"));
  temps.push(root);
  const sealed = await writeGeneration(root, {
    origin: "MATERIALIZED",
    sources: { studyContentRevision: null, backbone: null },
    generationSequence: 1,
    parentManifestKey: null,
    createdAt: "2026-11-20T09:00:00.000Z",
    entries: syntheticEntries(artifacts, ke, qb),
  });
  await switchPointer(root, sealed, { reason: "w11-cd synthetic" });
  synthetic = (await loadCurrentGeneration(root)).view;
  syntheticUrl = (await serve(synthetic)).baseUrl;
});

afterAll(async () => {
  for (const app of apps) await app.close().catch(() => undefined);
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url);
  const text = await res.text();
  return { status: res.status, body: text.length > 0 ? JSON.parse(text) : null };
}

interface PublicManifestBody {
  entries: Array<{ artifactKind: string; logicalKey: string; artifactKey: string | null; visibility: string; status: string }>;
}

/** Fetches the manifest and every listed artifact / content version, validating each against its W6-C `$def`. */
async function validateDeliveryPlane(baseUrl: string): Promise<{ defsUsed: Map<string, Set<string>>; served: number }> {
  const defsUsed = new Map<string, Set<string>>(Object.keys(DELIVERY_DEFS).map((k) => [k, new Set<string>()]));
  const markDefUsed = (route: string, def: string) => defsUsed.get(route)!.add(def);

  const manifestRoute = `GET ${DELIVERY_ROUTE_PATHS.manifest}`;
  const manifest = await getJson(`${baseUrl}${DELIVERY_ROUTE_PATHS.manifest}`);
  expect(manifest.status).toBe(200);
  expectValid(publicManifestValidate, manifest.body, "public manifest (composed of W6-C parts)");
  for (const part of DELIVERY_DEFS[manifestRoute]!) markDefUsed(manifestRoute, part);
  const body = manifest.body as PublicManifestBody;
  expect(body.entries.length).toBeGreaterThan(0);

  let served = 0;
  const artifactRoute = `GET ${DELIVERY_ROUTE_PATHS.artifact}`;
  const lookupRoute = `GET ${DELIVERY_ROUTE_PATHS.contentVersion}`;
  for (const entry of body.entries) {
    const def = ARTIFACT_DEF_BY_KIND[entry.artifactKind];
    expect(def, `public kind ${entry.artifactKind} has a W6-C artifact def`).toBeDefined();
    const res = await getJson(`${baseUrl}/v1/content/artifacts/${entry.artifactKey}`);
    expect(res.status, entry.logicalKey).toBe(200);
    expectValid(defOf(def!), res.body, `artifact ${entry.artifactKind}/${entry.logicalKey}`);
    markDefUsed(artifactRoute, def!);
    served += 1;
    if (entry.artifactKind === "ke_content_version") {
      const lookup = await getJson(`${baseUrl}/v1/content/content-versions/${encodeURIComponent(entry.logicalKey)}`);
      expect(lookup.status, entry.logicalKey).toBe(200);
      expectValid(defOf("KeContentVersionDeliveryArtifact"), lookup.body, `content version ${entry.logicalKey}`);
      markDefUsed(lookupRoute, "KeContentVersionDeliveryArtifact");
      served += 1;
    }
  }
  return { defsUsed, served };
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W11-CD published-plane contract: the doc's route table", () => {
  it("parses exactly one table with a plane for every row and no duplicate route", () => {
    expect(docRoutes.length).toBe(12);
    const keys = docRoutes.map(routeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("equals the routes createContentApp registers (no undocumented and no stale route)", async () => {
    const { app } = await serve(synthetic);
    expect(docRoutes.map(routeKey).sort()).toEqual(registeredRoutes(app));
  });

  it("its delivery rows are exactly W6-F's DELIVERY_ROUTE_PATHS (GET), and only internal rows are POST or /internal/", () => {
    const delivery = docRoutes.filter((r) => r.plane === "delivery").map(routeKey).sort();
    expect(delivery).toEqual(Object.values(DELIVERY_ROUTE_PATHS).map((p) => `GET ${p}`).sort());
    const internal = docRoutes.filter((r) => r.method !== "GET" || r.path.includes("/internal/"));
    expect(internal.map((r) => r.plane)).toEqual(["internal"]);
  });

  it("each delivery row names exactly the W6-C $defs its response is validated against", () => {
    for (const row of docRoutes.filter((r) => r.plane === "delivery")) {
      const w6cNames = [...new Set(row.schemaIdentifiers.filter((id) => /^(Delivery|Ke)[A-Za-z]+$/.test(id)))].sort();
      expect(w6cNames, routeKey(row)).toEqual([...DELIVERY_DEFS[routeKey(row)]!].sort());
    }
  });

  it("the parser refuses a missing marker, a bad separator and an unknown plane (bite)", () => {
    expect(() => parseRouteInventory("no markers")).toThrow(/markers/);
    const table = (rows: string) =>
      `${BEGIN}\n| Method | Path | Plane | 200 body schema |\n${rows}\n${END}`;
    expect(() => parseRouteInventory(table("| GET | `/x` | delivery | `A` |"))).toThrow(/separator/);
    expect(() => parseRouteInventory(table("|---|---|---|---|\n| GET | `/x` | public | `A` |"))).toThrow(/unknown plane/);
    expect(parseRouteInventory(table("|---|---|---|---|\n| GET | `/x` | ops | `A`, `B[]` |"))).toEqual([
      { method: "GET", path: "/x", plane: "ops", schemaIdentifiers: ["A", "B"] },
    ]);
  });
});

describe("W11-CD published-plane contract: delivery responses validate against W6-C", () => {
  it("synthetic generation: manifest, every READY public artifact and every content-version lookup validate", async () => {
    const { defsUsed, served } = await validateDeliveryPlane(syntheticUrl);
    // catalog + 2 topics + every READY KE version (artifact and lookup); held / secure entries are not listed
    expect(served).toBe(3 + 2 * keIds.length);
    for (const [route, defs] of defsUsed) expect([...defs].sort(), route).toEqual([...DELIVERY_DEFS[route]!].sort());
  });

  it("baked g0: the manifest and its 65 public artifacts validate", async () => {
    const g0 = (await loadCurrentGeneration(BAKED_GENERATIONS_DIR)).view;
    const { baseUrl } = await serve(g0);
    const { served } = await validateDeliveryPlane(baseUrl);
    expect(served).toBe(65);
  }, 60_000);

  it("the validation bites: an extra key on a served artifact, an extra manifest key and a secure-pool body are rejected", async () => {
    const manifest = (await getJson(`${syntheticUrl}${DELIVERY_ROUTE_PATHS.manifest}`)).body as Record<string, unknown> & PublicManifestBody;
    expect(publicManifestValidate({ ...manifest, backbone: null })).toBe(false);
    expect(publicManifestValidate({ ...manifest, entries: [{ ...manifest.entries[0]!, visibility: "secure" }] })).toBe(false);

    const topicEntry = manifest.entries.find((e) => e.artifactKind === "topic")!;
    const topic = (await getJson(`${syntheticUrl}/v1/content/artifacts/${topicEntry.artifactKey}`)).body as Record<string, unknown>;
    expect(defOf("DeliveryTopicArtifact")(topic)).toBe(true);
    expect(defOf("DeliveryTopicArtifact")({ ...topic, correct_answer: "x" })).toBe(false);

    const poolEntry = synthetic.manifest.entries.find((e) => e.artifactKind === "secure_game_pool")!;
    const pool = synthetic.getArtifact(poolEntry.artifactKey!)!.body;
    for (const def of Object.values(ARTIFACT_DEF_BY_KIND)) expect(defOf(def)(pool), def).toBe(false);
  });
});

describe("W11-CD published-plane contract: the doc's legacy schema claims", () => {
  it("/v1/topics/:slug validates against DeliveryTopicArtifact; /v1/content/version minus generationId against DeliveryContentVersion", async () => {
    const topicRow = docRoutes.find((r) => r.path === "/v1/topics/:slug")!;
    expect(topicRow.schemaIdentifiers).toContain("DeliveryTopicArtifact");
    const versionRow = docRoutes.find((r) => r.path === "/v1/content/version")!;
    expect(versionRow.schemaIdentifiers).toContain("DeliveryContentVersion");

    for (const entry of synthetic.manifest.entries.filter((e) => e.artifactKind === "topic")) {
      const res = await getJson(`${syntheticUrl}/v1/topics/${encodeURIComponent(entry.logicalKey)}`);
      expect(res.status, entry.logicalKey).toBe(200);
      expectValid(defOf("DeliveryTopicArtifact"), res.body, `/v1/topics/${entry.logicalKey}`);
    }

    const version = await getJson(`${syntheticUrl}/v1/content/version`);
    expect(version.status).toBe(200);
    const { generationId, ...legacy } = version.body as Record<string, unknown>;
    expect(generationId).toBe(synthetic.generationId);
    expectValid(defOf("DeliveryContentVersion"), legacy, "/v1/content/version without generationId");
  });
});
