/**
 * @fileoverview FP-SEC: Enforcement & Pre-Retirement Gap Inventory.
 *
 * Deterministic static inventory verifying:
 *  1. Service-auth Stage-1 registries & route guards across Node internal routes
 *     and Spring platform controllers.
 *  2. User ownership / bearer auth middleware across all 8 user-facing Node
 *     services (plus explicit public-read allowlist).
 *  3. Core RLS policies across `src/db/migrations/*.sql`, `withRlsDb`/`withRlsReadDb`,
 *     and server-side RLS bypass (`@/db/client` / `createSupabaseAdminClient`) callers.
 *  4. Pre-retirement cross-context DB connections (`dbConnectionAccessExceptions`,
 *     `PLATFORM_EVENT_BACKBONE_DATABASE_URL`) and W13 dry-run checks (`auth-census`,
 *     `legacy-import-edges`) — explicitly non-zero in pre-retirement topology.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  dbConnectionAccessExceptions,
  dbConnectionOwnership,
} from "../../../scripts/check-core-runtime-boundaries";
import { runAuthCensusWithBaseline } from "../../../scripts/w13/auth-census";
import { type AuthCensusBaseline } from "../../../scripts/w13/auth-census-rules";
import {
  collectLegacyImportEdges,
  compareLegacyImportEdges,
  DEFAULT_EDGE_BASELINE_PATH,
  type LegacyImportEdgesBaseline,
} from "../../../scripts/w13/legacy-import-edges";

const REPO_ROOT = path.resolve(__dirname, "../../..");

function walkFiles(relDir: string, extFilter: (name: string) => boolean, out: string[] = []): string[] {
  const absDir = path.join(REPO_ROOT, relDir);
  if (!fs.existsSync(absDir)) return out;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const full = path.join(absDir, entry.name);
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "target", "__tests__", ".next", "coverage"].includes(entry.name)) continue;
      walkFiles(rel, extFilter, out);
    } else if (entry.isFile() && extFilter(entry.name)) {
      out.push(rel);
    }
  }
  return out.sort();
}

describe("FP-SEC: Static enforcement & pre-retirement gap inventory", () => {
  it("1. inventories every Node internal route and verifies Stage-1 service-auth + caller registry slots", () => {
    const expectedCalleeServices = [
      { service: "ai-api", configFile: "services/ai-api/src/config.ts", slot: "AI_SERVICE_AUTH_CALLERS_JSON" },
      { service: "analytics-api", configFile: "services/analytics-api/src/config.ts", slot: "ANALYTICS_SERVICE_AUTH_CALLERS_JSON" },
      { service: "content-api", configFile: "services/content-api/src/config.ts", slot: "CONTENT_SERVICE_AUTH_CALLERS_JSON" },
      { service: "exams-api", configFile: "services/exams-api/src/config.ts", slot: "EXAMS_SERVICE_AUTH_CALLERS_JSON" },
      { service: "game-api", configFile: "services/game-api/src/config.ts", slot: "GAME_SERVICE_AUTH_CALLERS_JSON" },
      { service: "planner-api", configFile: "services/planner-api/src/config.ts", slot: "PLANNER_SERVICE_AUTH_CALLERS_JSON" },
      { service: "progress-api", configFile: "services/progress-api/src/config.ts", slot: "PROGRESS_SERVICE_AUTH_CALLERS_JSON" },
      { service: "read-api", configFile: "services/read-api/src/server/read-api-server.ts", slot: "READ_API_SERVICE_AUTH_CALLERS_JSON" },
      { service: "settings-api", configFile: "services/settings-api/src/config.ts", slot: "SETTINGS_SERVICE_AUTH_CALLERS_JSON" },
    ];

    for (const entry of expectedCalleeServices) {
      const content = fs.readFileSync(path.join(REPO_ROOT, entry.configFile), "utf8");
      expect(content, `${entry.service} missing Stage-1 slot ${entry.slot}`).toContain(entry.slot);
    }

    // Scan every internal route file under services/*/src/** and confirm service-auth guard presence
    const serviceTsFiles = walkFiles(
      "services",
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );

    const stripComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\r\n]*/g, "");

    const internalRouteFiles = serviceTsFiles.filter((rel) => {
      const text = stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));
      return (
        (/\/v1\/internal\//.test(text) ||
          /INTERNAL_.*_ROUTE/.test(text) ||
          /HISTORICAL_RESULTS_BASELINE_PATH/.test(text) ||
          /PLANNER_BASELINE_PATH/.test(text) ||
          /LEARNING_BASELINE_PATH/.test(text) ||
          /LEARNER_HOME_ROUTE_PATH/.test(text) ||
          /AI_LEARNER_CONTEXT_ROUTE_PATH/.test(text) ||
          /AI_COACH_ASK_ROUTE_PATH/.test(text)) &&
        /server\.(get|post|put|patch|delete)\(/.test(text)
      );
    });

    const expectedInternalRouteFiles = [
      "services/ai-api/src/routes/internal-ai.ts",
      "services/ai-api/src/routes/internal-coach.ts",
      "services/analytics-api/src/routes/insight-snapshot.ts",
      "services/analytics-api/src/routes/internal-insights.ts",
      "services/content-api/src/routes/internal-game.ts",
      "services/exams-api/src/routes/exam-snapshot.ts",
      "services/exams-api/src/routes/historical-results-baseline.ts",
      "services/exams-api/src/routes/internal-exams.ts",
      "services/game-api/src/routes/internal-finalize.ts",
      "services/game-api/src/routes/internal-reserve.ts",
      "services/planner-api/src/routes/day-snapshot.ts",
      "services/planner-api/src/routes/planner-baseline.ts",
      "services/planner-api/src/routes/planner.ts",
      "services/progress-api/src/routes/internal.ts",
      "services/progress-api/src/routes/learning-baseline.ts",
      "services/read-api/src/server/ai-learner-context-route.ts",
      "services/read-api/src/server/learner-home-route.ts",
      "services/settings-api/src/routes/internal.ts",
    ];

    expect(internalRouteFiles).toEqual(expectedInternalRouteFiles);

    for (const rel of internalRouteFiles) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const hasGuard =
        text.includes("requireServiceAuth") ||
        text.includes("hasValidServiceAuth") ||
        text.includes("createServiceAuthPolicy") ||
        /require[A-Za-z]*Caller\(/.test(text);
      expect(hasGuard, `Internal route file ${rel} must enforce Stage-1 service auth`).toBe(true);
    }

    // notifications-api exposes no user route (D-W11-3)
    const notifRoutes = fs.readFileSync(path.join(REPO_ROOT, "services/notifications-api/src/routes/index.ts"), "utf8");
    expect(notifRoutes).not.toContain("/v1/notifications");
  });

  it("2. inventories user-facing Node services & routes for bearer auth and ownership guards", () => {
    const userServices = [
      "ai-api",
      "analytics-api",
      "exams-api",
      "game-api",
      "planner-api",
      "progress-api",
      "settings-api",
      "social-api",
    ];

    for (const svc of userServices) {
      const appText = fs.readFileSync(path.join(REPO_ROOT, `services/${svc}/src/app.ts`), "utf8");
      expect(appText, `${svc}/src/app.ts must mount createAuthMiddleware`).toContain("createAuthMiddleware");
    }

    // Every non-internal, non-health/meta route file under userServices must either require auth
    // or belong to the intentional social public-discovery set (which still filters private/blocked items).
    const intentionalSocialPublicDiscoveryFiles = new Set([
      "services/social-api/src/routes/profiles.ts", // GET /v1/profiles/* public, PUT /v1/profiles/me requires auth
      "services/social-api/src/routes/posts.ts", // GET /v1/posts/:id filters private/followers/blocked, POST/DELETE require auth
      "services/social-api/src/routes/feed.ts", // GET /v1/feed/discovery & /users/:id filter private/blocked, GET /v1/feed requires auth
      "services/social-api/src/routes/comments.ts", // GET comments filters, POST/DELETE require auth
    ]);

    const routeFiles = walkFiles(
      "services",
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    ).filter((rel) => /\/src\/routes\/.+\.ts$/.test(rel));

    for (const rel of routeFiles) {
      const base = path.basename(rel);
      if (
        base === "index.ts" ||
        base === "health.ts" ||
        base === "meta.ts" ||
        base.startsWith("internal") ||
        base.endsWith("-policy.ts") ||
        base.endsWith("-context.ts") ||
        rel.startsWith("services/content-api/") ||
        rel.startsWith("services/notifications-api/")
      ) {
        continue;
      }

      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      if (!/server\.(get|post|put|patch|delete)\(/.test(text)) continue;

      const enforcesUserAuth =
        text.includes("requireAuthenticatedUser") ||
        text.includes("requireUserId") ||
        text.includes("resolveActor") ||
        text.includes("requireServiceAuth") ||
        text.includes("hasValidServiceAuth") ||
        text.includes("requireAuthorizedCaller") ||
        /require[A-Za-z]*Caller\(/.test(text);

      expect(
        enforcesUserAuth || intentionalSocialPublicDiscoveryFiles.has(rel),
        `Route file ${rel} lacks user/service auth guard`,
      ).toBe(true);
    }
  });

  it("3. inventories every Spring platform-app controller and verifies authorization enforcement", () => {
    const controllers = walkFiles(
      "services/spring-platform",
      (name) => name.endsWith("Controller.java"),
    );

    const expectedControllers = [
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/account/MaterializationEligibilityController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/assessment/transport/AssessmentResultsController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/assessment/transport/AttemptController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/knowledgeengine/ContentVersionDeliveryController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/preparation/MigratedBaselinePreparationController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/preparation/SelectedPreparationController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/probe/AuthProbeController.java",
      "services/spring-platform/platform-app/src/main/java/dev/kpssos/platform/app/questionbank/LearnerQuestionArtifactController.java",
      "services/spring-platform/platform-foundation/src/main/java/dev/kpssos/platform/foundation/health/HealthController.java",
    ];

    expect(controllers).toEqual(expectedControllers);

    for (const rel of controllers) {
      if (rel.endsWith("HealthController.java")) continue;
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      const enforcesAuth =
        text.includes("callers.require") ||
        text.includes("requireBffWithDelegatedUser") ||
        text.includes("authorization.require");
      expect(enforcesAuth, `Spring controller ${rel} missing explicit authorization check`).toBe(true);
    }
  });

  it("4. verifies Core RLS migrations, rls-client session binding, and RLS-bypass callers inventory", () => {
    const migrationFiles = walkFiles("src/db/migrations", (n) => n.endsWith(".sql"));
    const combinedSql = migrationFiles
      .map((rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"))
      .join("\n");

    const rlsProtectedCoreTables = [
      "settings",
      "subjects",
      "topics",
      "program_days",
      "tasks",
      "study_sessions",
      "wrong_answers",
      "sr_items",
      "sr_reviews",
      "exams",
      "exam_subject_results",
      "exam_topic_results",
      "insights",
      "daily_metrics",
      "workbook_cards",
      "user_topic_progress",
      "profiles",
      "ai_coach_threads",
      "ai_coach_messages",
    ];

    for (const table of rlsProtectedCoreTables) {
      const rlsRegex = new RegExp(
        `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:"?public"?\\.)?"?${table}"?\\s+enable\\s+row\\s+level\\s+security`,
        "i",
      );
      expect(rlsRegex.test(combinedSql), `Core table '${table}' missing ENABLE ROW LEVEL SECURITY`).toBe(true);
    }

    const rlsClient = fs.readFileSync(path.join(REPO_ROOT, "src/db/rls-client.ts"), "utf8");
    expect(rlsClient).toContain("set_config('request.jwt.claims'");
    expect(rlsClient).toContain("set local role authenticated");
    expect(rlsClient).toContain("set local transaction_read_only = on");

    // Static grep census of non-test src/ importers of RLS-bypassing `@/db/client` or `@/lib/supabase/admin`
    const nonTestSrc = walkFiles("src", (n) => /\.(ts|tsx)$/.test(n)).filter(
      (rel) => !rel.startsWith("src/test/") && !rel.includes("/__tests__/") && !/\.test\./.test(rel),
    );
    const rlsBypassImporters = nonTestSrc.filter((rel) => {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      return /from\s+["']@\/db\/client["']|from\s+["']@\/lib\/supabase\/admin["']/.test(text);
    });
    expect(rlsBypassImporters.length).toBeGreaterThan(0);
    // Client components must never import RLS-bypassing clients
    for (const rel of rlsBypassImporters) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      expect(/^\s*["']use client["']/m.test(text), `Client component ${rel} imports RLS-bypass DB client`).toBe(false);
    }
  });

  it("5. inventories pre-retirement cross-context DB connections and W13 dry-run checks (non-zero topology)", () => {
    // Expected pre-retirement cross-context DB access exceptions + shared backbone
    expect(dbConnectionAccessExceptions.map((e) => e.path).sort()).toEqual([
      "scripts/backfill-curriculum-identity.ts",
      "scripts/migrate-service-db.ts",
    ]);

    const backboneOwner = dbConnectionOwnership.find((o) => o.ownerKey === "platform-event-backbone");
    expect(backboneOwner?.envVars).toEqual(["PLATFORM_EVENT_BACKBONE_DATABASE_URL"]);
    expect(backboneOwner?.allowedPathPrefixes.length).toBeGreaterThanOrEqual(6);

    // Consume W13 auth-census ratchet (D-FP-12)
    const authBaseline = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "scripts/w13/auth-census.baseline.json"), "utf8"),
    ) as AuthCensusBaseline;
    const { census, comparison: authComparison } = runAuthCensusWithBaseline(
      REPO_ROOT,
      authBaseline,
      () => {},
    );
    expect(authComparison.ok).toBe(true);
    expect(authComparison.violations).toEqual([]);
    // Pre-retirement topology has non-zero legacy service-auth surfaces
    expect(census.summary.SYM_SERVICE_AUTH).toBeGreaterThan(0);

    // Consume W13 legacy-import-edges ratchet (D-FP-12)
    const edgeBaseline = JSON.parse(
      fs.readFileSync(DEFAULT_EDGE_BASELINE_PATH, "utf8"),
    ) as LegacyImportEdgesBaseline;
    const currentEdges = collectLegacyImportEdges(REPO_ROOT);
    const edgeComparison = compareLegacyImportEdges(currentEdges, edgeBaseline, () => {});
    expect(edgeComparison.ok).toBe(true);
    expect(edgeComparison.violations).toEqual([]);
    expect(currentEdges.length).toBeGreaterThan(0);
  });
});
