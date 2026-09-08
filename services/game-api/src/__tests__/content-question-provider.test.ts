import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createContentApp, type ContentAppInstance } from "../../../content-api/src/app.js";
import { createGameApp, type GameAppInstance } from "../app.js";
import { ContentQuestionProvider } from "../adapters/content-question-provider.js";
import { GameServiceClient } from "../../../../src/lib/api-edge/game-client.js";
import type { TokenVerifier, AuthUserClaims } from "@kpss/contracts";
import { createServiceAuthHeaders } from "@kpss/service-core";

class MockVerifier implements TokenVerifier {
  constructor(private readonly user: AuthUserClaims) {}
  async verifyToken(): Promise<{ valid: boolean; claims: AuthUserClaims }> {
    return { valid: true, claims: this.user };
  }
}

describe("Game API & Content API QuestionProvider Integration", () => {
  let contentApp: ContentAppInstance;
  let contentBaseUrl: string;
  let gameApp: GameAppInstance;
  let gameBaseUrl: string;
  let gameClient: GameServiceClient;

  const TEST_SECRET = "synthetic-game-to-content-credential";
  const LEGACY_CONTENT_SECRET = "synthetic-legacy-content-credential";
  const TEST_USER: AuthUserClaims = {
    sub: "11111111-1111-4111-8111-111111111111",
    email: "student@kpss.test",
    role: "authenticated",
  };

  beforeAll(async () => {
    // 1. Start Content API
    contentApp = createContentApp({
      config: {
        serviceName: "kpss-content-api",
        port: 0,
        environment: "test",
        serviceAuthCallersJson: JSON.stringify({ "game-api": TEST_SECRET }),
        serviceSecret: LEGACY_CONTENT_SECRET,
      },
    });
    const { port: contentPort } = await contentApp.server.listen(0, "127.0.0.1");
    contentBaseUrl = `http://127.0.0.1:${contentPort}`;

    // 2. Start Game API wired to Content API
    const questionProvider = new ContentQuestionProvider({
      baseUrl: contentBaseUrl,
      serviceSecret: TEST_SECRET,
      timeoutMs: 3000,
    });

    gameApp = createGameApp({
      config: {
        serviceName: "kpss-game-api",
        port: 0,
        environment: "test",
        contentApiBaseUrl: contentBaseUrl,
        contentApiServiceSecret: TEST_SECRET,
      },
      verifier: new MockVerifier(TEST_USER),
      questionProvider,
    });

    const { port: gamePort } = await gameApp.server.listen(0, "127.0.0.1");
    gameBaseUrl = `http://127.0.0.1:${gamePort}`;

    gameClient = new GameServiceClient({ baseUrl: gameBaseUrl, timeoutMs: 3000 });
  });

  afterAll(async () => {
    if (gameApp) await gameApp.close();
    if (contentApp) await contentApp.close();
  });

  it("1. Game QuestionProvider counts available questions via Content API", async () => {
    const totalCount = await gameApp.questionProvider.countAvailableQuestions({ mode: "karisik" });
    expect(totalCount).toBeGreaterThanOrEqual(400);

    const mathCount = await gameApp.questionProvider.countAvailableQuestions({
      mode: "ders",
      subjectSlug: "matematik",
    });
    expect(mathCount).toBeGreaterThan(10);
  });

  it("2. Game API creates session with canonical questions from Content API", async () => {
    const session = await gameClient.startSession("mock-jwt-token", {
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });

    expect(session).not.toBeNull();
    expect(session!.sessionId).toBeDefined();
    expect(session!.status).toBe("active");
    expect(session!.items).toHaveLength(10);

    for (const item of session!.items) {
      expect(item.itemId).toBeDefined();
      expect(item.prompt.length).toBeGreaterThan(0);
      expect(item.options).toHaveLength(4);
      // Browser-facing game session response MUST NOT leak correctIndex or explanation before answering
      expect((item as unknown as Record<string, unknown>).correctIndex).toBeUndefined();
      expect((item as unknown as Record<string, unknown>).explanation).toBeUndefined();
    }
  });

  it("3. Game API evaluates answer against authoritative server question from Content API", async () => {
    const session = await gameClient.startSession("mock-jwt-token", {
      mode: "hizli-tur",
      scope: { mode: "ders", subjectSlug: "matematik" },
    });

    expect(session).not.toBeNull();
    const firstItem = session!.items[0];

    // Submit answer to first question
    const answerResult = await gameClient.submitAnswer("mock-jwt-token", session!.sessionId, {
      itemId: firstItem.itemId,
      selectedIndex: 0,
      elapsedMs: 2500,
    });

    expect(answerResult).not.toBeNull();
    expect(answerResult!.itemId).toBe(firstItem.itemId);
    expect(typeof answerResult!.isCorrect).toBe("boolean");
    expect(typeof answerResult!.pointsAwarded).toBe("number");
    expect(typeof answerResult!.comboAfter).toBe("number");
    expect(typeof answerResult!.correctIndex).toBe("number");
    expect(answerResult!.explanation).toBeDefined();
  });

  it("4. Content strict mode rejects caller impersonation and legacy fallback", async () => {
    const endpoint = `${contentBaseUrl}/v1/internal/game/question-sets`;
    const body = JSON.stringify({ mode: "karisik", count: 1 });
    const attempts = [
      createServiceAuthHeaders({ callerId: "core", credential: TEST_SECRET }),
      createServiceAuthHeaders({ callerId: "game-api", credential: LEGACY_CONTENT_SECRET }),
      { Authorization: `Bearer ${LEGACY_CONTENT_SECRET}` },
    ];

    for (const headers of attempts) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body,
      });
      expect(response.status).toBe(403);
    }
  });
});
