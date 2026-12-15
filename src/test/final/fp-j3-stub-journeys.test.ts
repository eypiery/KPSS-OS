import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SHIPPED_TOOL_DEFINITIONS } from "../../../services/ai-api/src/tools/index.js";
import {
  FP_J3_SPEC_FILES,
  J3_STUB_BLOCKED_JOURNEY_IDS,
  verifyJ3SpecCoverage,
} from "../../../scripts/final/collect-evidence";
import {
  CANONICAL_M38_JOURNEY_NAMES,
  CRITICAL_JOURNEYS,
  getRunnableJourneys,
} from "../migration/e2e/journey-registry";
import {
  DEFAULT_LEARNERS,
  LOCAL_SECRETS,
  REPO_ROOT,
  assertStackReachable,
  callSpringAsCore,
  callSpringAsWorkload,
  getFinalTopology,
  httpRequest,
  isFinalStackEnabled,
  openTopologyDbClients,
  signInStubLearner,
  writeFinalTestReport,
  type StackTopology,
  type StubLearnerSession,
  type TopologyDbClients,
} from "./support/stack-client";

export const ASSESSMENT_API_JOURNEY_IDS = [
  "CJ-ASSESS-START",
  "CJ-ASSESS-SUBMIT",
  "CJ-ASSESS-GRADING",
] as const;

export const G05_CANDIDATE_JOURNEY_IDS = [
  "CJ-PREP-HISTORICAL-READ",
  "CJ-ASSESS-START",
  "CJ-ASSESS-SUBMIT",
  "CJ-ASSESS-GRADING",
] as const;

export const G05_EXPECTED_FUTURE_PIN_IDS = [
  "CJ-PREP-CREATE",
  "CJ-PREP-SWITCH",
  "CJ-ACCOUNT-SUSPENSION",
  "CJ-ACCOUNT-REACTIVATION",
  "CJ-AI-TOOL-MUTATION",
  "CJ-NOTIFICATION-DELIVERY",
] as const;

