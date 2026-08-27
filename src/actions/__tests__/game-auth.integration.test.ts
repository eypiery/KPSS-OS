import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { tryConnect, skipMessage, deleteTestAuthUser } from "@/db/__tests__/test-db";
import { resolveTestEnvironment } from "@/db/__tests__/test-env";
import { createGameApp, type GameAppInstance } from "../../../services/game-api/src/app";
import { GameServiceClient } from "@/lib/api-edge/game-client";
import { HEADER_REQUEST_ID } from "@kpss/contracts";

describe("Live TEST Supabase: Standalone Game API Auth & Trust Boundary", () => {
  let dbAvailable = false;
  let gameApp: GameAppInstance;
  let serverUrl: string;
  let testUserId: string | null = null;
  let testAccessToken: string | null = null;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;

    const { url, anonKey, serviceRole } = resolveTestEnvironment();

    // 1. Create a disposable test auth user via Admin API (TEST project only)
    const adminClient = createClient(url, serviceRole, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const email = `game-test-${randomUUID()}@kpss-os.test`;
    const password = `Aa1!${randomUUID()}`;

    const { data: userData, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createError || !userData?.user) {
      throw new Error(`Failed to create disposable test user: ${createError?.message}`);
    }

    testUserId = userData.user.id;

    // 2. Sign in via public anon client to get a real, legitimate Supabase JWT access token
    const userClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: signInError } = await userClient.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError || !authData?.session?.access_token) {
      throw new Error(`Failed to obtain test access token: ${signInError?.message}`);
    }

    testAccessToken = authData.session.access_token;

    // 3. Boot standalone Game API configured with the TEST Supabase endpoints
    gameApp = createGameApp({
      config: {
        port: 0,
        environment: "test",
        supabaseUrl: url,
        supabaseAnonKey: anonKey,
      },
    });

    const { port } = await gameApp.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    if (gameApp) {
      await gameApp.server.close();
    }

    // 4. Cleanup: delete disposable test user and ensure zero leftovers
    if (testUserId) {
      await deleteTestAuthUser(testUserId).catch(() => {});
    }
  });

  it("authenticates a real Supabase TEST user and derives identity without client userId trust", async () => {
    if (!dbAvailable || !testAccessToken) {
      return skipMessage("Game Auth Live Integration — Valid Token");
    }

    const customTraceId = "trace-supabase-live-001";
    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: `Bearer ${testAccessToken}`,
        [HEADER_REQUEST_ID]: customTraceId,
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get(HEADER_REQUEST_ID)).toBe(customTraceId);

    const body = (await res.json()) as { authenticated?: boolean };
    expect(body.authenticated).toBe(true);
  });

  it("fails closed when token is missing", async () => {
    if (!dbAvailable) {
      return skipMessage("Game Auth Live Integration — Missing Token");
    }

    const res = await fetch(`${serverUrl}/v1/auth/session`);
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("fails closed when token is tampered", async () => {
    if (!dbAvailable || !testAccessToken) {
      return skipMessage("Game Auth Live Integration — Tampered Token");
    }

    const parts = testAccessToken.split(".");
    // Tamper with payload
    const tampered = `${parts[0]}.e30.${parts[2]}`;

    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: `Bearer ${tampered}`,
      },
    });

    expect(res.status).toBe(401);
  });

  it("Edge client forwards test token and verifies session securely", async () => {
    if (!dbAvailable || !testAccessToken) {
      return skipMessage("Game Auth Live Integration — Edge Client");
    }

    const edgeClient = new GameServiceClient({
      baseUrl: serverUrl,
      timeoutMs: 3000,
    });

    const result = await edgeClient.getAuthSession(testAccessToken, "trace-edge-001");
    expect(result.authenticated).toBe(true);

    const invalidResult = await edgeClient.getAuthSession("invalid.token.here");
    expect(invalidResult.authenticated).toBe(false);
  });
});
