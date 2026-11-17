/**
 * W11-G — fail-closed persistence and truthful fallback reporting (WAVE11_EXECUTION_BRIEF D-W11-6, §4 W11-G test 10).
 *
 * In `production` game-api refuses to start without `GAME_DATABASE_URL` or without `CONTENT_API_BASE_URL`. Outside
 * production the dev fallbacks stay and the mock-question fallback is reported on the existing `/health/ready` route
 * (`checks.questions`), with the top-level status still `ok` and HTTP 200.
 */

import { describe, it, expect, afterEach } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createGameApp, type GameAppInstance } from "../app.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import {
  InMemoryGameResultRepository,
  InMemoryGameSessionRepository,
} from "../domain/repository.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";

describe("W11-G fail-closed startup and fallback reporting", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  it("production without GAME_DATABASE_URL → createGameApp throws", () => {
    expect(() =>
      createGameApp({
        config: {
          port: 0,
          environment: "production",
          databaseUrl: undefined,
          contentApiBaseUrl: "http://content-api.invalid:3009",
        },
        verifier: new TestTokenVerifier(),
      })
    ).toThrow(/GAME_DATABASE_URL is required in production/);
  });

  it("production without CONTENT_API_BASE_URL → createGameApp throws", () => {
    expect(() =>
      createGameApp({
        config: {
          port: 0,
          environment: "production",
          databaseUrl: undefined,
          contentApiBaseUrl: undefined,
        },
        verifier: new TestTokenVerifier(),
        sessionRepo: new InMemoryGameSessionRepository(),
        resultRepo: new InMemoryGameResultRepository(),
      })
    ).toThrow(/CONTENT_API_BASE_URL is required in production/);
  });

  it("production with explicitly injected persistence and question provider starts (no silent fallback involved)", async () => {
    app = createGameApp({
      config: { port: 0, environment: "production", databaseUrl: undefined, contentApiBaseUrl: undefined },
      verifier: new TestTokenVerifier(),
      sessionRepo: new InMemoryGameSessionRepository(),
      resultRepo: new InMemoryGameResultRepository(),
      questionProvider: new MockQuestionProvider(SAMPLE_GAME_QUESTIONS),
    });
    expect(app.config.environment).toBe("production");
    await app.server.listen(0);
  });

  it("development without CONTENT_API_BASE_URL → /health/ready 200, status ok, checks.questions = not_configured/mock-questions", async () => {
    app = createGameApp({
      config: { port: 0, environment: "development", databaseUrl: undefined, contentApiBaseUrl: undefined },
      verifier: new TestTokenVerifier(),
    });
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      checks?: Record<string, { status: string; message?: string }>;
    };
    expect(body.status).toBe("ok");
    expect(body.checks?.questions).toEqual({ status: "not_configured", message: "mock-questions" });
    // The in-memory persistence fallback is already visible as `database: not_configured`.
    expect(body.checks?.database?.status).toBe("not_configured");
  });

  it("an injected question provider adds no checks.questions entry", async () => {
    app = createGameApp({
      config: { port: 0, environment: "development", databaseUrl: undefined, contentApiBaseUrl: undefined },
      verifier: new TestTokenVerifier(),
      questionProvider: new MockQuestionProvider(SAMPLE_GAME_QUESTIONS),
    });
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; checks?: Record<string, unknown> };
    expect(body.status).toBe("ok");
    expect(body.checks?.questions).toBeUndefined();
  });

  it("a configured CONTENT_API_BASE_URL adds no checks.questions entry", async () => {
    app = createGameApp({
      config: {
        port: 0,
        environment: "development",
        databaseUrl: undefined,
        contentApiBaseUrl: "http://content-api.invalid:3009",
      },
      verifier: new TestTokenVerifier(),
    });
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/ready`);
    const body = (await res.json()) as { checks?: Record<string, unknown> };
    expect(body.checks?.questions).toBeUndefined();
  });
});
