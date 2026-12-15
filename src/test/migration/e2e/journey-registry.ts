/**
 * @fileoverview Canonical 24-Gate Critical Journey Registry (§M10 / §M38).
 *
 * Requirements:
 * 1. Contains EXACTLY 24 distinct entries matching the canonical M38 list.
 * 2. Does NOT collapse or combine journey gates into compound entries.
 * 3. Explicitly separates:
 *    - create Preparation != switch Preparation
 *    - study session != question answer
 *    - lesson content != practice question
 *    - start Assessment != submit Assessment != grading
 *    - AI tutor != AI-authorized tool mutation
 *    - account suspension != reactivation != deletion
 * 4. Distinguishes CURRENTLY_RUNNABLE from FUTURE_CONTEXT_REQUIRED based on repository reality.
 * 5. Provides clear architectural reasons for all unbuilt target capabilities.
 */

import type { CriticalJourneyDescriptor } from "./types";

export const CANONICAL_M38_JOURNEY_NAMES = [
  "login",
  "create Preparation",
  "switch Preparation",
  "historical Preparation read",
  "study session",
  "question answer",
  "SR review",
  "wrong answer",
  "Planner",
  "dashboard",
  "lesson content",
  "practice question",
  "start Assessment",
  "submit Assessment",
  "grading",
  "AI tutor",
  "AI-authorized tool mutation",
  "Social",
  "Notification",
  "Game",
  "account suspension",
  "reactivation",
  "deletion",
  "data export",
] as const;

export type CanonicalM38JourneyName = (typeof CANONICAL_M38_JOURNEY_NAMES)[number];

export const PINNED_JOURNEY_STATUS_COUNTS = Object.freeze({
  total: 24,
  runnable: 17,
  future: 7,
} as const);

