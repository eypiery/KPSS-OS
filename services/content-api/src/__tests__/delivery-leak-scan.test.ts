/**
 * W6-F (WAVE6_EXECUTION_BRIEF §4 "W6-F"; T5, T9; Risk 3; D-W6-13) — the DELIVERY scan (`delivery/http/delivery-scan.ts`)
 * over what the delivery routes actually serve.
 *
 * Proves: over the served manifest projection, every served public artifact and every content-version lookup of a
 * synthetic generation that includes KE assessment projections WITH `options` (and a page, a block, a concept, a fact
 * node), the scan finds 0 hits — the answer-key ban, the leak-canary sentinel and the pool `secretValues` set
 * (test-13 semantics) never match; the same holds over the baked g0's 65 public artifacts; and the scan BITES: a planted
 * pool prompt, a planted `correct_answer` key, a planted leak-canary value, an embedded post-answer explanation, the KE
 * golden published bodies (with their answer material) and the secure pool itself are all caught. The sentinel marker
 * is pinned to the KE TS mirror (`KE_DELIVERY_SENTINEL_MARKER`).
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HttpServer } from "@kpss/service-core";
import { getPlayableLessons, getQuestionPool } from "@kpss/study-content";
import { findKeDeliverySentinels, KE_DELIVERY_SENTINEL_MARKER } from "../../../../packages/contracts/src/knowledge-engine-delivery.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreView } from "../delivery/generation-store.js";
import { switchPointer, writeGeneration, type GenerationEntryInput } from "../delivery/generation-writer.js";
import {
  DELIVERY_SECRET_TEXT_MIN_LENGTH,
  DELIVERY_SENTINEL_MARKER,
  assertDeliveryPayloadClean,
  buildPoolSecretValues,
  scanDeliveryPayload,
  type DeliverySecretSet,
} from "../delivery/http/delivery-scan.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";
import { registerDeliveryRoutes, type PublicDeliveryManifest } from "../routes/delivery.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFORMANCE = path.resolve(HERE, "../../../../contracts/conformance");
const HEAVY_TIMEOUT_MS = 60_000;

interface KeVector {
  name: string;
  publishedBody: Record<string, unknown>;
  response: { contentVersionId: string; publishSequence: number; contentHash: string; artifactKind: string; deliveryBody: unknown };
}

let secrets: DeliverySecretSet;
let keGolden: { secretSentinels: string[]; vectors: KeVector[] };
let poolGolden: { securePoolSentinels: string[]; artifacts: Array<{ name: string; body: Record<string, unknown> }> };
let view: GenerationStoreView;
let baseUrl: string;
let g0: GenerationStoreView;
let g0Url: string;
const servers: HttpServer[] = [];
const temps: string[] = [];

async function startServer(v: GenerationStoreView): Promise<string> {
  const server = new HttpServer({ serviceName: "w6f-delivery-leak-scan-test" });
  registerDeliveryRoutes(server, { generations: { current: () => v, readiness: () => ({ ok: true }) } });
  servers.push(server);
  const { port } = await server.listen(0, "127.0.0.1");
  return `http://127.0.0.1:${port}`;
}

/** Every payload the delivery routes serve for a view: manifest projection, each listed artifact, each KE lookup. */
async function servedPayloads(url: string): Promise<Array<{ where: string; body: unknown }>> {
  const out: Array<{ where: string; body: unknown }> = [];
  const manifest = (await (await fetch(`${url}/v1/content/manifest`)).json()) as PublicDeliveryManifest;
  out.push({ where: "/v1/content/manifest", body: manifest });
  for (const e of manifest.entries) {
    const res = await fetch(`${url}/v1/content/artifacts/${e.artifactKey}`);
    expect(res.status, e.logicalKey).toBe(200);
    out.push({ where: `/v1/content/artifacts/${e.artifactKey}`, body: await res.json() });
    if (e.artifactKind === "ke_content_version") {
      const lookup = await fetch(`${url}/v1/content/content-versions/${e.logicalKey}`);
      expect(lookup.status, e.logicalKey).toBe(200);
      out.push({ where: `/v1/content/content-versions/${e.logicalKey}`, body: await lookup.json() });
    }
  }
  // a lookup miss is part of the delivery surface too (its error envelope must be clean)
  const miss = await fetch(`${url}/v1/content/content-versions/00000000-0000-4000-8000-0000006dffff`);
  expect(miss.status).toBe(404);
  out.push({ where: "content-version miss", body: await miss.json() });
  return out;
}

