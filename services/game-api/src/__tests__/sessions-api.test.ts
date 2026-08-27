import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createGameApp, type GameAppInstance } from "../app.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type {
  StartGameSessionResponse,
  SubmitGameAnswerResponse,
  FinishGameSessionResponse,
  GetGameSessionResponse,
} from "@kpss/contracts";

describe("Game API REST Endpoints (/v1/sessions)", () => {
  let app: GameAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;

  const VALID_USER_ID = "verified-user-sub-111";
  const OTHER_USER_ID = "verified-user-sub-222";
  const VALID_TOKEN = "test-jwt-token-111";
  const OTHER_TOKEN = "test-jwt-token-222";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(VALID_TOKEN, {
      sub: VALID_USER_ID,
      email: "user1@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(OTHER_TOKEN, {
      sub: OTHER_USER_ID,
      email: "user2@kpss.test",
      role: "authenticated",
    });

    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: testVerifier,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.server.close();
  });

  it("POST /v1/sessions without token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "hizli-tur", scope: { mode: "karisik" } }),
    });

    expect(res.status).toBe(401);
  });

  it("POST /v1/sessions with valid token starts session and returns 10 questions without leaking answers", async () => {
    const res = await fetch(`${serverUrl}/v1/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ mode: "hizli-tur", scope: { mode: "karisik" } }),
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as StartGameSessionResponse;

    expect(data.sessionId).toBeDefined();
    expect(data.status).toBe("active");
    expect(data.itemCount).toBe(10);
    expect(data.items.length).toBe(10);

    // Verify correct answers are NOT in the payload
    for (const item of data.items) {
      const itemRecord = item as unknown as Record<string, unknown>;
      expect(itemRecord.correctIndex).toBeUndefined();
      expect(itemRecord.correct).toBeUndefined();
      expect(item.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("Full gameplay flow: start -> answer -> get -> finish -> idempotent replay", async () => {
    // 1. Start Session
    const startRes = await fetch(`${serverUrl}/v1/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ scope: { mode: "karisik" } }),
    });
    const session = (await startRes.json()) as StartGameSessionResponse;
    const sessionId = session.sessionId;

    // 2. Submit Answer for first question (Correct answer index = 0)
    const firstItem = session.items[0];
    const ansRes = await fetch(`${serverUrl}/v1/sessions/${sessionId}/answers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({
        itemId: firstItem.itemId,
        selectedIndex: 0,
        elapsedMs: 2200,
        idempotencyKey: "test-idem-01",
      }),
    });

    expect(ansRes.status).toBe(200);
    const ansData = (await ansRes.json()) as SubmitGameAnswerResponse;
    expect(ansData.isCorrect).toBe(true);
    expect(ansData.pointsAwarded).toBe(100);
    expect(ansData.comboAfter).toBe(1);
    expect(ansData.currentTotalScore).toBe(100);
    expect(ansData.correctIndex).toBe(0);
    expect(ansData.explanation.text).toBeDefined();

    // 3. Query Session Progress
    const getRes = await fetch(`${serverUrl}/v1/sessions/${sessionId}`, {
      headers: {
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
    });
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as GetGameSessionResponse;
    expect(getData.answeredCount).toBe(1);
    expect(getData.currentScore).toBe(100);
    expect(getData.status).toBe("active");

    // 4. Finish Session
    const finishRes = await fetch(`${serverUrl}/v1/sessions/${sessionId}/finish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({}),
    });
    expect(finishRes.status).toBe(200);
    const finishData = (await finishRes.json()) as FinishGameSessionResponse;
    expect(finishData.status).toBe("completed");
    expect(finishData.result.totalScore).toBe(100);
    expect(finishData.result.correctCount).toBe(1);

    // 5. Idempotent Finish: Repeating finish returns identical result
    const finishRes2 = await fetch(`${serverUrl}/v1/sessions/${sessionId}/finish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({}),
    });
    const finishData2 = (await finishRes2.json()) as FinishGameSessionResponse;
    expect(finishData2.result.totalScore).toBe(finishData.result.totalScore);
  });

  it("Cross-user isolation: User B cannot answer or view User A's session", async () => {
    // Start session as User A
    const startRes = await fetch(`${serverUrl}/v1/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ scope: { mode: "karisik" } }),
    });
    const session = (await startRes.json()) as StartGameSessionResponse;

    // Attempt to access session as User B
    const getRes = await fetch(`${serverUrl}/v1/sessions/${session.sessionId}`, {
      headers: {
        Authorization: `Bearer ${OTHER_TOKEN}`,
      },
    });
    expect(getRes.status).toBe(403);

    // Attempt to answer session as User B
    const ansRes = await fetch(`${serverUrl}/v1/sessions/${session.sessionId}/answers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OTHER_TOKEN}`,
      },
      body: JSON.stringify({
        itemId: session.items[0].itemId,
        selectedIndex: 0,
        elapsedMs: 1000,
      }),
    });
    expect(ansRes.status).toBe(403);
  });
});
