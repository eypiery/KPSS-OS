/**
 * W10-D — degrade behaviour (WAVE10 §4 W10-D "Degrade"):
 *  - no generation yet → `NO_INDEX`;
 *  - content-api down → `SOURCE_UNAVAILABLE`, and A1's coach service (direct service call; the route is A2's) still
 *    answers with the retrieval flag on;
 *  - an indexed generation keeps serving while content-api is down;
 *  - the factory: off by default makes no request; vector on is refused; enabled without a content base URL is refused.
 */

import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { keCanonicalJson } from "@kpss/contracts";

import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import { createCoachService, type CoachProviderSet } from "../orchestration/coach-service.js";
import type { LearnerContextSource } from "../orchestration/ports.js";
import type { AiCoachContext, AiProvider, AiProviderInput, AiProviderResponse, FastAiCoachContext } from "../orchestration/types.js";
import { FakeMultimodalProvider } from "../providers/fake-ai-provider.js";
import { FakeClassifySafetyProvider } from "../providers/fake-capability-providers.js";
import type { ArtifactFetchResult, ContentDeliveryClient, ManifestFetchResult } from "../retrieval/content-delivery-client.js";
import { RetrievalConfigRefusedError, createRetrievalPort, type RetrievalConfig } from "../retrieval/index.js";

const keyOf = (body: unknown): string => createHash("sha256").update(keCanonicalJson(body), "utf8").digest("hex");