describe("FP-J3: Stub-mode journey inventory, G0-5 candidate/pin classification & D-FP-1 Rule 3 (no stack)", () => {
  it("verifies all 24 §M38 journeys partition cleanly across browser J3 specs, api_integration probes, and future gates", () => {
    expect(CRITICAL_JOURNEYS).toHaveLength(24);
    expect(CRITICAL_JOURNEYS.map((j) => j.canonicalM38Name)).toEqual([
      ...CANONICAL_M38_JOURNEY_NAMES,
    ]);

    const runnable = getRunnableJourneys();
    const browserRunnable = runnable.filter((j) => j.verificationMode === "e2e_browser");
    const apiRunnable = runnable.filter((j) => j.verificationMode === "api_integration");
    const future = CRITICAL_JOURNEYS.filter((j) => j.status === "FUTURE_CONTEXT_REQUIRED");

    expect(browserRunnable).toHaveLength(14);
    expect(runnable.length + future.length).toBe(24);

    const futureIds = new Set(future.map((j) => j.id));
    if (apiRunnable.length > 0) {
      // Post-FP-JR: 17 runnable (14 e2e_browser + 3 api_integration) / 7 future
      expect(runnable).toHaveLength(17);
      expect(apiRunnable.map((j) => j.id)).toEqual([...ASSESSMENT_API_JOURNEY_IDS]);
      expect(future).toHaveLength(7);
      expect(futureIds.has("CJ-PREP-HISTORICAL-READ")).toBe(true);
      for (const id of ASSESSMENT_API_JOURNEY_IDS) {
        expect(futureIds.has(id), `Assessment API journey ${id} should not remain FUTURE`).toBe(false);
      }
    } else {
      // Pre-FP-JR: 14 runnable (all e2e_browser) / 10 future
      expect(runnable).toHaveLength(14);
      expect(future).toHaveLength(10);
      for (const id of G05_CANDIDATE_JOURNEY_IDS) {
        expect(futureIds.has(id), `Missing G0-5 candidate ${id}`).toBe(true);
      }
    }

    for (const id of G05_EXPECTED_FUTURE_PIN_IDS) {
      expect(futureIds.has(id), `Missing G0-5 expected-FUTURE pin ${id}`).toBe(true);
    }
    expect(G05_CANDIDATE_JOURNEY_IDS.length + G05_EXPECTED_FUTURE_PIN_IDS.length).toBe(10);
  });

  it("verifies all 14 browser-runnable journeys have FP-J3 stub-mode Playwright specs with frozen citations and BLOCKED GoTrue markers", () => {
    const coverage = verifyJ3SpecCoverage(REPO_ROOT);
    expect(coverage.missingSpecFiles).toEqual([]);
    expect(coverage.missingMarkers).toEqual([]);
    expect(coverage.runnableCount).toBe(14);
    expect(coverage.coveredIds).toHaveLength(14);
    expect(Object.keys(FP_J3_SPEC_FILES)).toHaveLength(14);
    expect(coverage.ok).toBe(true);

    // Every stub-mode spec must explicitly stay under LOCAL_IDENTITY_STUB and never claim REAL_SUPABASE_TEST
    for (const [journeyId, relSpec] of Object.entries(FP_J3_SPEC_FILES)) {
      const src = fs.readFileSync(path.join(REPO_ROOT, relSpec), "utf8");
      expect(src, `${relSpec} must cite LOCAL_IDENTITY_STUB`).toContain("LOCAL_IDENTITY_STUB");
      expect(src, `${relSpec} must cite [${journeyId}]`).toContain(`[${journeyId}]`);
      if (J3_STUB_BLOCKED_JOURNEY_IDS.has(journeyId)) {
        expect(src, `${relSpec} must mark GoTrue-dependent steps test.fixme + BLOCKED`).toContain("test.fixme");
        expect(src, `${relSpec} must cite OA-1`).toContain("OA-1");
      }
    }
  });

  it("pins all 6 G0-5 expected-FUTURE gaps directly from repository sources", () => {
    // 1. Preparation GET-only (CJ-PREP-CREATE, CJ-PREP-SWITCH)
    const prepDir = path.join(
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
    const allPrepFiles = fs.readdirSync(prepDir).filter((f) => f.endsWith(".java"));
    const prepControllers = allPrepFiles.filter((f) => f.endsWith("Controller.java"));
    expect(prepControllers.sort()).toEqual([
      "MigratedBaselinePreparationController.java",
      "SelectedPreparationController.java",
    ]);
    for (const f of allPrepFiles) {
      const text = fs.readFileSync(path.join(prepDir, f), "utf8");
      expect(text).not.toMatch(/@(Post|Put|Patch|Delete)Mapping\b/);
    }

    // 2. Account standing enforced only inside platform-account (CJ-ACCOUNT-SUSPENSION, CJ-ACCOUNT-REACTIVATION)
    const middlewareSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src", "lib", "supabase", "middleware.ts"),
      "utf8",
    );
    const verifierSrc = fs.readFileSync(
      path.join(REPO_ROOT, "packages", "service-core", "src", "auth-verifier.ts"),
      "utf8",
    );
    expect(middlewareSrc).not.toMatch(/AccountStanding|account_standing/i);
    expect(verifierSrc).not.toMatch(/AccountStanding|account_standing/i);

    // 3. AI tool registry empty (CJ-AI-TOOL-MUTATION)
    expect(SHIPPED_TOOL_DEFINITIONS).toEqual([]);

    // 4. notifications-api has no user/read-status routes (CJ-NOTIFICATION-DELIVERY, D-W11-3)
    const notifRoutes = fs.readFileSync(
      path.join(REPO_ROOT, "services", "notifications-api", "src", "routes", "index.ts"),
      "utf8",
    );
    expect(notifRoutes).not.toMatch(/\/v1\/notifications|readStatus|markRead/i);
  });
});

const STACK_SUITE_SKIP = !isFinalStackEnabled();

interface StubProbeRecord {
  journeyId: string;
  category: "runnable_stub" | "g05_candidate" | "g05_expected_future_pin";
  authEnvironment: "LOCAL_IDENTITY_STUB";
  verdict: "PARTIAL_LOCAL" | "BLOCKED" | "DEFERRED_EXTERNAL";
  detail: string;
}