beforeAll(async () => {
  secrets = buildPoolSecretValues({ lessons: getPlayableLessons(), pool: getQuestionPool() });
  keGolden = JSON.parse(await readFile(path.join(CONFORMANCE, "knowledge-engine.get-content-version-delivery.v1.golden.json"), "utf8"));
  poolGolden = JSON.parse(await readFile(path.join(CONFORMANCE, "content-delivery.artifacts.v1.golden.json"), "utf8"));
  const art = (name: string) => poolGolden.artifacts.find((a) => a.name === name)!.body;

  const entries: GenerationEntryInput[] = [
    { artifactKind: "catalog", logicalKey: "catalog", body: art("catalog") },
    { artifactKind: "topic", logicalKey: String(art("topic-with-sections").slug), body: art("topic-with-sections") },
    { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: art("secure-game-pool") },
    { artifactKind: "learner_question", logicalKey: String(art("learner-question-server-only").questionVersionId), body: art("learner-question-server-only"),
      sourceVersionId: String(art("learner-question-server-only").questionVersionId),
      sourcePublishSequence: Number(art("learner-question-server-only").publishSequence),
      sourceContentHash: String(art("learner-question-server-only").contentHash) },
  ];
  for (const v of keGolden.vectors) {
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
  const root = await mkdtemp(path.join(os.tmpdir(), "w6f-leak-scan-"));
  temps.push(root);
  const sealed = await writeGeneration(root, {
    generationSequence: 5,
    parentManifestKey: null,
    createdAt: "2026-11-18T12:00:00.000Z",
    origin: "MATERIALIZED",
    sources: { studyContentRevision: null, backbone: null },
    entries,
  });
  await switchPointer(root, sealed, { reason: "w6f leak scan" });
  view = (await loadCurrentGeneration(root)).view;
  baseUrl = await startServer(view);
  g0 = (await loadCurrentGeneration(BAKED_GENERATIONS_DIR)).view;
  g0Url = await startServer(g0);
}, HEAVY_TIMEOUT_MS);

afterAll(async () => {
  for (const s of servers) await s.close().catch(() => undefined);
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

describe("W6-F DELIVERY scan semantics", () => {
  it("the sentinel marker is the KE TS mirror's, and the scan agrees with findKeDeliverySentinels", () => {
    expect(DELIVERY_SENTINEL_MARKER).toBe(KE_DELIVERY_SENTINEL_MARKER);
    const sample = { a: "ok", b: ["x-leak-canary-y"], "LEAK-CANARY-key": 1, c: { d: "Leak-Canary" } };
    const ours = scanDeliveryPayload(sample).filter((h) => h.kind === "SENTINEL").map((h) => h.path).sort();
    expect(ours).toEqual([...findKeDeliverySentinels(sample)].sort());
    expect(ours.length).toBe(3);
  });

  it("the secret set follows test 13: challenge answer / question, why-wrong, pool prompt / correct, `hata` explanations", () => {
    expect(secrets.values.size).toBeGreaterThan(400);
    const pool = getQuestionPool();
    const kural = pool.find((i) => i.explanation.kind === "kural");
    const hata = pool.find((i) => i.explanation.kind === "hata");
    expect(hata && secrets.values.has(hata.explanation.text)).toBe(true);
    expect(secrets.texts).toContain(hata!.explanation.text);
    if (kural && !pool.some((i) => i.prompt === kural.explanation.text || i.correct === kural.explanation.text)) {
      expect(secrets.values.has(kural.explanation.text)).toBe(false); // a kural restates the public rule
    }
    for (const item of pool.slice(0, 20)) {
      expect(secrets.values.has(item.prompt)).toBe(true);
      expect(secrets.values.has(item.correct)).toBe(true);
    }
  });

  it("served synthetic generation (KE assessment projections WITH options, page, block, concept, fact node): 0 hits", async () => {
    const payloads = await servedPayloads(baseUrl);
    const assessment = payloads.find((p) => JSON.stringify(p.body).includes('"options"'));
    expect(assessment, "the generation must serve a KE assessment projection carrying options").toBeDefined();
    expect(payloads.length).toBe(1 + (2 + keGolden.vectors.length) + keGolden.vectors.length + 1);
    for (const { where, body } of payloads) {
      expect(scanDeliveryPayload(body, secrets), where).toEqual([]);
      for (const sentinel of keGolden.secretSentinels) expect(JSON.stringify(body).includes(sentinel), where).toBe(false);
      for (const sentinel of poolGolden.securePoolSentinels) expect(JSON.stringify(body).includes(sentinel), where).toBe(false);
    }
  }, HEAVY_TIMEOUT_MS);

  it("served baked g0 (manifest + 65 public artifacts): 0 hits against the full pool secret set", async () => {
    const payloads = await servedPayloads(g0Url);
    expect(payloads.filter((p) => p.where.startsWith("/v1/content/artifacts/")).length).toBe(65);
    for (const { where, body } of payloads) expect(scanDeliveryPayload(body, secrets), where).toEqual([]);
  }, HEAVY_TIMEOUT_MS);

  it("bites: planted pool prompt, planted correct_answer key, planted canary, embedded hata explanation", () => {
    const pool = getQuestionPool();
    const prompt = pool[0]!.prompt;
    const hata = pool.find((i) => i.explanation.kind === "hata" && i.explanation.text.length >= DELIVERY_SECRET_TEXT_MIN_LENGTH)!;
    const topic = structuredClone(g0.resolve("topic", g0.manifest.entries.find((e) => e.artifactKind === "topic")!.logicalKey)!.artifact.body) as {
      sections: Array<Record<string, unknown>>;
    };
    expect(scanDeliveryPayload(topic, secrets)).toEqual([]);

    const plantedPrompt = structuredClone(topic);
    plantedPrompt.sections[0]!.title = prompt;
    expect(scanDeliveryPayload(plantedPrompt, secrets)).toEqual([{ kind: "SECRET_VALUE", path: "$.sections[0].title" }]);

    const plantedKey = structuredClone(topic);
    plantedKey.sections[0]!.correct_answer = "B";
    expect(scanDeliveryPayload(plantedKey, secrets)).toEqual([{ kind: "FORBIDDEN_KEY", path: "$.sections[0].correct_answer" }]);

    const plantedCanary = structuredClone(topic);
    plantedCanary.sections[0]!.rule = "KE-LEAK-CANARY-CORRECT-ANSWER-41be07";
    expect(scanDeliveryPayload(plantedCanary, secrets)).toEqual([{ kind: "SENTINEL", path: "$.sections[0].rule" }]);

    const embedded = structuredClone(topic);
    embedded.sections[0]!.rule = `Not: ${hata.explanation.text} (ek)`;
    expect(scanDeliveryPayload(embedded, secrets)).toEqual([{ kind: "SECRET_TEXT", path: "$.sections[0].rule" }]);

    expect(() => assertDeliveryPayloadClean(plantedKey, "planted", secrets)).toThrow(/FORBIDDEN_KEY \$\.sections\[0\]\.correct_answer/);
    // the error names paths, never the secret text
    try {
      assertDeliveryPayloadClean(plantedPrompt, "planted", secrets);
    } catch (err) {
      expect((err as Error).message).not.toContain(prompt);
    }
  });

  it("bites on answer material: the KE golden PUBLISHED bodies and the secure pools are caught", () => {
    const assessmentPublished = keGolden.vectors.find((v) => v.name === "block-assessment-learner-projection-no-edges")!.publishedBody;
    const hits = scanDeliveryPayload(assessmentPublished, secrets);
    expect(hits.some((h) => h.kind === "FORBIDDEN_KEY")).toBe(true);
    expect(hits.some((h) => h.kind === "SENTINEL")).toBe(true);
    // ...while its delivered projection is clean (the projection, not the route, removes the answer material)
    const assessmentResponse = keGolden.vectors.find((v) => v.name === "block-assessment-learner-projection-no-edges")!.response;
    expect(scanDeliveryPayload(assessmentResponse, secrets)).toEqual([]);

    const g0Pool = g0.resolve("secure_game_pool", "secure_game_pool")!.artifact.body;
    const g0PoolHits = scanDeliveryPayload(g0Pool, secrets);
    expect(g0PoolHits.some((h) => h.kind === "FORBIDDEN_KEY" && h.path.endsWith(".correct"))).toBe(true);
    expect(g0PoolHits.some((h) => h.kind === "SECRET_VALUE")).toBe(true);
    const goldenPool = poolGolden.artifacts.find((a) => a.name === "secure-game-pool")!.body;
    expect(scanDeliveryPayload(goldenPool).some((h) => h.kind === "FORBIDDEN_KEY")).toBe(true);
  });
});
