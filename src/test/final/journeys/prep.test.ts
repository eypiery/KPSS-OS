import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DEFAULT_LEARNERS,
  LOCAL_SECRETS,
  REPO_ROOT,
  assertStackReachable,
  callSpringAsCore,
  callSpringAsWorkload,
  getFinalTopology,
  isFinalStackEnabled,
  openTopologyDbClients,
  recordJourneyProbeResult,
  signInStubLearner,
  type StackTopology,
  type StubLearnerSession,
  type TopologyDbClients,
} from "../support/stack-client";

const PREP_APP_DIR = path.join(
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
  "preparation",
);

const CREATE_SWITCH_BLOCKER =
  "Spring Preparation exposes GET-only internal routes (/v1/internal/preparation/migrated-baseline and /v1/internal/preparation/selected). " +
  "No create or switch Preparation HTTP endpoint or BFF command exists in platform-app or Core.";

describe("FP-J [Preparation] static mapping inventory pin", () => {
  it("pins that Spring Preparation exposes GET-only routes and zero create/switch endpoints", () => {
    expect(fs.existsSync(PREP_APP_DIR)).toBe(true);
    const javaFiles = fs
      .readdirSync(PREP_APP_DIR, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".java"))
      .map((e) => path.join(PREP_APP_DIR, e.name));

    expect(javaFiles.length).toBeGreaterThanOrEqual(2);

    const getRoutes: string[] = [];
    const mutationAnnotations: string[] = [];

    for (const file of javaFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/@(Post|Put|Patch|Delete)Mapping\b/.test(content)) {
        mutationAnnotations.push(path.basename(file));
      }
      const pathMatch = content.match(/public\s+static\s+final\s+String\s+PATH\s*=\s*"([^"]+)"/);
      if (/@GetMapping\b/.test(content) && pathMatch?.[1]) {
        getRoutes.push(pathMatch[1]);
      }
    }

    expect(mutationAnnotations).toEqual([]);
    expect(getRoutes.sort()).toEqual([
      "/v1/internal/preparation/migrated-baseline",
      "/v1/internal/preparation/selected",
    ]);
  });
});