/** A base URL nobody listens on (a port bound, then released). */
async function deadBaseUrl(): Promise<string> {
  const server: Server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

const config = (overrides: Partial<RetrievalConfig> = {}): RetrievalConfig => ({
  retrievalEnabled: true,
  retrievalVectorEnabled: false,
  retrievalPollMs: 60_000,
  content: { baseUrl: "http://127.0.0.1:9" },
  ...overrides,
});

const TOPIC = {
  slug: "balkan",
  title: "Balkan Savaşları",
  subjectSlug: "tarih",
  subjectLabel: "Tarih",
  itemCount: 1,
  sections: [{ step: 1, title: "I. Balkan Savaşı", rule: "Osmanlı Edirne'yi kaybetmiştir." }],
};

/** A switchable in-process client: up (one public topic) or down. */
class SwitchClient implements ContentDeliveryClient {
  down = false;
  calls = 0;
  readonly manifest = {
    generationId: "g1-0123456789ab",
    generationSequence: 1,
    createdAt: "1970-01-01T00:00:00.000Z",
    origin: "STUDY_CONTENT_BASELINE",
    studyContentRevision: null,
    entries: [
      {
        artifactKind: "topic",
        logicalKey: "balkan",
        visibility: "public",
        artifactKey: keyOf(TOPIC),
        sourceVersionId: null,
        sourcePublishSequence: null,
        sourceContentHash: null,
        projectionVersion: null,
        status: "READY",
        heldReason: null,
      },
    ],
  };
  async getManifest(ifNoneMatch: string | null): Promise<ManifestFetchResult> {
    this.calls += 1;
    if (this.down) return { kind: "unavailable", reason: "network" };
    if (ifNoneMatch === '"g1-0123456789ab"') return { kind: "not_modified" };
    return { kind: "manifest", etag: '"g1-0123456789ab"', body: structuredClone(this.manifest) };
  }
  async getArtifact(): Promise<ArtifactFetchResult> {
    this.calls += 1;
    if (this.down) return { kind: "unavailable", reason: "network" };
    return { kind: "artifact", body: structuredClone(TOPIC) };
  }
}

describe("W10-D degrade", () => {
  it("no generation yet → NO_INDEX (nothing refreshed)", async () => {
    const client = new SwitchClient();
    const port = createRetrievalPort(config(), { client });
    expect(await port.search({ text: "balkan", limit: 3 })).toEqual({ degraded: "NO_INDEX" });
    expect(port.status()).toMatchObject({ state: "NO_INDEX", generationId: null });
    expect(client.calls).toBe(0);
  });

  it("content-api down (real HTTP, nobody listening) → SOURCE_UNAVAILABLE", async () => {
    const port = createRetrievalPort(config({ content: { baseUrl: await deadBaseUrl() } }));
    expect(await port.refresh()).toEqual({ kind: "unavailable" });
    expect(await port.search({ text: "balkan", limit: 3 })).toEqual({ degraded: "SOURCE_UNAVAILABLE" });
    expect(port.status().state).toBe("NO_INDEX");
  });

  it("an indexed generation keeps serving while content-api is down; recovery clears the flag", async () => {
    const client = new SwitchClient();
    const port = createRetrievalPort(config(), { client });
    expect((await port.refresh()).kind).toBe("swapped");
    client.down = true;
    expect(await port.refresh()).toEqual({ kind: "unavailable" });
    const result = await port.search({ text: "edirne", limit: 3 });
    expect(result.hits).toHaveLength(1);
    expect(result.hits![0]).toMatchObject({ generationId: "g1-0123456789ab", artifactKey: keyOf(TOPIC) });
    client.down = false;
    expect(await port.refresh()).toEqual({ kind: "not_modified" });
  });

  it("A1's coach service still answers with the retrieval flag on and content-api down", async () => {
    const port = createRetrievalPort(config({ content: { baseUrl: await deadBaseUrl() } }));
    await port.refresh();
    expect(await port.search({ text: "x", limit: 1 })).toEqual({ degraded: "SOURCE_UNAVAILABLE" });

    const calls: AiProviderInput[] = [];
    const fast: AiProvider = {
      provider: "fake",
      model: "fake-fast",
      async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
        calls.push(input);
        return { content: "Hızlı yanıt", provider: "fake", model: "fake-fast", latencyMs: 1, usage: { totalTokens: 5 } };
      },
    };
    const safety = new FakeClassifySafetyProvider();
    const providers: CoachProviderSet = {
      text: () => fast,
      vision: () => new FakeMultimodalProvider(),
      safety: () => safety,
    };
    const fastContext: FastAiCoachContext = {
      snapshotDate: "2026-03-10",
      todayQuestions: 0,
      todayStudyMinutes: 0,
      dueReviewsCount: 0,
      priorityTopics: [],
      todayTasks: [],
    };
    const contextSource: LearnerContextSource = {
      async load(_userId, _today, profile) {
        if (profile === "fast") return { profile: "fast", context: fastContext };
        return { profile: "deep", context: {} as AiCoachContext };
      },
    };
    const service = createCoachService({
      repo: new InMemoryAiPersistenceRepository(),
      contextSource,
      providers,
      retrieval: port,
      retrievalEnabled: true,
      clock: () => new Date("2026-03-10T09:00:00Z"),
    });
    const result = await service.ask("33333333-3333-4333-8333-0000000000d1", { message: "Bugün ne çalışmalıyım?" });
    expect(result).toBeDefined();
    expect(calls).toHaveLength(1);
    expect(calls[0].systemPrompt).not.toContain("YAYIMLANMIS_ICERIK_PARCALARI");
  });
});

describe("W10-D factory", () => {
  it("off by default: a disabled port answers NO_INDEX and never makes a request", async () => {
    const client = new SwitchClient();
    const port = createRetrievalPort(config({ retrievalEnabled: false }), { client });
    port.start();
    expect(await port.refresh()).toEqual({ kind: "disabled" });
    expect(await port.search({ text: "balkan", limit: 3 })).toEqual({ degraded: "NO_INDEX" });
    expect(port.status().state).toBe("DISABLED");
    port.stop();
    expect(client.calls).toBe(0);
  });

  it("vector on is refused, even with retrieval off", () => {
    expect(() => createRetrievalPort(config({ retrievalVectorEnabled: true }))).toThrow(RetrievalConfigRefusedError);
    expect(() => createRetrievalPort(config({ retrievalVectorEnabled: true, retrievalEnabled: false }))).toThrow(/AI_RETRIEVAL_VECTOR_ENABLED/);
  });

  it("enabled without a content base URL is refused (naming the key, never a value)", () => {
    expect(() => createRetrievalPort(config({ content: {} }))).toThrow(/AI_API_CONTENT_BASE_URL/);
  });
});
