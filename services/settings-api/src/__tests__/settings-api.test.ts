import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createSettingsApp, type SettingsAppInstance } from "../app.js";
import { InMemorySettingsRepository } from "../adapters/in-memory-settings-repository.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type {
  SettingsBackupDto,
  SettingsMetaDto,
  UserSettingsDto,
} from "@kpss/contracts";


describe("SETTINGS-SERVICE-EXTRACT-A: Standalone Settings API Independent Tests", () => {
  let app: SettingsAppInstance;
  let repo: InMemorySettingsRepository;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";
  const TOKEN_A = "test-jwt-token-settings-user-a";
  const TOKEN_B = "test-jwt-token-settings-user-b";
  const INVALID_TOKEN = "invalid-expired-garbage-token";
  const TEST_SERVICE_SECRET = "test-settings-service-secret-12345";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(TOKEN_A, {
      sub: USER_A_ID,
      email: "student_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(TOKEN_B, {
      sub: USER_B_ID,
      email: "student_b@kpss.test",
      role: "authenticated",
    });

    repo = new InMemorySettingsRepository();

    app = createSettingsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-settings-api-test",
        serviceSecret: TEST_SERVICE_SECRET,
      },
      verifier: testVerifier,
      repository: repo,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    repo.clear();
  });

  it("1. Health Live: Returns alive status", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("alive");
  });

  it("2. Health Ready: Returns ready status", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ready");
  });

  it("3. Meta: Returns service metadata and capabilities", async () => {
    const res = await fetch(`${serverUrl}/meta`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as SettingsMetaDto;
    expect(body.service).toBe("kpss-settings-api-test");
    expect(body.capabilities.userSettings).toBe(true);
    expect(body.capabilities.defaultProvisioning).toBe(true);
  });

  it("4. Missing auth returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/settings`);
    expect(res.status).toBe(401);
  });

  it("5. Invalid auth token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/settings`, {
      headers: { Authorization: `Bearer ${INVALID_TOKEN}` },
    });
    expect(res.status).toBe(401);
  });

  it("6. GET /v1/settings returns 404 for unprovisioned user", async () => {
    const res = await fetch(`${serverUrl}/v1/settings`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(404);
  });

  it("7. POST /v1/settings/default creates default settings idempotently", async () => {
    const res = await fetch(`${serverUrl}/v1/settings/default`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as UserSettingsDto;
    expect(body.userId).toBe(USER_A_ID);
    expect(body.examDate).toBe("2026-10-04");
    expect(body.targetNetTotal).toBe(90.00);
    expect(body.dailyReviewCap).toBe(40);
    expect(body.srDebtThreshold).toBe(15);
    expect(body.theme).toBe("dark");

    // Repeat POST is idempotent
    const repeat = await fetch(`${serverUrl}/v1/settings/default`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(repeat.status).toBe(200);
    const repeatBody = (await repeat.json()) as UserSettingsDto;
    expect(repeatBody.userId).toBe(USER_A_ID);
  });

  it("8. GET /v1/settings returns user settings after provisioning", async () => {
    await repo.createDefaultSettings(USER_A_ID);

    const res = await fetch(`${serverUrl}/v1/settings`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as UserSettingsDto;
    expect(body.userId).toBe(USER_A_ID);
    expect(body.examDate).toBe("2026-10-04");
  });

  it("9. PUT /v1/settings updates settings with valid inputs", async () => {
    await repo.createDefaultSettings(USER_A_ID);

    const res = await fetch(`${serverUrl}/v1/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        examDate: "2026-11-15",
        targetNetTotal: 95.5,
        targetNets: {
          "subj-mat": 25.5,
          "subj-turk": 28.0,
        },
        dailyReviewCap: 60,
        srDebtThreshold: 20,
        theme: "light",
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as UserSettingsDto;
    expect(body.examDate).toBe("2026-11-15");
    expect(body.targetNetTotal).toBe(95.5);
    expect(body.dailyReviewCap).toBe(60);
    expect(body.srDebtThreshold).toBe(20);
    expect(body.theme).toBe("light");
    expect(body.targetNets["subj-mat"]).toBe(25.5);
  });

  it("10. PUT /v1/settings rejects invalid validation bounds", async () => {
    await repo.createDefaultSettings(USER_A_ID);

    // Invalid date format
    const resDate = await fetch(`${serverUrl}/v1/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        examDate: "invalid-date",
        targetNetTotal: 90,
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "dark",
      }),
    });
    expect(resDate.status).toBe(400);

    // Out of range target net total
    const resNet = await fetch(`${serverUrl}/v1/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        examDate: "2026-10-04",
        targetNetTotal: 150, // max is 120
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "dark",
      }),
    });
    expect(resNet.status).toBe(400);

    // Daily review cap too low (< 10)
    const resCap = await fetch(`${serverUrl}/v1/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        examDate: "2026-10-04",
        targetNetTotal: 90,
        targetNets: {},
        dailyReviewCap: 5,
        srDebtThreshold: 15,
        theme: "dark",
      }),
    });
    expect(resCap.status).toBe(400);

    // Invalid theme
    const resTheme = await fetch(`${serverUrl}/v1/settings`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        examDate: "2026-10-04",
        targetNetTotal: 90,
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "neon-blue",
      }),
    });
    expect(resTheme.status).toBe(400);
  });

  it("11. Cross-User Isolation: User B cannot access or mutate User A settings", async () => {
    await repo.createDefaultSettings(USER_A_ID);

    // User B querying settings gets 404 (their own settings are not provisioned)
    const resB = await fetch(`${serverUrl}/v1/settings`, {
      headers: { Authorization: `Bearer ${TOKEN_B}` },
    });
    expect(resB.status).toBe(404);

    // User B creating their own default settings does not overwrite User A
    await repo.createDefaultSettings(USER_B_ID, { theme: "light" });

    const getA = await repo.getSettings(USER_A_ID);
    const getB = await repo.getSettings(USER_B_ID);
    expect(getA?.theme).toBe("dark");
    expect(getB?.theme).toBe("light");
  });

  it("12. GET /v1/settings/export returns full settings backup slice", async () => {
    await repo.createDefaultSettings(USER_A_ID);
    await repo.markRefreshSuccess(USER_A_ID, "2026-08-27");

    const res = await fetch(`${serverUrl}/v1/settings/export`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as SettingsBackupDto;
    expect(body.userId).toBe(USER_A_ID);
    expect(body.examDate).toBe("2026-10-04");
    expect(body.targetNetTotal).toBe(90.00);
    expect(body.dailyReviewCap).toBe(40);
    expect(body.srDebtThreshold).toBe(15);
    expect(body.theme).toBe("dark");
    expect(body.lastRefreshDate).toBe("2026-08-27");
  });

  it("13. PUT /v1/settings/import restores full backup slice", async () => {
    const importPayload = {
      examDate: "2026-12-25",
      targetNetTotal: 105,
      targetNets: { "subj-mat": 30 },
      dailyReviewCap: 50,
      srDebtThreshold: 10,
      theme: "light",
      lastRefreshDate: "2026-08-20",
      lastRefreshAttemptAt: "2026-08-20T03:00:00.000Z",
    };

    const res = await fetch(`${serverUrl}/v1/settings/import`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(importPayload),
    });
    expect(res.status).toBe(200);

    const saved = await repo.getSettings(USER_A_ID);
    expect(saved?.examDate).toBe("2026-12-25");
    expect(saved?.targetNetTotal).toBe(105);
    expect(saved?.dailyReviewCap).toBe(50);
    expect(saved?.srDebtThreshold).toBe(10);
    expect(saved?.theme).toBe("light");
    expect(saved?.targetNets["subj-mat"]).toBe(30);

    const markers = await repo.getRefreshMarkers(USER_A_ID);
    expect(markers?.lastRefreshDate).toBe("2026-08-20");
    expect(markers?.lastRefreshAttemptAt).toBe("2026-08-20T03:00:00.000Z");
  });

  it("14. Internal routes reject missing or invalid x-service-auth", async () => {
    // Missing service auth
    const resNoAuth = await fetch(`${serverUrl}/v1/internal/settings/user?userId=${USER_A_ID}`);
    expect(resNoAuth.status).toBe(403);

    // Wrong service auth
    const resWrongAuth = await fetch(`${serverUrl}/v1/internal/settings/user?userId=${USER_A_ID}`, {
      headers: { "x-service-auth": "wrong-secret" },
    });
    expect(resWrongAuth.status).toBe(403);
  });

  it("15. Internal routes work with valid x-service-auth", async () => {
    await repo.createDefaultSettings(USER_A_ID);

    // GET /v1/internal/settings/user
    const resUser = await fetch(`${serverUrl}/v1/internal/settings/user?userId=${USER_A_ID}`, {
      headers: { "x-service-auth": TEST_SERVICE_SECRET },
    });
    expect(resUser.status).toBe(200);
    const userBody = (await resUser.json()) as UserSettingsDto;
    expect(userBody.userId).toBe(USER_A_ID);

    // POST /v1/internal/settings/refresh-attempt
    const resAttempt = await fetch(`${serverUrl}/v1/internal/settings/refresh-attempt`, {
      method: "POST",
      headers: {
        "x-service-auth": TEST_SERVICE_SECRET,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: USER_A_ID }),
    });
    expect(resAttempt.status).toBe(200);

    // POST /v1/internal/settings/refresh-success
    const resSuccess = await fetch(`${serverUrl}/v1/internal/settings/refresh-success`, {
      method: "POST",
      headers: {
        "x-service-auth": TEST_SERVICE_SECRET,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: USER_A_ID, date: "2026-08-28" }),
    });
    expect(resSuccess.status).toBe(200);

    // GET /v1/internal/settings/refresh-markers
    const resMarkers = await fetch(
      `${serverUrl}/v1/internal/settings/refresh-markers?userId=${USER_A_ID}`,
      {
        headers: { "x-service-auth": TEST_SERVICE_SECRET },
      },
    );
    expect(resMarkers.status).toBe(200);
    const markersBody = await resMarkers.json();
    expect(markersBody.lastRefreshDate).toBe("2026-08-28");
    expect(markersBody.lastRefreshAttemptAt).not.toBeNull();

    // POST /v1/internal/settings/refresh-candidates
    const resCandidates = await fetch(`${serverUrl}/v1/internal/settings/refresh-candidates`, {
      method: "POST",
      headers: {
        "x-service-auth": TEST_SERVICE_SECRET,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        today: "2026-08-28",
        priorityUserIds: [USER_A_ID],
        priorityLimit: 10,
        totalLimit: 20,
      }),
    });
    expect(resCandidates.status).toBe(200);
    const candBody = await resCandidates.json();
    expect(Array.isArray(candBody.userIds)).toBe(true);
  });
});