describe.skipIf(STACK_SUITE_SKIP)(
  "FP-J3: Live stub-mode journey probes (candidates, pins, and stub SSR checks)",
  () => {
    let topology: StackTopology;
    let dbs: TopologyDbClients;
    let learnerA: StubLearnerSession;
    const probeRecords: StubProbeRecord[] = [];

    beforeAll(async () => {
      if (process.env.KPSS_FINAL_STACK_REQUIRED === "1" && process.env.KPSS_FINAL_STACK !== "1") {
        throw new Error(
          "KPSS_FINAL_STACK_REQUIRED=1 requires KPSS_FINAL_STACK=1 with a running composed stack (`node scripts/final/stack.mjs up`).",
        );
      }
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
      writeFinalTestReport("fp-j3-stub-journeys.json", {
        schemaVersion: "kpss.final.fp-j3.stub-journeys.v1",
        ok: true,
        authEnvironment: "LOCAL_IDENTITY_STUB",
        e3CountsAsPass: false,
        recordedAt: new Date().toISOString(),
        records: probeRecords,
      });
      await dbs?.closeAll();
    });

    it("1. probes stub-authenticated Core SSR routes and enforces LOCAL_IDENTITY_STUB cap (never PASS_LOCAL)", async () => {
      const stubMeta = await httpRequest(`${topology.stub.baseUrl}/auth/v1/.well-known/jwks.json`);
      expect(stubMeta.status).toBe(200);
      expect(stubMeta.headers.get("x-kpss-identity")).toBe("LOCAL_IDENTITY_STUB");

      // OAuth / PKCE exchange explicitly refused by stub -> BLOCKED pending OA-1
      const oauthRes = await httpRequest(`${topology.stub.baseUrl}/auth/v1/authorize?provider=google`);
      expect([400, 404, 501]).toContain(oauthRes.status);
      if (oauthRes.json && typeof oauthRes.json === "object" && "code" in oauthRes.json) {
        expect((oauthRes.json as { code?: string }).code).toBe("NOT_SUPPORTED_UNDER_STUB");
      }

      const routeChecks: Array<{ journeyId: string; path: string }> = [
        { journeyId: "CJ-LEARN-DASHBOARD", path: "/" },
        { journeyId: "CJ-LEARN-STUDY-SESSION", path: "/gunluk" },
        { journeyId: "CJ-LEARN-QUESTION-ANSWER", path: "/gunluk" },
        { journeyId: "CJ-LEARN-SR-REVIEW", path: "/tekrarlar" },
        { journeyId: "CJ-LEARN-WRONG-ANSWER", path: "/yanlislar" },
        { journeyId: "CJ-PLAN-DAILY-PROGRAM", path: "/program" },
        { journeyId: "CJ-CONTENT-LESSON-READ", path: "/notlar" },
        { journeyId: "CJ-CONTENT-PRACTICE-QUESTION", path: "/notlar" },
        { journeyId: "CJ-AI-TUTOR", path: "/koc" },
        { journeyId: "CJ-SOCIAL-FEED", path: "/sosyal" },
        { journeyId: "CJ-GAME-SESSION", path: "/oyun" },
        { journeyId: "CJ-ACCOUNT-DATA-EXPORT", path: "/ayarlar" },
      ];

      for (const check of routeChecks) {
        const res = await httpRequest(`${topology.core.baseUrl}${check.path}`, {
          method: "GET",
          cookie: learnerA.cookieHeader,
        });
        expect(res.status, `GET ${check.path} failed under stub`).toBe(200);
        probeRecords.push({
          journeyId: check.journeyId,
          category: "runnable_stub",
          authEnvironment: "LOCAL_IDENTITY_STUB",
          verdict: "PARTIAL_LOCAL",
          detail: `Stub-authenticated SSR GET ${check.path} returned 200 (capped at PARTIAL_LOCAL per D-FP-1 Rule 3).`,
        });
      }

      for (const blockedId of J3_STUB_BLOCKED_JOURNEY_IDS) {
        probeRecords.push({
          journeyId: blockedId,
          category: "runnable_stub",
          authEnvironment: "LOCAL_IDENTITY_STUB",
          verdict: "BLOCKED",
          detail: "BLOCKED under LOCAL_IDENTITY_STUB (GoTrue password policy/OAuth/OTP/deletion requires OA-1).",
        });
      }
    }, 60_000);

    it("2. probes G0-5 candidates (CJ-PREP-HISTORICAL-READ, CJ-ASSESS-*) against Spring platform-app", async () => {
      // Candidate 1: Preparation GET endpoints
      const prepBaseline = await callSpringAsWorkload(
        topology.apiUrls.spring,
        "read-api",
        LOCAL_SECRETS.readApiToPlatform,
        "GET",
        `/v1/internal/preparation/migrated-baseline?userId=${learnerA.userId}`,
      );
      expect([200, 404]).toContain(prepBaseline.status);

      const prepSelected = await callSpringAsCore(
        topology.apiUrls.spring,
        "GET",
        "/v1/internal/preparation/selected",
        { bearerJwt: learnerA.accessToken },
      );
      expect([200, 404]).toContain(prepSelected.status);

      probeRecords.push({
        journeyId: "CJ-PREP-HISTORICAL-READ",
        category: "g05_candidate",
        authEnvironment: "LOCAL_IDENTITY_STUB",
        verdict: "DEFERRED_EXTERNAL",
        detail: `Preparation GET baseline=${prepBaseline.status}, selected=${prepSelected.status}; completed-Preparation historical report semantics remain FUTURE.`,
      });

      // Candidates 2–4: Assessment W9 transport availability probe
      const assessResults = await callSpringAsCore<{ results?: unknown[] }>(
        topology.apiUrls.spring,
        "GET",
        "/v1/internal/assessment/results",
        { bearerJwt: learnerA.accessToken },
      );
      expect(assessResults.status, assessResults.text).toBe(200);
      expect(Array.isArray(assessResults.json.results)).toBe(true);

      for (const id of ["CJ-ASSESS-START", "CJ-ASSESS-SUBMIT", "CJ-ASSESS-GRADING"] as const) {
        probeRecords.push({
          journeyId: id,
          category: "g05_candidate",
          authEnvironment: "LOCAL_IDENTITY_STUB",
          verdict: "PARTIAL_LOCAL",
          detail: "W9 Spring assessment transport reachable under LOCAL_IDENTITY_STUB (full lifecycle probed by src/test/final/journeys/assess.test.ts).",
        });
      }
    }, 60_000);

    it("3. pins all 6 G0-5 expected-FUTURE gaps on live stack endpoints", async () => {
      // Prep create/switch absent
      const prepPost = await callSpringAsCore(topology.apiUrls.spring, "POST", "/v1/internal/preparation", {
        bearerJwt: learnerA.accessToken,
        body: {},
      });
      expect([404, 405]).toContain(prepPost.status);

      // Account suspension/reactivation absent
      const suspendPost = await callSpringAsCore(
        topology.apiUrls.spring,
        "POST",
        "/v1/internal/account-lifecycle/suspend",
        { bearerJwt: learnerA.accessToken, body: { userId: learnerA.userId } },
      );
      expect([404, 405]).toContain(suspendPost.status);

      // AI tool mutation absent
      const aiToolPost = await httpRequest(`${topology.apiUrls.ai}/v1/tools/propose`, {
        method: "POST",
        bearerToken: learnerA.accessToken,
        headers: {
          "x-service-caller": "core",
          "x-service-auth": LOCAL_SECRETS.coreToAi,
        },
        body: { toolName: "planner.move_task", args: {} },
      });
      expect(aiToolPost.status).toBe(404);

      // Notifications user read-status route absent (D-W11-3)
      const notifUserGet = await httpRequest(`${topology.apiUrls.notifications}/v1/notifications`, {
        method: "GET",
        bearerToken: learnerA.accessToken,
      });
      expect(notifUserGet.status).toBe(404);

      for (const id of G05_EXPECTED_FUTURE_PIN_IDS) {
        probeRecords.push({
          journeyId: id,
          category: "g05_expected_future_pin",
          authEnvironment: "LOCAL_IDENTITY_STUB",
          verdict: "DEFERRED_EXTERNAL",
          detail: "Pinned FUTURE on live stack (absent endpoint / unbuilt capability per G0-5).",
        });
      }
    }, 60_000);
  },
);