export const CRITICAL_JOURNEYS: readonly CriticalJourneyDescriptor[] = Object.freeze([
  // -------------------------------------------------------------------------
  // 1. login
  // -------------------------------------------------------------------------
  {
    id: "CJ-AUTH-LOGIN",
    canonicalM38Name: "login",
    name: "Authentication & Session Establishment",
    owningContext: "Account Lifecycle",
    targetRuntime: "External (Supabase Auth)",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 2 - Account Lifecycle",
    executableTestEntry: "e2e/login.spec.ts",
    routePath: "/giris",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 2. create Preparation
  // -------------------------------------------------------------------------
  {
    id: "CJ-PREP-CREATE",
    canonicalM38Name: "create Preparation",
    name: "Multi-Exam Preparation Creation Flow",
    owningContext: "Preparation",
    targetRuntime: "Spring Boot",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 3 - Preparation & Catalog",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "Spring Preparation exposes GET-only internal routes (/v1/internal/preparation/migrated-baseline and /v1/internal/preparation/selected). " +
      "No create Preparation HTTP endpoint or BFF command exists in platform-app or Core (pinned in src/test/final/journeys/prep.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 3. switch Preparation
  // -------------------------------------------------------------------------
  {
    id: "CJ-PREP-SWITCH",
    canonicalM38Name: "switch Preparation",
    name: "Active Preparation Context Switching",
    owningContext: "Preparation",
    targetRuntime: "Spring Boot",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 3 - Preparation & Catalog",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "Spring Preparation exposes GET-only internal routes (/v1/internal/preparation/migrated-baseline and /v1/internal/preparation/selected). " +
      "No switch Preparation HTTP endpoint or BFF command exists in platform-app or Core (pinned in src/test/final/journeys/prep.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 4. historical Preparation read
  // -------------------------------------------------------------------------
  {
    id: "CJ-PREP-HISTORICAL-READ",
    canonicalM38Name: "historical Preparation read",
    name: "Historical Completed Preparation Report Read",
    owningContext: "Preparation",
    targetRuntime: "Spring Boot",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 3 - Preparation & Catalog",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "Spring Preparation exposes GET-only internal routes (/v1/internal/preparation/migrated-baseline for read-api workload and " +
      "/v1/internal/preparation/selected for selected-pointer routing); neither endpoint nor Core (src/lib/preparation/) implements " +
      "completed-Preparation snapshots or historical completed-Preparation report reads (pinned in src/test/final/journeys/prep.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 5. study session
  // -------------------------------------------------------------------------
  {
    id: "CJ-LEARN-STUDY-SESSION",
    canonicalM38Name: "study session",
    name: "Study Session Lifecycle (Create, Query, Undo)",
    owningContext: "Learning",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 7 - Learning",
    executableTestEntry: "e2e/quick-log.spec.ts",
    routePath: "/gunluk",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 6. question answer
  // -------------------------------------------------------------------------
  {
    id: "CJ-LEARN-QUESTION-ANSWER",
    canonicalM38Name: "question answer",
    name: "Question Answer Input & Accuracy Breakdown",
    owningContext: "Learning",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 7 - Learning",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/gunluk",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 7. SR review
  // -------------------------------------------------------------------------
  {
    id: "CJ-LEARN-SR-REVIEW",
    canonicalM38Name: "SR review",
    name: "Spaced Repetition Review & Ladder Transition",
    owningContext: "Learning",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 7 - Learning",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/tekrarlar",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 8. wrong answer
  // -------------------------------------------------------------------------
  {
    id: "CJ-LEARN-WRONG-ANSWER",
    canonicalM38Name: "wrong answer",
    name: "Wrong Answer Logging & Resolution Flow",
    owningContext: "Learning",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 7 - Learning",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/yanlislar",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 9. Planner
  // -------------------------------------------------------------------------
  {
    id: "CJ-PLAN-DAILY-PROGRAM",
    canonicalM38Name: "Planner",
    name: "Planner Daily Program & Task State Transitions",
    owningContext: "Planner",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 8 - Planner",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/program",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 10. dashboard
  // -------------------------------------------------------------------------
  {
    id: "CJ-LEARN-DASHBOARD",
    canonicalM38Name: "dashboard",
    name: "Learner Dashboard & Daily Plan Widgets",
    owningContext: "Read API / Operational Projections",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 4 - Read / projection decoupling",
    executableTestEntry: "e2e/login.spec.ts",
    routePath: "/",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 11. lesson content
  // -------------------------------------------------------------------------
  {
    id: "CJ-CONTENT-LESSON-READ",
    canonicalM38Name: "lesson content",
    name: "Curriculum Lesson Content & Workbook Card Reading",
    owningContext: "Content Delivery",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 6 - Publication & Content Delivery",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/notlar",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 12. practice question
  // -------------------------------------------------------------------------
  {
    id: "CJ-CONTENT-PRACTICE-QUESTION",
    canonicalM38Name: "practice question",
    name: "In-Lesson Practice Question & Worked Challenge Interaction",
    owningContext: "Content Delivery",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 6 - Publication & Content Delivery",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/notlar",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 13. start Assessment
  // -------------------------------------------------------------------------
  {
    id: "CJ-ASSESS-START",
    canonicalM38Name: "start Assessment",
    name: "Timed Assessment Attempt Initialization & Token Provisioning",
    owningContext: "Assessment",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 9 - Assessment",
    executableTestEntry: "src/test/final/journeys/assess.test.ts",
    routePath: "/v1/internal/assessment/attempts",
    verificationMode: "api_integration",
  },

  // -------------------------------------------------------------------------
  // 14. submit Assessment
  // -------------------------------------------------------------------------
  {
    id: "CJ-ASSESS-SUBMIT",
    canonicalM38Name: "submit Assessment",
    name: "Assessment Attempt Question Response Submission",
    owningContext: "Assessment",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 9 - Assessment",
    executableTestEntry: "src/test/final/journeys/assess.test.ts",
    routePath: "/v1/internal/assessment/attempts/{id}/submit",
    verificationMode: "api_integration",
  },

  // -------------------------------------------------------------------------
  // 15. grading
  // -------------------------------------------------------------------------
  {
    id: "CJ-ASSESS-GRADING",
    canonicalM38Name: "grading",
    name: "Automated Server-Side Assessment Grading Against Sealed Key",
    owningContext: "Assessment",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 9 - Assessment",
    executableTestEntry: "src/test/final/journeys/assess.test.ts",
    routePath: "/v1/internal/assessment/attempts/{id}/submit",
    verificationMode: "api_integration",
  },

  // -------------------------------------------------------------------------
  // 16. AI tutor
  // -------------------------------------------------------------------------
  {
    id: "CJ-AI-TUTOR",
    canonicalM38Name: "AI tutor",
    name: "AI Tutor Interactive Conversational Guidance",
    owningContext: "AI Platform",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 10 - AI boundary hardening",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/koc",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 17. AI-authorized tool mutation
  // -------------------------------------------------------------------------
  {
    id: "CJ-AI-TOOL-MUTATION",
    canonicalM38Name: "AI-authorized tool mutation",
    name: "AI-Authorized Transactional State Mutation via Scoped Tool",
    owningContext: "AI Platform",
    targetRuntime: "Node.js",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 10 - AI boundary hardening",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "W10-T tool gateway exists in services/ai-api/src/tools/, but SHIPPED_TOOL_DEFINITIONS is empty (D-W10-10) and no owner mutation " +
      "tool or tool HTTP route is registered; proposals refuse with TOOLS_DISABLED and ai-api chat remains advisory-only " +
      "(pinned in src/test/final/journeys/ai-tool.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 18. Social
  // -------------------------------------------------------------------------
  {
    id: "CJ-SOCIAL-FEED",
    canonicalM38Name: "Social",
    name: "Social Community Feed, Posts & Reactions",
    owningContext: "Social",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 11 - Node domain cleanup (Social / Notifications)",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/sosyal",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 19. Notification
  // -------------------------------------------------------------------------
  {
    id: "CJ-NOTIFICATION-DELIVERY",
    canonicalM38Name: "Notification",
    name: "User Notification Dispatch, Read Status & Delivery",
    owningContext: "Notifications",
    targetRuntime: "Node.js",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 11 - Node domain cleanup (Social / Notifications)",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "notifications-api, its platform-backbone consumer (NOTIFICATIONS_CONSUMER_ENABLED), and mock-channel delivery worker " +
      "(NOTIFICATIONS_DELIVERY_WORKER_ENABLED) exist locally and are off by default; no production delivery is active, " +
      "Social inbox remains in social-api (W11-OWN-1), notifications-api exposes /health/* and /v1/meta only with no user or read-status routes (D-W11-3), " +
      "and CRITICAL_JOURNEYS has no local-only status (pinned in src/test/final/journeys/notification.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 20. Game
  // -------------------------------------------------------------------------
  {
    id: "CJ-GAME-SESSION",
    canonicalM38Name: "Game",
    name: "Educational Mini-Game Play Session & Score Submission",
    owningContext: "Game Core",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 12 - Realtime Game (Go)",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/oyun",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 21. account suspension
  // -------------------------------------------------------------------------
  {
    id: "CJ-ACCOUNT-SUSPENSION",
    canonicalM38Name: "account suspension",
    name: "Account Standing Transition to Suspended",
    owningContext: "Account Lifecycle",
    targetRuntime: "Spring Boot",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 2 - Account Lifecycle",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "Account standing (active/suspended/pending_deletion/terminated) is enforced only inside Spring platform-account " +
      "(MaterializationEligibilityController GET only); Core middleware (src/lib/supabase/middleware.ts) and Node service-core " +
      "(auth-verifier.ts) do not enforce standing and still serve suspended principals, and no suspension HTTP endpoint exists (pinned in src/test/final/journeys/account.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 22. reactivation
  // -------------------------------------------------------------------------
  {
    id: "CJ-ACCOUNT-REACTIVATION",
    canonicalM38Name: "reactivation",
    name: "Suspended Account Reactivation Workflow",
    owningContext: "Account Lifecycle",
    targetRuntime: "Spring Boot",
    status: "FUTURE_CONTEXT_REQUIRED",
    cutoverGate: "Wave 2 - Account Lifecycle",
    executableTestEntry: null,
    routePath: null,
    verificationMode: "future_gate",
    blockerReason:
      "Suspended account reactivation HTTP endpoint does not exist in Spring platform-account (only materialization-eligibility GET exists), " +
      "and Core middleware / Node service-core do not enforce account standing (pinned in src/test/final/journeys/account.test.ts).",
  },

  // -------------------------------------------------------------------------
  // 23. deletion
  // -------------------------------------------------------------------------
  {
    id: "CJ-ACCOUNT-DELETION",
    canonicalM38Name: "deletion",
    name: "Permanent User Account Deletion Flow",
    owningContext: "Account Lifecycle",
    targetRuntime: "Spring Boot",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 2 - Account Lifecycle",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/ayarlar",
    verificationMode: "e2e_browser",
  },

  // -------------------------------------------------------------------------
  // 24. data export
  // -------------------------------------------------------------------------
  {
    id: "CJ-ACCOUNT-DATA-EXPORT",
    canonicalM38Name: "data export",
    name: "Full Learner Data Export JSON Download",
    owningContext: "Account Lifecycle",
    targetRuntime: "Node.js",
    status: "CURRENTLY_RUNNABLE",
    cutoverGate: "Wave 2 - Account Lifecycle",
    executableTestEntry: "e2e/migration-critical-journeys.spec.ts",
    routePath: "/ayarlar",
    verificationMode: "e2e_browser",
  },
]);

/**
 * Filter journeys by current implementation status.
 */
export function getRunnableJourneys(): readonly CriticalJourneyDescriptor[] {
  return CRITICAL_JOURNEYS.filter((j) => j.status === "CURRENTLY_RUNNABLE");
}

export function getFutureContextJourneys(): readonly CriticalJourneyDescriptor[] {
  return CRITICAL_JOURNEYS.filter((j) => j.status === "FUTURE_CONTEXT_REQUIRED");
}

export function getBrowserRunnableJourneys(): readonly CriticalJourneyDescriptor[] {
  return CRITICAL_JOURNEYS.filter(
    (j) => j.status === "CURRENTLY_RUNNABLE" && j.verificationMode === "e2e_browser",
  );
}

export function getApiIntegrationJourneys(): readonly CriticalJourneyDescriptor[] {
  return CRITICAL_JOURNEYS.filter((j) => j.verificationMode === "api_integration");
}

/**
 * Find journey by canonical ID.
 */
export function getJourneyById(id: string): CriticalJourneyDescriptor | undefined {
  return CRITICAL_JOURNEYS.find((j) => j.id === id);
}

/**
 * Find journey by canonical M38 name.
 */
export function getJourneyByCanonicalM38Name(
  name: CanonicalM38JourneyName,
): CriticalJourneyDescriptor | undefined {
  return CRITICAL_JOURNEYS.find((j) => j.canonicalM38Name === name);
}

/**
 * Get all journeys associated with a specific migration wave cutover gate.
 */
export function getJourneysByCutoverGate(wave: string): readonly CriticalJourneyDescriptor[] {
  return CRITICAL_JOURNEYS.filter((j) => j.cutoverGate.startsWith(wave));
}