describe.skipIf(!isFinalStackEnabled())("FP-J [Preparation] live stack probes and pins", () => {
  let topology: StackTopology;
  let dbs: TopologyDbClients;
  let learnerA: StubLearnerSession;

  beforeAll(async () => {
    topology = getFinalTopology();
    await assertStackReachable(topology);
    dbs = openTopologyDbClients(topology);
    learnerA = await signInStubLearner(
      topology,
      DEFAULT_LEARNERS.learnerA.email,
      DEFAULT_LEARNERS.learnerA.password,
    );
  }, 60_000);

  afterAll(async () => {
    await dbs?.closeAll();
  });

  it("pins CJ-PREP-CREATE and CJ-PREP-SWITCH as API-absent on Spring platform-app", async () => {
    const startedAt = Date.now();
    const candidateMutations: Array<{ method: "POST" | "PUT"; path: string; body: unknown }> = [
      { method: "POST", path: "/v1/internal/preparation", body: { examVersionId: "11111111-1111-4111-8111-111111111111" } },
      { method: "POST", path: "/v1/preparation", body: {} },
      { method: "PUT", path: "/v1/internal/preparation/selected", body: { preparationId: "11111111-1111-4111-8111-111111111111" } },
      { method: "POST", path: "/v1/internal/preparation/switch", body: {} },
    ];

    const observedStatuses: Record<string, number> = {};
    for (const probe of candidateMutations) {
      const res = await callSpringAsCore(topology.apiUrls.spring, probe.method, probe.path, {
        bearerJwt: learnerA.accessToken,
        body: probe.body,
      });
      observedStatuses[`${probe.method} ${probe.path}`] = res.status;
      expect([404, 405, 500], `${probe.method} ${probe.path} unexpectedly succeeded (${res.status})`).toContain(res.status);
    }

    const durationMs = Date.now() - startedAt;
    recordJourneyProbeResult({
      journeyId: "CJ-PREP-CREATE",
      canonicalM38Name: "create Preparation",
      status: "FUTURE_CONTEXT_REQUIRED",
      verificationMode: "future_gate",
      outcome: "PINNED_FUTURE",
      durationMs,
      recordedAt: new Date().toISOString(),
      blockerReason: CREATE_SWITCH_BLOCKER,
      metrics: { observedStatuses },
    });
    recordJourneyProbeResult({
      journeyId: "CJ-PREP-SWITCH",
      canonicalM38Name: "switch Preparation",
      status: "FUTURE_CONTEXT_REQUIRED",
      verificationMode: "future_gate",
      outcome: "PINNED_FUTURE",
      durationMs,
      recordedAt: new Date().toISOString(),
      blockerReason: CREATE_SWITCH_BLOCKER,
      metrics: { observedStatuses },
    });
  });

  it("probes CJ-PREP-HISTORICAL-READ via GET /v1/internal/preparation/migrated-baseline and /selected", async () => {
    const startedAt = Date.now();

    // 1. Caller fence: `core` must be rejected (403) on migrated-baseline (only `read-api` allowed).
    const forbiddenAsCore = await callSpringAsCore(
      topology.apiUrls.spring,
      "GET",
      `/v1/internal/preparation/migrated-baseline?userId=${learnerA.userId}`,
    );
    expect(forbiddenAsCore.status).toBe(403);

    // 2. Query as allowlisted `read-api` workload.
    const baselineRes = await callSpringAsWorkload<{
      userId?: string;
      preparationId?: string;
      origin?: string;
      code?: string;
    }>(
      topology.apiUrls.spring,
      "read-api",
      LOCAL_SECRETS.readApiToPlatform,
      "GET",
      `/v1/internal/preparation/migrated-baseline?userId=${learnerA.userId}`,
    );

    const hasBaselineRow =
      (await dbs.spring<{ n: number }[]>`
        SELECT count(*)::int AS n FROM preparation.legacy_user_preparation_map WHERE user_id = ${learnerA.userId}::uuid
      `)[0]?.n ?? 0;

    if (hasBaselineRow > 0) {
      expect(baselineRes.status).toBe(200);
      expect(baselineRes.json.userId).toBe(learnerA.userId);
      expect(baselineRes.json.origin).toBe("migration_baseline");
      expect(typeof baselineRes.json.preparationId).toBe("string");
    } else {
      expect(baselineRes.status).toBe(404);
      expect(baselineRes.json.code).toBe("NO_MIGRATED_BASELINE_PREPARATION");
    }

    // 3. Selected-preparation GET route enforces BFF caller + delegated JWT + empty request.
    const missingJwtSelected = await callSpringAsCore(
      topology.apiUrls.spring,
      "GET",
      "/v1/internal/preparation/selected",
    );
    expect(missingJwtSelected.status).toBe(401);

    const selectedRes = await callSpringAsCore<{
      preparation?: { id: string; userId: string; origin: string };
      code?: string;
    }>(topology.apiUrls.spring, "GET", "/v1/internal/preparation/selected", {
      bearerJwt: learnerA.accessToken,
    });
    if (hasBaselineRow > 0) {
      expect([200, 404]).toContain(selectedRes.status);
    } else {
      expect(selectedRes.status).toBe(404);
      expect(selectedRes.json.code).toBe("NO_SELECTED_PREPARATION");
    }

    const durationMs = Date.now() - startedAt;
    recordJourneyProbeResult({
      journeyId: "CJ-PREP-HISTORICAL-READ",
      canonicalM38Name: "historical Preparation read",
      status: "FUTURE_CONTEXT_REQUIRED",
      verificationMode: "future_gate",
      outcome: "PINNED_FUTURE",
      durationMs,
      recordedAt: new Date().toISOString(),
      blockerReason:
        hasBaselineRow > 0
          ? "Migrated-baseline GET returns baseline pointer only; historical completed-Preparation report read does not exist in legacy."
          : "Migrated-baseline GET returns NO_MIGRATED_BASELINE_PREPARATION on unbootstrapped local stack; historical completed-Preparation report read does not exist.",
      metrics: {
        baselineHttpStatus: baselineRes.status,
        selectedHttpStatus: selectedRes.status,
        hasBaselineRow,
      },
    });
  });
});
