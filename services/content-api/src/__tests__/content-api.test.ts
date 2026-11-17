import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createContentApp, type ContentAppInstance } from "../app.js";
import { ContentServiceClient } from "../../../../src/lib/api-edge/content-client.js";
import type { ContentHealthResponse } from "@kpss/contracts";
import { getCatalog, getPlayableLessons, getQuestionPool } from "@kpss/study-content";
import { buildPoolSecretValues, scanDeliveryPayload } from "../delivery/http/delivery-scan.js";

/**
 * W5-M (e) — the public / secure route classification of Content Delivery (WAVE5_EXECUTION_BRIEF §4 "W5-M", M15.4 exit
 * item "contract test proves no answer-key leakage"). Every registered route is in exactly one class; adding a route
 * without classifying it fails test 12.
 */
const PUBLIC_ROUTES = [
  "GET /v1/meta",
  "GET /v1/content/version",
  "GET /v1/content/catalog",
  "GET /v1/subjects",
  "GET /v1/subjects/:slug/topics",
  "GET /v1/topics/:slug",
] as const;
const HEALTH_ROUTES = ["GET /health/live", "GET /health/ready"] as const;
/** Service-authenticated routes that legitimately return answer material (the Game Engine's authoritative pool). */
const SECURE_ROUTES = ["POST /v1/internal/game/question-sets"] as const;
/**
 * W6-F's version-keyed delivery routes (registered by W6-D's `routes/index.ts`). Public, but classified apart from the
 * six legacy public routes: KE assessment projections legitimately carry `options`, so they have their own DELIVERY scan
 * (test 15), not test 13's key ban. No question-version route (D-W6-13).
 */
const DELIVERY_ROUTES = [
  "GET /v1/content/manifest",
  "GET /v1/content/artifacts/:artifactKey",
  "GET /v1/content/content-versions/:contentVersionId",
] as const;

/** A key a public Content Delivery response may never carry, at any depth (answer material of the study pool). */
const FORBIDDEN_PUBLIC_KEY =
  /^(answer.*|correct.*|is_?correct|challenge.*|why_?wrong|options?|distractors?|explanation.*|prompt|rubric.*|solution.*|grading.*|items?)$/i;

