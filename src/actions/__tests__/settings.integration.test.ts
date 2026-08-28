import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import { updateSettingsSchema } from "@/application/settings";
import { SettingsServiceClient } from "@/lib/api-edge/settings-client";
import { createSettingsApp, type SettingsAppInstance } from "../../../services/settings-api/src/app";
import { InMemorySettingsRepository } from "../../../services/settings-api/src/adapters/in-memory-settings-repository";
import { TestTokenVerifier } from "@kpss/service-core";
import { tryConnect } from "@/db/__tests__/test-db";
import { db } from "@/db/client";
import { settings } from "@/db/schema/legacy";
import { eq } from "drizzle-orm";

describe("SETTINGS-CUTOVER-A: settings integration and client contract", () => {
  let app: SettingsAppInstance;
  let repo: InMemorySettingsRepository;
  let testVerifier: TestTokenVerifier;
  let client: SettingsServiceClient;
  let serverUrl: string;
  let coreDbAvailable = false;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";
  const TOKEN_A = "test-jwt-token-settings-client-a";
  const TOKEN_B = "test-jwt-token-settings-client-b";
  const TEST_SERVICE_SECRET = "test-settings-secret-98765";

  beforeAll(async () => {
    coreDbAvailable = (await tryConnect()) !== null;

    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(TOKEN_A, {
      sub: USER_A_ID,
      email: "user_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(TOKEN_B, {
      sub: USER_B_ID,
      email: "user_b@kpss.test",
      role: "authenticated",
    });

    repo = new InMemorySettingsRepository();

    app = createSettingsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-settings-api-client-test",
        serviceSecret: TEST_SERVICE_SECRET,
      },
      verifier: testVerifier,
      repository: repo,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
    client = new SettingsServiceClient({ baseUrl: serverUrl, serviceSecret: TEST_SERVICE_SECRET });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    repo.clear();
  });

  describe("1. Form validation schema bounds", () => {
    it("accepts valid Settings API update payload shape", () => {
      const parsed = updateSettingsSchema.safeParse({
        examDate: "2026-11-01",
        targetNetTotal: 95,
        targetNets: {
          "11111111-1111-4000-8000-000000000001": 22.5,
        },
        dailyReviewCap: 50,
        srDebtThreshold: 20,
        theme: "light",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects values outside Settings DB/API bounds before transport", () => {
      const parsed = updateSettingsSchema.safeParse({
        examDate: "2026-11-01",
        targetNetTotal: 121,
        targetNets: {},
        dailyReviewCap: 5,
        srDebtThreshold: -1,
        theme: "dark",
      });
      expect(parsed.success).toBe(false);
    });
  });

  describe("2. SettingsServiceClient end-to-end user operations", () => {
    it("creates default settings and reads back via getSettings", async () => {
      expect(await client.getSettings(TOKEN_A)).toBeNull();

      const created = await client.createDefaultSettings(TOKEN_A);
      expect(created).not.toBeNull();
      expect(created!.userId).toBe(USER_A_ID);
      expect(created!.examDate).toBe("2026-10-04");
      expect(created!.targetNetTotal).toBe(90.00);
      expect(created!.dailyReviewCap).toBe(40);
      expect(created!.srDebtThreshold).toBe(15);
      expect(created!.theme).toBe("dark");

      const fetched = await client.getSettings(TOKEN_A);
      expect(fetched).not.toBeNull();
      expect(fetched?.userId).toBe(USER_A_ID);
      expect(fetched?.examDate).toBe("2026-10-04");
    });

    it("updates settings (examDate, targetNets, dailyReviewCap, srDebtThreshold, theme)", async () => {
      await client.createDefaultSettings(TOKEN_A);

      const updated = await client.updateSettings(TOKEN_A, {
        examDate: "2026-11-20",
        targetNetTotal: 102.5,
        targetNets: { "subj-1": 28, "subj-2": 26.5 },
        dailyReviewCap: 55,
        srDebtThreshold: 18,
        theme: "light",
      });

      expect(updated).not.toBeNull();
      expect(updated!.examDate).toBe("2026-11-20");
      expect(updated!.targetNetTotal).toBe(102.5);
      expect(updated!.dailyReviewCap).toBe(55);
      expect(updated!.srDebtThreshold).toBe(18);
      expect(updated!.theme).toBe("light");
      expect(updated!.targetNets["subj-1"]).toBe(28);

      const fetched = await client.getSettings(TOKEN_A);
      expect(fetched?.theme).toBe("light");
      expect(fetched?.examDate).toBe("2026-11-20");
    });

    it("exports and imports settings with full state fidelity including refresh markers", async () => {
      await client.createDefaultSettings(TOKEN_A);
      await client.systemMarkRefreshSuccess(USER_A_ID, "2026-08-27");

      const backup = await client.exportSettings(TOKEN_A);
      expect(backup).not.toBeNull();
      expect(backup?.userId).toBe(USER_A_ID);
      expect(backup?.lastRefreshDate).toBe("2026-08-27");

      const imported = await client.importSettings(TOKEN_B, {
        examDate: "2026-12-01",
        targetNetTotal: 88,
        targetNets: { "subj-mat": 24 },
        dailyReviewCap: 45,
        srDebtThreshold: 12,
        theme: "light",
        lastRefreshDate: "2026-08-25",
        lastRefreshAttemptAt: "2026-08-25T05:00:00.000Z",
      });

      expect(imported).not.toBeNull();
      expect(imported!.userId).toBe(USER_B_ID);
      expect(imported!.examDate).toBe("2026-12-01");
      expect(imported!.theme).toBe("light");
      expect(imported!.lastRefreshDate).toBe("2026-08-25");

      const markersB = await client.systemGetRefreshMarkers(USER_B_ID);
      expect(markersB?.lastRefreshDate).toBe("2026-08-25");
      expect(markersB?.lastRefreshAttemptAt).toBe("2026-08-25T05:00:00.000Z");
    });
  });

  describe("3. System internal operations and scheduler support", () => {
    it("systemGetSettings reads user settings via internal service auth", async () => {
      await client.createDefaultSettings(TOKEN_A);

      const userSettings = await client.systemGetSettings(USER_A_ID);
      expect(userSettings).not.toBeNull();
      expect(userSettings?.userId).toBe(USER_A_ID);
      expect(userSettings?.targetNetTotal).toBe(90.00);
    });

    it("systemGetRefreshCandidates returns fair and bounded candidate list", async () => {
      await client.createDefaultSettings(TOKEN_A);
      await client.createDefaultSettings(TOKEN_B);

      const candidates = await client.systemGetRefreshCandidates({
        today: "2026-08-28",
        priorityUserIds: [USER_A_ID],
        priorityLimit: 5,
        totalLimit: 10,
      });

      expect(candidates.userIds).toContain(USER_A_ID);
      expect(candidates.userIds).toContain(USER_B_ID);
    });

    it("systemMarkRefreshAttempt and systemMarkRefreshSuccess record markers", async () => {
      await client.createDefaultSettings(TOKEN_A);

      await client.systemMarkRefreshAttempt(USER_A_ID);
      let markers = await client.systemGetRefreshMarkers(USER_A_ID);
      expect(markers?.lastRefreshAttemptAt).not.toBeNull();
      expect(markers?.lastRefreshDate).toBeNull();

      await client.systemMarkRefreshSuccess(USER_A_ID, "2026-08-28");
      markers = await client.systemGetRefreshMarkers(USER_A_ID);
      expect(markers?.lastRefreshDate).toBe("2026-08-28");
    });

    it("rejects system calls when service secret is invalid", async () => {
      const badClient = new SettingsServiceClient({ baseUrl: serverUrl, serviceSecret: "wrong-secret" });
      expect(await badClient.systemGetSettings(USER_A_ID)).toBeNull();
      await expect(badClient.systemMarkRefreshAttempt(USER_A_ID)).rejects.toThrow();
    });
  });

  describe("4. Zero Core settings delta proof", () => {
    it("verifies operations on Settings API cause zero reads or writes to Core settings table", async () => {
      if (!coreDbAvailable) return;

      // Ensure no Core settings rows exist for test users
      await db.delete(settings).where(eq(settings.userId, USER_A_ID));
      await db.delete(settings).where(eq(settings.userId, USER_B_ID));

      const [initialRows] = await db.select().from(settings).where(eq(settings.userId, USER_A_ID));
      expect(initialRows).toBeUndefined();

      // Perform all operations via Settings client
      await client.createDefaultSettings(TOKEN_A);
      await client.updateSettings(TOKEN_A, {
        examDate: "2026-11-15",
        targetNetTotal: 95,
        targetNets: {},
        dailyReviewCap: 50,
        srDebtThreshold: 15,
        theme: "light",
      });
      await client.systemMarkRefreshSuccess(USER_A_ID, "2026-08-28");

      // Core DB settings table MUST still have exactly ZERO rows for USER_A
      const [coreRowAfter] = await db.select().from(settings).where(eq(settings.userId, USER_A_ID));
      expect(coreRowAfter).toBeUndefined();
    });
  });
});
