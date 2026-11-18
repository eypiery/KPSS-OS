/**
 * @fileoverview E1 SERVICE TEST TOPOLOGY — deterministic runner for one extracted
 * service's repo-native schema migration.
 *
 * `services/<svc>-api/src/db/migrate.ts` only auto-runs when invoked as the
 * process entrypoint, and its "invoked directly" heuristic is not reliable across
 * platforms (`import.meta.url.endsWith(process.argv[1])` misses on Windows). The
 * G3 critical-journey gate and the local topology proof both need every migration
 * to run regardless of platform, so this wrapper imports the service's exported
 * `migrate<Svc>Db()` and calls it explicitly.
 *
 * Each `migrate<Svc>Db()` reads ONLY its own `<SVC>_DATABASE_URL ??
 * TEST_<SVC>_DATABASE_URL` and throws with zero fallback to the Core database.
 *
 *   npx tsx scripts/migrate-service-db.ts <planner|progress|analytics|exams|settings|social|ai|game|notifications>
 */

type MigrateModule = Record<string, unknown>;

const RUNNERS: Record<string, () => Promise<MigrateModule>> = {
  planner: () => import("../services/planner-api/src/db/migrate"),
  progress: () => import("../services/progress-api/src/db/migrate"),
  analytics: () => import("../services/analytics-api/src/db/migrate"),
  exams: () => import("../services/exams-api/src/db/migrate"),
  settings: () => import("../services/settings-api/src/db/migrate"),
  social: () => import("../services/social-api/src/db/migrate"),
  ai: () => import("../services/ai-api/src/db/migrate"),
  game: () => import("../services/game-api/src/db/migrate"),
  notifications: () => import("../services/notifications-api/src/db/migrate"),
};

const FN: Record<string, string> = {
  planner: "migratePlannerDb",
  progress: "migrateProgressDb",
  analytics: "migrateAnalyticsDb",
  exams: "migrateExamsDb",
  settings: "migrateSettingsDb",
  social: "migrateSocialDb",
  ai: "migrateAiDb",
  game: "migrateGameDb",
  notifications: "migrateNotificationsDb",
};

async function main(): Promise<void> {
  const svc = process.argv[2];
  if (!svc || !(svc in RUNNERS)) {
    throw new Error(
      `migrate-service-db: unknown service "${svc ?? ""}" — expected one of ${Object.keys(RUNNERS).join(", ")}`,
    );
  }
  const mod = await RUNNERS[svc]();
  const fn = mod[FN[svc]];
  if (typeof fn !== "function") {
    throw new Error(`migrate-service-db: ${FN[svc]} is not exported by the ${svc} migrate module`);
  }
  await (fn as () => Promise<void>)();
  process.stdout.write(`[migrate-service-db] ${svc}: schema applied.\n`);
}

main().catch((err) => {
  process.stderr.write(`[migrate-service-db] FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
