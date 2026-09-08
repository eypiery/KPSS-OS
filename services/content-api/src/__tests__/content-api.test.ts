import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createContentApp, type ContentAppInstance } from "../app.js";
import { ContentServiceClient } from "../../../../src/lib/api-edge/content-client.js";
import type { ContentHealthResponse } from "@kpss/contracts";

describe("CONTENT-SERVICE-EXTRACT-A: Content API Independent Tests", () => {
  let app: ContentAppInstance;
  let baseUrl: string;
  let client: ContentServiceClient;
  const TEST_SECRET = "synthetic-core-to-content-credential";
  const LEGACY_CONTENT_SECRET = "synthetic-content-legacy-credential";

  beforeAll(async () => {
    app = createContentApp({
      config: {
        serviceName: "kpss-content-api-test",
        port: 0,
        environment: "test",
        serviceAuthCallersJson: JSON.stringify({ core: TEST_SECRET }),
        serviceSecret: LEGACY_CONTENT_SECRET,
      },
    });

    const { port } = await app.server.listen(0, "127.0.0.1");
    baseUrl = `http://127.0.0.1:${port}`;
    client = new ContentServiceClient({ baseUrl, serviceSecret: TEST_SECRET, timeoutMs: 3000 });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("1. Health Live: Returns healthy status and uptime", async () => {
    const res = await fetch(`${baseUrl}/health/live`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as ContentHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-content-api-test");
    expect(typeof body.uptimeSeconds).toBe("number");
  });

  it("2. Health Ready: Verifies content catalog is loaded and ready", async () => {
    const res = await fetch(`${baseUrl}/health/ready`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as ContentHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.checks?.catalog?.status).toBe("ok");
  });

  it("3. Meta: Returns service metadata and catalog capabilities", async () => {
    const meta = await client.getMeta();
    expect(meta).not.toBeNull();
    expect(meta!.service).toBe("kpss-content-api-test");
    expect(meta!.capabilities.gameQuestionSets).toBe(true);
    expect(meta!.contentVersion.totalQuestions).toBeGreaterThanOrEqual(400);
  });

  it("4. Content Version: Returns stable version revision and totals", async () => {
    const version = await client.getContentVersion();
    expect(version).not.toBeNull();
    expect(version!.version).toBe("1.0.0");
    expect(version!.revision.startsWith("rev-")).toBe(true);
    expect(version!.totalQuestions).toBeGreaterThanOrEqual(400);
    expect(version!.totalTopics).toBeGreaterThanOrEqual(60);
  });

  it("5. Public Subjects: Lists all subjects without leaking answers", async () => {
    const subjects = await client.getSubjects();
    expect(subjects.length).toBe(5);

    for (const sub of subjects) {
      expect(sub.slug.length).toBeGreaterThan(0);
      expect(sub.label.length).toBeGreaterThan(0);
      expect(sub.itemCount).toBeGreaterThanOrEqual(0);
      // Ensure no hidden answer properties exist on public DTO
      expect((sub as unknown as Record<string, unknown>).correctIndex).toBeUndefined();
      expect((sub as unknown as Record<string, unknown>).options).toBeUndefined();
    }
  });

  it("6. Public Topics: Lists topics for subject without leaking answers", async () => {
    const topics = await client.getSubjectTopics("matematik");
    expect(topics.length).toBeGreaterThan(10);

    for (const topic of topics) {
      expect(topic.slug.startsWith("MAT-")).toBe(true);
      expect(topic.title.length).toBeGreaterThan(0);
      expect(topic.subjectSlug).toBe("matematik");
      expect((topic as unknown as Record<string, unknown>).correctIndex).toBeUndefined();
    }
  });

  it("7. Public Topic Detail: Returns topic outline without answer keys", async () => {
    const detail = await client.getTopicDetail("MAT-03-bolme-bolunebilme");
    expect(detail).not.toBeNull();
    expect(detail!.title).toBe("Bölme ve Bölünebilme");
    expect(detail!.subjectSlug).toBe("matematik");
    expect(detail!.sections.length).toBeGreaterThan(0);

    for (const sec of detail!.sections) {
      expect(sec.step).toBeGreaterThan(0);
      expect(sec.title.length).toBeGreaterThan(0);
      expect(sec.rule.length).toBeGreaterThan(0);
      // Security: No answer keys in public outline DTO
      expect((sec as unknown as Record<string, unknown>).correctIndex).toBeUndefined();
      expect((sec as unknown as Record<string, unknown>).answer).toBeUndefined();
    }
  });

  it("8. Internal Game Question Set: Protected server-to-server endpoint returns authoritative questions", async () => {
    const questionSet = await client.generateQuestionSet({
      mode: "karisik",
      count: 10,
      runId: "deterministic-test-seed-abc",
    });

    expect(questionSet.runId).toBe("deterministic-test-seed-abc");
    expect(questionSet.scope.mode).toBe("karisik");
    expect(questionSet.items).toHaveLength(10);

    for (const item of questionSet.items) {
      expect(item.id).toBeDefined();
      expect(item.prompt.length).toBeGreaterThan(0);
      expect(item.options).toHaveLength(4);
      expect(item.correctIndex).toBeGreaterThanOrEqual(0);
      expect(item.correctIndex).toBeLessThan(4);
      expect(item.options[item.correctIndex]).toBeTruthy();
      expect(item.timeLimitMs).toBeGreaterThanOrEqual(20_000);
      expect(item.timeLimitMs).toBeLessThanOrEqual(45_000);
      expect(item.explanation.text.length).toBeGreaterThan(0);
    }
  });

  it("9. Internal Game Endpoint: Rejects unauthorized requests without service secret", async () => {
    const res = await fetch(`${baseUrl}/v1/internal/game/question-sets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "karisik", count: 10 }),
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("FORBIDDEN");
  });

  it("10. Internal Game Endpoint: Deterministic reproducibility", async () => {
    const setA = await client.generateQuestionSet({
      mode: "ders",
      subjectSlug: "tarih",
      count: 10,
      runId: "tarih-fixed-seed-456",
    });

    const setB = await client.generateQuestionSet({
      mode: "ders",
      subjectSlug: "tarih",
      count: 10,
      runId: "tarih-fixed-seed-456",
    });

    expect(setA.items.map((i) => i.id)).toEqual(setB.items.map((i) => i.id));
    expect(setA.items.map((i) => i.options)).toEqual(setB.items.map((i) => i.options));
    expect(setA.items.map((i) => i.correctIndex)).toEqual(setB.items.map((i) => i.correctIndex));
  });

  it("11. Internal Game Endpoint: Validates and rejects invalid subject or topic", async () => {
    await expect(
      client.generateQuestionSet({
        mode: "ders",
        subjectSlug: "nonexistent-subject-xyz",
      }),
    ).rejects.toThrow();

    await expect(
      client.generateQuestionSet({
        mode: "konu",
        subjectSlug: "matematik",
        topicSlug: "nonexistent-topic-xyz",
      }),
    ).rejects.toThrow();
  });
});
