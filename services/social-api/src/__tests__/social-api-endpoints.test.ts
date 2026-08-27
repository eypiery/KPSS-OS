import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createSocialApp, type SocialAppInstance } from "../app.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type { SocialPostDto, SocialHealthResponse, SocialMetaDto } from "@kpss/contracts";

describe("Social API REST Endpoints (/health, /v1/meta, /v1/posts, /v1/feed)", () => {
  let app: SocialAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;

  const VALID_USER_ID = "verified-sub-user-social-01";
  const VALID_TOKEN = "test-social-token-111";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(VALID_TOKEN, {
      sub: VALID_USER_ID,
      email: "student@kpss.test",
      role: "authenticated",
    });

    app = createSocialApp({
      config: { port: 0, environment: "test" },
      verifier: testVerifier,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it("1. GET /health/live returns 200 OK", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as SocialHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-social-api");
  });

  it("2. GET /health/ready returns 200 OK with persistence check", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as SocialHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.checks?.persistence?.status).toBe("ok");
  });

  it("3. GET /v1/meta returns Social service metadata", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);
    const meta = (await res.json()) as SocialMetaDto;
    expect(meta.service).toBe("kpss-social-api");
    expect(meta.capabilities.posts).toBe(true);
    expect(meta.capabilities.feed).toBe(true);
  });

  it("4. POST /v1/posts without auth token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/posts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caption: "Test" }),
    });

    expect(res.status).toBe(401);
  });

  it("5. POST /v1/posts with verified token creates post successfully", async () => {
    const res = await fetch(`${serverUrl}/v1/posts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ caption: "KPSS Günlüğü #01", visibility: "public" }),
    });

    expect(res.status).toBe(200);
    const post = (await res.json()) as SocialPostDto;
    expect(post.id).toBeDefined();
    expect(post.authorId).toBe(VALID_USER_ID);
    expect(post.caption).toBe("KPSS Günlüğü #01");
  });

  it("6. GET /v1/feed with verified token returns timeline feed", async () => {
    const res = await fetch(`${serverUrl}/v1/feed`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
    });

    expect(res.status).toBe(200);
    const feed = await res.json();
    expect(Array.isArray(feed.items)).toBe(true);
    expect(feed.items.length).toBeGreaterThanOrEqual(1);
  });
});
