import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LOCAL_SECRETS,
  REPO_ROOT,
  assertStackReachable,
  callSpringAsCore,
  callSpringAsWorkload,
  createEphemeralStubLearner,
  deleteStubLearner,
  getFinalTopology,
  httpRequest,
  isFinalStackEnabled,
  openTopologyDbClients,
  recordJourneyProbeResult,
  type StackTopology,
  type TopologyDbClients,
} from "../support/stack-client";

const ACCOUNT_BLOCKER =
  "Account standing (active/suspended/pending_deletion/terminated) is enforced only inside Spring platform-account " +
  "(AccountStanding / MaterializationEligibility). Core middleware and Node services do not enforce standing, and no " +
  "suspension/reactivation API endpoint is exposed.";

describe("FP-J [Account] static standing enforcement gap pin", () => {
  it("pins that platform-app exposes only materialization-eligibility GET and Node/Core auth does not enforce standing", () => {
    const accountAppDir = path.join(
      REPO_ROOT,
      "services",
      "spring-platform",
      "platform-app",
      "src",
      "main",
      "java",
      "dev",
      "kpssos",
      "platform",
      "app",
      "account",
    );
    const javaFiles = fs
      .readdirSync(accountAppDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".java"))
      .map((e) => e.name)
      .sort();

    expect(javaFiles).toEqual([
      "MaterializationEligibilityCallerPolicy.java",
      "MaterializationEligibilityController.java",
    ]);

    const middlewareSrc = fs.readFileSync(path.join(REPO_ROOT, "src", "lib", "supabase", "middleware.ts"), "utf8");
    const verifierSrc = fs.readFileSync(path.join(REPO_ROOT, "packages", "service-core", "src", "auth-verifier.ts"), "utf8");

    expect(middlewareSrc).not.toMatch(/AccountStanding|account_standing|MATERIALIZATION_NOT_ELIGIBLE/i);
    expect(verifierSrc).not.toMatch(/AccountStanding|account_standing|suspended/i);
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-J [Account] live stack probes and pins", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
  }, 60_000);

  afterAll(async () => {
    await dbs?.closeAll();
  });

  it("pins that suspended standing is enforced in platform-account eligibility while Node/Core still serve the principal", async () => {
    const startedAt = Date.now();
    const synthetic = await createEphemeralStubLearner(topology, "fpj-acct");

    try {
      // 1. No suspension / reactivation HTTP routes exist on Spring platform-app.
      const suspendRoute = await callSpringAsCore(
        topology.apiUrls.spring,
        "POST",
        "/v1/internal/account-lifecycle/suspend",
        { bearerJwt: synthetic.accessToken, body: { userId: synthetic.userId } },
      );
      const reactivateRoute = await callSpringAsCore(
        topology.apiUrls.spring,
        "POST",
        "/v1/internal/account-lifecycle/reactivate",
        { bearerJwt: synthetic.accessToken, body: { userId: synthetic.userId } },
      );
      expect([404, 405]).toContain(suspendRoute.status);
      expect([404, 405]).toContain(reactivateRoute.status);

      // 2. Caller isolation on materialization-eligibility: `core` is 403, missing user is 404.
      const deniedCore = await callSpringAsCore(
        topology.apiUrls.spring,
        "GET",
        `/v1/internal/account-lifecycle/materialization-eligibility?userId=${synthetic.userId}`,
      );
      expect(deniedCore.status).toBe(403);

      const notEstablished = await callSpringAsWorkload<{ code?: string }>(
        topology.apiUrls.spring,
        "read-api",
        LOCAL_SECRETS.readApiToPlatform,
        "GET",
        `/v1/internal/account-lifecycle/materialization-eligibility?userId=${synthetic.userId}`,
      );
      expect(notEstablished.status).toBe(404);
      expect(notEstablished.json.code).toBe("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");

      // 3. Seed pending_deletion standing in platform-account store and verify Spring eligibility rejects (409),
      // while Node (progress-api) and Core still accept the principal (pinning the gap).
      await dbs.spring`
        INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)
        VALUES (${synthetic.userId}::uuid, 'pending_deletion', 1)
        ON CONFLICT (user_id) DO UPDATE SET standing = 'pending_deletion', status_version = 1, updated_at = now()
      `;

      const suspendedEligibility = await callSpringAsWorkload<{ code?: string }>(
        topology.apiUrls.spring,
        "read-api",
        LOCAL_SECRETS.readApiToPlatform,
        "GET",
        `/v1/internal/account-lifecycle/materialization-eligibility?userId=${synthetic.userId}`,
      );
      expect(suspendedEligibility.status).toBe(409);
      expect(suspendedEligibility.json.code).toBe("MATERIALIZATION_NOT_ELIGIBLE");

      const progressRes = await httpRequest(`${topology.apiUrls.progress}/v1/study-sessions`, {
        method: "GET",
        bearerToken: synthetic.accessToken,
      });
      expect(progressRes.status).toBe(200);

      const coreRes = await httpRequest(`${topology.core.baseUrl}/gunluk`, {
        method: "GET",
        cookie: synthetic.cookieHeader,
      });
      expect(coreRes.status).toBe(200);

      // 4. Transition to active and verify Spring eligibility now returns eligible: true.
      await dbs.spring`
        UPDATE account_lifecycle.account_standing
        SET standing = 'active', status_version = 2, updated_at = now()
        WHERE user_id = ${synthetic.userId}::uuid
      `;
      const activeEligibility = await callSpringAsWorkload<{ userId?: string; eligible?: boolean }>(
        topology.apiUrls.spring,
        "read-api",
        LOCAL_SECRETS.readApiToPlatform,
        "GET",
        `/v1/internal/account-lifecycle/materialization-eligibility?userId=${synthetic.userId}`,
      );
      expect(activeEligibility.status).toBe(200);
      expect(activeEligibility.json).toEqual({ userId: synthetic.userId, eligible: true });

      const durationMs = Date.now() - startedAt;
      const metrics = {
        suspendRouteStatus: suspendRoute.status,
        reactivateRouteStatus: reactivateRoute.status,
        suspendedEligibilityStatus: suspendedEligibility.status,
        suspendedNodeProgressStatus: progressRes.status,
        suspendedCorePageStatus: coreRes.status,
        activeEligibilityStatus: activeEligibility.status,
      };

      recordJourneyProbeResult({
        journeyId: "CJ-ACCOUNT-SUSPENSION",
        canonicalM38Name: "account suspension",
        status: "FUTURE_CONTEXT_REQUIRED",
        verificationMode: "future_gate",
        outcome: "PINNED_FUTURE",
        durationMs,
        recordedAt: new Date().toISOString(),
        blockerReason: ACCOUNT_BLOCKER,
        metrics,
      });
      recordJourneyProbeResult({
        journeyId: "CJ-ACCOUNT-REACTIVATION",
        canonicalM38Name: "reactivation",
        status: "FUTURE_CONTEXT_REQUIRED",
        verificationMode: "future_gate",
        outcome: "PINNED_FUTURE",
        durationMs,
        recordedAt: new Date().toISOString(),
        blockerReason: ACCOUNT_BLOCKER,
        metrics,
      });
    } finally {
      await dbs.spring`
        DELETE FROM account_lifecycle.account_standing WHERE user_id = ${synthetic.userId}::uuid
      `.catch(() => undefined);
      await deleteStubLearner(topology, synthetic.userId);
    }
  });
});