/** Every forbidden key (as a path) and every string value of a JSON value. */
function scanJson(node: unknown, where = "$", acc: { keys: string[]; strings: Array<[string, string]> } = { keys: [], strings: [] }) {
  if (Array.isArray(node)) node.forEach((child, i) => scanJson(child, `${where}[${i}]`, acc));
  else if (node && typeof node === "object") {
    for (const [k, child] of Object.entries(node)) {
      if (FORBIDDEN_PUBLIC_KEY.test(k)) acc.keys.push(`${where}.${k}`);
      scanJson(child, `${where}.${k}`, acc);
    }
  } else if (typeof node === "string") acc.strings.push([where, node]);
  return acc;
}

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
it("12. Route classification: every registered route is public, health or secure — nothing unclassified", () => {
    const registered = [...(app.server as unknown as { routes: Map<string, unknown> }).routes.keys()].sort();
    expect(registered).toEqual([...PUBLIC_ROUTES, ...HEALTH_ROUTES, ...SECURE_ROUTES, ...DELIVERY_ROUTES].sort());
    // the secure route is the only POST and the only /internal/ route
    expect(registered.filter((r) => r.startsWith("POST ") || r.includes("/internal/"))).toEqual([...SECURE_ROUTES]);
  });

  it("13. Public routes: recursive key AND value scan proves no answer material is served (all 6 routes, every slug)", async () => {
    const lessons = getPlayableLessons();
    const pool = getQuestionPool();
    // the answer material of the corpus: challenge answers / questions, why-wrong feedback, pool answers and prompts,
    // and the post-answer ("hata") explanations
    const secretValues = new Set<string>();
    const secretTexts: string[] = [];
    for (const l of lessons) {
      for (const s of l.sections) {
        if (s.challenge) {
          secretValues.add(s.challenge.answer);
          secretValues.add(s.challenge.question);
        }
        if (s.whyWrong) {
          secretValues.add(s.whyWrong);
          secretTexts.push(s.whyWrong);
        }
      }
    }
    for (const item of pool) {
      secretValues.add(item.correct);
      secretValues.add(item.prompt);
      if (item.explanation.kind === "hata") {
        secretValues.add(item.explanation.text);
        secretTexts.push(item.explanation.text);
      }
    }
    expect(secretValues.size).toBeGreaterThan(400);

    const paths = ["/health/live", "/health/ready", "/v1/meta", "/v1/content/version", "/v1/content/catalog", "/v1/subjects"];
    for (const subject of getCatalog().subjects) paths.push(`/v1/subjects/${encodeURIComponent(subject.slug)}/topics`);
    for (const lesson of lessons) paths.push(`/v1/topics/${encodeURIComponent(lesson.topicSlug)}`);
    expect(paths.length).toBe(6 + 5 + 64);

    const covered = new Set<string>();
    for (const p of paths) {
      const res = await fetch(`${baseUrl}${p}`);
      expect(res.status, p).toBe(200);
      const body = (await res.json()) as unknown;
      const { keys, strings } = scanJson(body);
      expect(keys, `${p} forbidden keys`).toEqual([]);
      for (const [where, value] of strings) {
        expect(secretValues.has(value), `${p} ${where} serves answer material`).toBe(false);
        for (const t of secretTexts) if (t.length >= 20) expect(value.includes(t), `${p} ${where} embeds feedback text`).toBe(false);
      }
      covered.add(p.startsWith("/v1/subjects/") ? "GET /v1/subjects/:slug/topics" : p.startsWith("/v1/topics/") ? "GET /v1/topics/:slug" : `GET ${p}`);
    }
    expect([...covered].sort()).toEqual([...PUBLIC_ROUTES, ...HEALTH_ROUTES].sort());
  });

  it("14. Secure route: internal-game is classified secure — service-authenticated, and the scanner BITES on its answer material", async () => {
    const questionSet = await client.generateQuestionSet({ mode: "karisik", count: 5, runId: "w5m-secure-route-control" });
    const { keys } = scanJson(questionSet);
    expect(keys.some((k) => k.endsWith(".correctIndex")), "the positive control must trip the key ban").toBe(true);
    expect(keys.some((k) => k.endsWith(".explanation"))).toBe(true);
    // unauthenticated callers never reach it (test 9 covers the missing credential; a wrong one is refused too)
    const res = await fetch(`${baseUrl}/v1/internal/game/question-sets`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer not-the-service-credential" },
      body: JSON.stringify({ mode: "karisik", count: 1 }),
    });
    expect([401, 403]).toContain(res.status);
  });
  it("15. Delivery routes: DELIVERY scan (answer-key ban + sentinel + the test-13 secret values) is clean over the g0 manifest, every public artifact and a lookup miss — and bites", async () => {
    // the test-13 answer material, built by F's structural helper from the same corpus
    const secrets = buildPoolSecretValues({ lessons: getPlayableLessons(), pool: getQuestionPool() });
    expect(secrets.values.size).toBeGreaterThan(400);

    const scanned: string[] = [];
    const expectClean = (body: unknown, what: string) => {
      expect(scanDeliveryPayload(body, secrets), `${what} DELIVERY scan`).toEqual([]);
      scanned.push(what);
    };

    const manifestRes = await fetch(`${baseUrl}/v1/content/manifest`);
    expect(manifestRes.status).toBe(200);
    const manifest = (await manifestRes.json()) as { generationId: string; entries: Array<{ artifactKind: string; artifactKey: string; visibility: string }> };
    expectClean(manifest, "manifest");
    // the public projection names no secure entry; g0 = 1 catalog + 64 topics
    expect(manifest.entries.every((e) => e.visibility === "public")).toBe(true);
    expect(manifest.entries.filter((e) => e.artifactKind === "catalog")).toHaveLength(1);
    expect(manifest.entries.filter((e) => e.artifactKind === "topic")).toHaveLength(64);

    for (const entry of manifest.entries) {
      const res = await fetch(`${baseUrl}/v1/content/artifacts/${entry.artifactKey}`);
      expect(res.status, entry.artifactKey).toBe(200);
      expectClean((await res.json()) as unknown, `${entry.artifactKind} artifact`);
    }

    const miss = await fetch(`${baseUrl}/v1/content/content-versions/00000000-0000-4000-8000-000000000000`);
    expect(miss.status).toBe(404);
    expectClean((await miss.json()) as unknown, "content-version lookup miss");
    expect(scanned).toHaveLength(1 + 65 + 1);

    // the server-only pool is never reachable through the public artifact route (404, never 403)
    const poolEntry = app.generations.current()!.manifest.entries.find((e) => e.artifactKind === "secure_game_pool")!;
    expect((await fetch(`${baseUrl}/v1/content/artifacts/${poolEntry.artifactKey}`)).status).toBe(404);

    // bite: a synthetic public artifact carrying a planted pool prompt fails the scan
    const topicEntry = manifest.entries.find((e) => e.artifactKind === "topic")!;
    const topic = (await (await fetch(`${baseUrl}/v1/content/artifacts/${topicEntry.artifactKey}`)).json()) as {
      sections: Array<{ step: number; title: string; rule: string }>;
    };
    const planted = { ...topic, sections: [{ ...topic.sections[0]!, rule: getQuestionPool()[0]!.prompt }, ...topic.sections.slice(1)] };
    expect(scanDeliveryPayload(planted, secrets).map((h) => h.kind)).toContain("SECRET_VALUE");
  });
});
