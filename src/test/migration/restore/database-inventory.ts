/**
 * @fileoverview Inventory of all current logical databases across KPSS-OS (§M6 / W0-G6).
 *
 * Requirements:
 * 1. Safely inventories all 9 logical databases across Core and extracted services.
 * 2. Documents owning services, environment variable bindings, critical tables, and ports.
 * 3. NEVER hardcodes or exposes credentials.
 */

import type { LogicalDatabaseDescriptor } from "./types";

export const CURRENT_LOGICAL_DATABASES: readonly LogicalDatabaseDescriptor[] = Object.freeze([
  {
    id: "core-db",
    displayName: "Core Application Database (Supabase PostgreSQL)",
    owningService: "Core Next.js",
    productionEnvVar: "DATABASE_URL",
    testEnvVar: "TEST_DATABASE_URL",
    isExtractedService: false,
    defaultPort: 5432,
    criticalTables: [
      "profiles",
      "user_settings",
      "subjects",
      "topics",
      "user_topic_progress",
      "study_sessions",
      "sr_items",
      "sr_reviews",
      "wrong_answers",
      "program_days",
      "tasks",
      "exams",
      "exam_subject_results",
      "exam_topic_results",
      "workbook_cards",
    ],
    targetCutoverWave: "Wave 13 - Legacy retirement",
  },
  {
    id: "planner-db",
    displayName: "Planner Service Database",
    owningService: "services/planner-api",
    productionEnvVar: "PLANNER_DATABASE_URL",
    testEnvVar: "TEST_PLANNER_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55312,
    criticalTables: ["program_days", "tasks"],
    targetCutoverWave: "Wave 8 - Planner",
  },
  {
    id: "progress-db",
    displayName: "Progress & Learning Service Database",
    owningService: "services/progress-api",
    productionEnvVar: "PROGRESS_DATABASE_URL",
    testEnvVar: "TEST_PROGRESS_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55310,
    criticalTables: [
      "study_sessions",
      "user_topic_progress",
      "sr_items",
      "sr_reviews",
      "wrong_answers",
    ],
    targetCutoverWave: "Wave 7 - Learning",
  },
  {
    id: "analytics-db",
    displayName: "Analytics & Projections Database",
    owningService: "services/analytics-api",
    productionEnvVar: "ANALYTICS_DATABASE_URL",
    testEnvVar: "TEST_ANALYTICS_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55306,
    criticalTables: ["insights"],
    targetCutoverWave: "Wave 4 - Read / projection decoupling",
  },
  {
    id: "settings-db",
    displayName: "User Preferences & Settings Database",
    owningService: "services/settings-api",
    productionEnvVar: "SETTINGS_DATABASE_URL",
    testEnvVar: "TEST_SETTINGS_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55308,
    criticalTables: ["settings"],
    targetCutoverWave: "Wave 2 - Account Lifecycle",
  },
  {
    id: "exams-db",
    displayName: "Practice Exams & Results Database",
    owningService: "services/exams-api",
    productionEnvVar: "EXAMS_DATABASE_URL",
    testEnvVar: "TEST_EXAMS_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55314,
    criticalTables: ["exams", "exam_subject_results", "exam_topic_results"],
    targetCutoverWave: "Wave 9 - Assessment",
  },
  {
    id: "social-db",
    displayName: "Social Community Database",
    owningService: "services/social-api",
    productionEnvVar: "SOCIAL_DATABASE_URL",
    testEnvVar: "TEST_SOCIAL_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55316,
    criticalTables: [
      "social_profiles",
      "social_follows",
      "social_blocks",
      "social_posts",
      "social_post_comments",
      "social_post_likes",
      "social_post_bookmarks",
      "social_notifications",
      "social_reports",
    ],
    targetCutoverWave: "Wave 11 - Node domain cleanup (Social / Notifications)",
  },
  {
    id: "game-db",
    displayName: "Game Core Database",
    owningService: "services/game-api",
    productionEnvVar: "GAME_DATABASE_URL",
    testEnvVar: "TEST_GAME_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55318,
    criticalTables: ["game_sessions", "game_answers", "game_results"],
    targetCutoverWave: "Wave 12 - Realtime Game (Go)",
  },
  {
    id: "ai-db",
    displayName: "AI Platform & Coach Database",
    owningService: "services/ai-api",
    productionEnvVar: "AI_DATABASE_URL",
    testEnvVar: "TEST_AI_DATABASE_URL",
    isExtractedService: true,
    defaultPort: 55320,
    criticalTables: [
      "ai_coach_threads",
      "ai_coach_messages",
      "ai_coach_usage",
      "ai_coach_rate_limits",
    ],
    targetCutoverWave: "Wave 10 - AI boundary hardening",
  },
]);

/**
 * Find logical database by unique ID.
 */
export function getLogicalDatabaseById(id: string): LogicalDatabaseDescriptor | undefined {
  return CURRENT_LOGICAL_DATABASES.find((db) => db.id === id);
}
