import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../..");

/**
 * Custom js-yaml schema supporting Docker Compose's `!override` sequence/mapping tag
 * so `docker-compose.final.yml` can safely override `read-api-db` host port 5440 (which
 * collides with `ai-db` 5440 in `docker-compose.services.yml`).
 */
const overrideSequenceTag = new yaml.Type("!override", {
  kind: "sequence",
  construct: (data) => data,
});
const overrideMappingTag = new yaml.Type("!override", {
  kind: "mapping",
  construct: (data) => data,
});
export const COMPOSE_YAML_SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  overrideSequenceTag,
  overrideMappingTag,
]);

/**
 * Dedicated Final Phase port block (43100–43119).
 * Collides with neither `docker-compose.services.yml` (3001–3011, 5433–5441),
 * nor mirror live-PG port `54371`, nor default Core `3000`.
 */
export const FINAL_PORT_BLOCK = Object.freeze({
  coreNext: 43100,
  identityStub: 43101,
  springPlatform: 43102,
  coreDb: 43110,
  eventBackboneDb: 43111,
  springDb: 43112,
  readApiDbOverride: 43114,
});

export const FINAL_DECLARED_PORTS = Object.freeze(Object.values(FINAL_PORT_BLOCK));

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * Validates that a URL (including `jdbc:postgresql://...`) targets loopback only.
 * Throws synchronously on non-loopback or malformed URLs.
 */
export function assertLoopbackUrl(rawUrl, label = "url") {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new Error(`FINAL_STACK_NON_LOOPBACK: ${label} is empty or missing`);
  }
  const trimmed = rawUrl.trim();
  const normalized = trimmed.startsWith("jdbc:") ? trimmed.slice("jdbc:".length) : trimmed;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`FINAL_STACK_NON_LOOPBACK: ${label} is not a valid URL (${trimmed})`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error(
      `FINAL_STACK_NON_LOOPBACK: ${label} must target a loopback host (127.0.0.1 / localhost / ::1), got "${parsed.hostname}"`,
    );
  }
  return trimmed;
}

export const LOCAL_SECRETS = Object.freeze({
  anonKey: "local-dev-only-stub-anon-key",
  serviceRoleToken: "local-dev-only-stub-service-role-token",
  cronSecret: "local-dev-only-final-cron-secret-0001",
  ownerUserId: "11111111-1111-4111-8111-111111111111",
  coreToAnalytics: "local-dev-only-core-to-analytics-placeholder",
  coreToExams: "local-dev-only-core-to-exams-placeholder",
  coreToPlanner: "local-dev-only-core-to-planner-placeholder",
  coreToProgress: "local-dev-only-core-to-progress-placeholder",
  coreToSettings: "local-dev-only-core-to-settings-placeholder",
  coreToAi: "local-dev-only-core-to-ai-placeholder",
  coreToContent: "local-dev-only-core-to-content-placeholder",
  coreToReadApi: "local-dev-only-core-to-read-api-placeholder",
  coreToPlatform: "local-dev-only-core-to-platform-placeholder",
  coreToGame: "local-dev-only-core-to-game-placeholder",
  aiToReadApi: "local-dev-only-ai-to-read-api-placeholder",
  aiToProgress: "local-dev-only-ai-to-progress-placeholder",
  aiToSettings: "local-dev-only-ai-to-settings-placeholder",
  readApiToPlatform: "local-dev-only-read-api-to-platform-placeholder",
  readApiToProgress: "local-dev-only-read-api-to-progress-placeholder",
  readApiToPlanner: "local-dev-only-read-api-to-planner-placeholder",
  readApiToExams: "local-dev-only-read-api-to-exams-placeholder",
  readApiToAnalytics: "local-dev-only-read-api-to-analytics-placeholder",
  plannerToSettings: "local-dev-only-planner-to-settings-placeholder",
  gameToContent: "local-dev-only-game-to-content-placeholder",
  contentToPlatform: "local-dev-only-content-to-platform-placeholder",
  platformLearningToProgress: "local-dev-only-platform-learning-to-progress-placeholder",
  platformPlannerToPlanner: "local-dev-only-platform-planner-to-planner-placeholder",
  platformAssessmentToExams: "local-dev-only-platform-assessment-to-exams-placeholder",
});

export const SPRING_CONTEXT_ROLES = Object.freeze([
  { role: "kpss_account_lifecycle_app", password: "kpss_final_account_app_pw", schema: "account_lifecycle" },
  { role: "kpss_account_lifecycle_backfill", password: "kpss_final_account_bf_pw", schema: "account_lifecycle" },
  { role: "kpss_curriculum_registry_app", password: "kpss_final_curriculum_app_pw", schema: "curriculum_registry" },
  { role: "kpss_exam_catalog_app", password: "kpss_final_examcat_app_pw", schema: "exam_catalog" },
  { role: "kpss_preparation_app", password: "kpss_final_prep_app_pw", schema: "preparation" },
  { role: "kpss_knowledge_engine_app", password: "kpss_final_ke_app_pw", schema: "knowledge_engine" },
  { role: "kpss_knowledge_engine_backfill", password: "kpss_final_ke_bf_pw", schema: "knowledge_engine" },
  { role: "kpss_question_bank_app", password: "kpss_final_qb_app_pw", schema: "question_bank" },
  { role: "kpss_question_bank_secure", password: "kpss_final_qb_sec_pw", schema: "question_bank" },
  { role: "kpss_learning_app", password: "kpss_final_learning_app_pw", schema: "learning" },
  { role: "kpss_learning_backfill", password: "kpss_final_learning_bf_pw", schema: "learning" },
  { role: "kpss_planner_app", password: "kpss_final_planner_app_pw", schema: "planner" },
  { role: "kpss_planner_backfill", password: "kpss_final_planner_bf_pw", schema: "planner" },
  { role: "kpss_assessment_app", password: "kpss_final_assess_app_pw", schema: "assessment" },
  { role: "kpss_assessment_backfill", password: "kpss_final_assess_bf_pw", schema: "assessment" },
  { role: "kpss_assessment_grader", password: "kpss_final_assess_grader_pw", schema: "assessment" },
]);

export function parseComposeFile(relPath) {
  const fullPath = path.join(REPO_ROOT, relPath);
  const raw = fs.readFileSync(fullPath, "utf8");
  return yaml.load(raw, { schema: COMPOSE_YAML_SCHEMA });
}

export function extractHostPort(portEntry) {
  if (typeof portEntry === "number") return portEntry;
  if (typeof portEntry === "string") {
    const parts = portEntry.split(":");
    // e.g. "5433:5432" -> 5433, "127.0.0.1:43110:5432" -> 43110
    if (parts.length === 2) return Number.parseInt(parts[0], 10);
    if (parts.length === 3) return Number.parseInt(parts[1], 10);
  }
  if (portEntry && typeof portEntry === "object" && "published" in portEntry) {
    return Number(portEntry.published);
  }
  return null;
}

/**
 * Builds the complete Final Phase local stack topology from `docker-compose.services.yml`,
 * `docker-compose.final.yml`, and the host-process definitions.
 *
 * @param {Record<string, string | undefined>} [envOverrides]
 */
export function buildStackTopology(envOverrides = /** @type {Record<string, string | undefined>} */ (process.env)) {
  const baseCompose = parseComposeFile("docker-compose.services.yml");
  const finalCompose = parseComposeFile("docker-compose.final.yml");

  const baseServiceNames = Object.keys(baseCompose?.services ?? {});
  const finalServiceNames = Object.keys(finalCompose?.services ?? {});
  const overrideOnlyServices = finalServiceNames.filter((name) => !baseServiceNames.includes(name));

  const stubUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_SUPABASE_URL ?? `http://127.0.0.1:${FINAL_PORT_BLOCK.identityStub}`,
    "identity-stub URL",
  );
  const coreUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_CORE_URL ?? `http://127.0.0.1:${FINAL_PORT_BLOCK.coreNext}`,
    "core-next URL",
  );
  const springUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_SPRING_URL ?? `http://127.0.0.1:${FINAL_PORT_BLOCK.springPlatform}`,
    "spring-platform URL",
  );

  const coreDbUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_CORE_DB_URL ??
      `postgresql://postgres:kpss_final_core_password@127.0.0.1:${FINAL_PORT_BLOCK.coreDb}/kpss_core_db`,
    "core-db URL",
  );
  const eventBackboneDbUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_EVENT_BACKBONE_DB_URL ??
      `postgresql://kpss_backbone_user:kpss_backbone_password@127.0.0.1:${FINAL_PORT_BLOCK.eventBackboneDb}/kpss_event_backbone`,
    "event-backbone-db URL",
  );
  const platformBackboneDbUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_PLATFORM_BACKBONE_DB_URL ??
      `postgresql://kpss_backbone_user:kpss_backbone_password@127.0.0.1:${FINAL_PORT_BLOCK.eventBackboneDb}/kpss_platform_backbone`,
    "platform-backbone-db URL",
  );
  const springDbUrl = assertLoopbackUrl(
    envOverrides.KPSS_FINAL_SPRING_DB_URL ??
      `postgresql://kpss:kpss_spring_password@127.0.0.1:${FINAL_PORT_BLOCK.springDb}/kpss_platform`,
    "spring-db URL",
  );

  const databases = [
    {
      id: "core-db",
      dbName: "kpss_core_db",
      hostPort: FINAL_PORT_BLOCK.coreDb,
      composeService: "core-db",
      source: "override",
      envVar: "DATABASE_URL",
      url: coreDbUrl,
    },
    {
      id: "planner-db",
      dbName: "kpss_planner_db",
      hostPort: 5437,
      composeService: "planner-db",
      source: "compose",
      envVar: "PLANNER_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_planner_user:kpss_planner_password@127.0.0.1:5437/kpss_planner_db", "planner-db"),
    },
    {
      id: "progress-db",
      dbName: "kpss_progress_db",
      hostPort: 5435,
      composeService: "progress-db",
      source: "compose",
      envVar: "PROGRESS_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_progress_user:kpss_progress_password@127.0.0.1:5435/kpss_progress_db", "progress-db"),
    },
    {
      id: "analytics-db",
      dbName: "kpss_analytics_db",
      hostPort: 5439,
      composeService: "analytics-db",
      source: "compose",
      envVar: "ANALYTICS_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_analytics_user:kpss_analytics_password@127.0.0.1:5439/kpss_analytics_db", "analytics-db"),
    },
    {
      id: "settings-db",
      dbName: "kpss_settings_db",
      hostPort: 5438,
      composeService: "settings-db",
      source: "compose",
      envVar: "SETTINGS_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_settings_user:kpss_settings_password@127.0.0.1:5438/kpss_settings_db", "settings-db"),
    },
    {
      id: "exams-db",
      dbName: "kpss_exams_db",
      hostPort: 5436,
      composeService: "exams-db",
      source: "compose",
      envVar: "EXAMS_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_exams_user:kpss_exams_password@127.0.0.1:5436/kpss_exams_db", "exams-db"),
    },
    {
      id: "social-db",
      dbName: "kpss_social_db",
      hostPort: 5434,
      composeService: "social-db",
      source: "compose",
      envVar: "SOCIAL_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_social_user:kpss_social_password@127.0.0.1:5434/kpss_social_db", "social-db"),
    },
    {
      id: "game-db",
      dbName: "kpss_game_db",
      hostPort: 5433,
      composeService: "game-db",
      source: "compose",
      envVar: "GAME_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_game_user:kpss_game_password@127.0.0.1:5433/kpss_game_db", "game-db"),
    },
    {
      id: "ai-db",
      dbName: "kpss_ai_db",
      hostPort: 5440,
      composeService: "ai-db",
      source: "compose",
      envVar: "AI_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_ai_user:kpss_ai_password@127.0.0.1:5440/kpss_ai_db", "ai-db"),
    },
    {
      id: "read-api-db",
      dbName: "kpss_read_api_db",
      hostPort: FINAL_PORT_BLOCK.readApiDbOverride,
      composeService: "read-api-db",
      source: "compose",
      envVar: "READ_API_DATABASE_URL",
      url: assertLoopbackUrl(
        `postgresql://kpss_read_api_user:kpss_read_api_password@127.0.0.1:${FINAL_PORT_BLOCK.readApiDbOverride}/kpss_read_api_db`,
        "read-api-db",
      ),
    },
    {
      id: "notifications-db",
      dbName: "kpss_notifications_db",
      hostPort: 5441,
      composeService: "notifications-db",
      source: "compose",
      envVar: "NOTIFICATIONS_DATABASE_URL",
      url: assertLoopbackUrl("postgresql://kpss_notifications_user:kpss_notifications_password@127.0.0.1:5441/kpss_notifications_db", "notifications-db"),
    },
    {
      id: "event-backbone-db",
      dbName: "kpss_event_backbone",
      hostPort: FINAL_PORT_BLOCK.eventBackboneDb,
      composeService: "event-backbone-db",
      source: "override",
      envVar: "EVENT_BACKBONE_DATABASE_URL",
      url: eventBackboneDbUrl,
    },
    {
      id: "platform-backbone-db",
      dbName: "kpss_platform_backbone",
      hostPort: FINAL_PORT_BLOCK.eventBackboneDb,
      composeService: "event-backbone-db",
      source: "override",
      envVar: "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
      url: platformBackboneDbUrl,
    },
    {
      id: "spring-db",
      dbName: "kpss_platform",
      hostPort: FINAL_PORT_BLOCK.springDb,
      composeService: "spring-db",
      source: "override",
      envVar: "KPSS_PLATFORM_DB_URL",
      url: springDbUrl,
    },
  ];

  const dbById = Object.fromEntries(databases.map((d) => [d.id, d]));

  const apiUrls = {
    game: assertLoopbackUrl(envOverrides.GAME_API_BASE_URL ?? "http://127.0.0.1:3001", "game-api URL"),
    ai: assertLoopbackUrl(envOverrides.AI_API_BASE_URL ?? "http://127.0.0.1:3002", "ai-api URL"),
    social: assertLoopbackUrl(envOverrides.SOCIAL_API_BASE_URL ?? "http://127.0.0.1:3003", "social-api URL"),
    content: assertLoopbackUrl(envOverrides.CONTENT_API_BASE_URL ?? "http://127.0.0.1:3004", "content-api URL"),
    progress: assertLoopbackUrl(envOverrides.PROGRESS_API_BASE_URL ?? "http://127.0.0.1:3005", "progress-api URL"),
    analytics: assertLoopbackUrl(envOverrides.ANALYTICS_API_BASE_URL ?? "http://127.0.0.1:3006", "analytics-api URL"),
    exams: assertLoopbackUrl(envOverrides.EXAMS_API_BASE_URL ?? "http://127.0.0.1:3007", "exams-api URL"),
    settings: assertLoopbackUrl(envOverrides.SETTINGS_API_BASE_URL ?? "http://127.0.0.1:3008", "settings-api URL"),
    planner: assertLoopbackUrl(envOverrides.PLANNER_API_BASE_URL ?? "http://127.0.0.1:3009", "planner-api URL"),
    readApi: assertLoopbackUrl(envOverrides.READ_API_BASE_URL ?? "http://127.0.0.1:3010", "read-api URL"),
    notifications: assertLoopbackUrl(envOverrides.NOTIFICATIONS_API_BASE_URL ?? "http://127.0.0.1:3011", "notifications-api URL"),
    spring: springUrl,
    stub: stubUrl,
    core: coreUrl,
  };

  const composeServices = baseServiceNames.map((name) => {
    const def = baseCompose.services[name];
    const overrideDef = finalCompose?.services?.[name];
    const ports = (overrideDef?.ports ?? def?.ports ?? []).map(extractHostPort).filter((p) => p !== null);
    const extraEnv = {};
    if (name === "read-api-worker") {
      extraEnv.EVENT_BACKBONE_DATABASE_URL = dbById["event-backbone-db"].url;
      extraEnv.KPSS_PLATFORM_API_BASE_URL = springUrl;
    }
    if (name === "game-api") {
      extraEnv.CONTENT_API_BASE_URL = apiUrls.content;
    }
    return {
      name,
      source: "compose",
      ports,
      healthUrl: ports[0] && name.endsWith("-api")
        ? `http://127.0.0.1:${ports[0]}/health/ready`
        : name === "read-api-server"
          ? "http://127.0.0.1:3010/health/ready"
          : null,
      env: extraEnv,
    };
  });

  const overrideServices = overrideOnlyServices.map((name) => {
    const def = finalCompose.services[name];
    const ports = (def?.ports ?? []).map(extractHostPort).filter((p) => p !== null);
    return {
      name,
      source: "override",
      ports,
      env: {},
    };
  });

  const relays = [
    {
      name: "analytics-relay",
      workspace: "@kpss/analytics-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/analytics-api"],
      env: {
        NODE_ENV: "development",
        ANALYTICS_DATABASE_URL: dbById["analytics-db"].url,
        EVENT_BACKBONE_DATABASE_URL: dbById["event-backbone-db"].url,
      },
    },
    {
      name: "exams-relay",
      workspace: "@kpss/exams-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/exams-api"],
      env: {
        NODE_ENV: "development",
        EXAMS_DATABASE_URL: dbById["exams-db"].url,
        EVENT_BACKBONE_DATABASE_URL: dbById["event-backbone-db"].url,
      },
    },
    {
      name: "game-relay",
      workspace: "@kpss/game-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/game-api"],
      env: {
        NODE_ENV: "development",
        GAME_DATABASE_URL: dbById["game-db"].url,
        GAME_PLATFORM_RELAY_ENABLED: "1",
        PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbById["platform-backbone-db"].url,
      },
    },
    {
      name: "planner-relay",
      workspace: "@kpss/planner-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/planner-api"],
      env: {
        NODE_ENV: "development",
        PLANNER_DATABASE_URL: dbById["planner-db"].url,
        EVENT_BACKBONE_DATABASE_URL: dbById["event-backbone-db"].url,
        PLANNER_PLATFORM_RELAY_ENABLED: "true",
        PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbById["platform-backbone-db"].url,
      },
    },
    {
      name: "progress-relay",
      workspace: "@kpss/progress-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/progress-api"],
      env: {
        NODE_ENV: "development",
        PROGRESS_DATABASE_URL: dbById["progress-db"].url,
        EVENT_BACKBONE_DATABASE_URL: dbById["event-backbone-db"].url,
        PROGRESS_PLATFORM_RELAY_ENABLED: "true",
        PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbById["platform-backbone-db"].url,
      },
    },
    {
      name: "social-relay",
      workspace: "@kpss/social-api",
      script: "relay",
      command: ["npm", "run", "relay", "-w", "@kpss/social-api"],
      env: {
        NODE_ENV: "development",
        SOCIAL_DATABASE_URL: dbById["social-db"].url,
        SOCIAL_PLATFORM_RELAY_ENABLED: "1",
        PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbById["platform-backbone-db"].url,
      },
    },
  ];

  const notificationsWorker = {
    name: "notifications-worker",
    workspace: "@kpss/notifications-api",
    script: "worker",
    command: ["npm", "run", "worker", "-w", "@kpss/notifications-api"],
    env: {
      NODE_ENV: "development",
      NOTIFICATIONS_DATABASE_URL: dbById["notifications-db"].url,
      NOTIFICATIONS_DELIVERY_WORKER_ENABLED: "1",
      NOTIFICATIONS_CHANNELS: "mock-email,mock-push",
    },
  };

  const workers = [
    notificationsWorker,
    {
      name: "notifications-consumer",
      workspace: "@kpss/notifications-api",
      script: "consume",
      command: ["npm", "run", "consume", "-w", "@kpss/notifications-api"],
      env: {
        NODE_ENV: "development",
        NOTIFICATIONS_DATABASE_URL: dbById["notifications-db"].url,
        NOTIFICATIONS_CONSUMER_ENABLED: "1",
        PLATFORM_EVENT_BACKBONE_DATABASE_URL: dbById["platform-backbone-db"].url,
      },
    },
  ];

  const springJdbcUrl = assertLoopbackUrl(
    `jdbc:postgresql://127.0.0.1:${FINAL_PORT_BLOCK.springDb}/kpss_platform`,
    "spring jdbc url",
  );
  const springBackboneJdbcUrl = assertLoopbackUrl(
    `jdbc:postgresql://127.0.0.1:${FINAL_PORT_BLOCK.eventBackboneDb}/kpss_platform_backbone`,
    "spring backbone jdbc url",
  );

  const springCallers = {
    core: LOCAL_SECRETS.coreToPlatform,
    "read-api": LOCAL_SECRETS.readApiToPlatform,
    "content-api": LOCAL_SECRETS.contentToPlatform,
  };

  const rolePassword = (roleName) =>
    SPRING_CONTEXT_ROLES.find((r) => r.role === roleName)?.password ?? "";

  const spring = {
    name: "spring-platform-app",
    port: FINAL_PORT_BLOCK.springPlatform,
    healthUrl: `${springUrl}/health/ready`,
    liveUrl: `${springUrl}/health/live`,
    env: {
      KPSS_PLATFORM_PORT: String(FINAL_PORT_BLOCK.springPlatform),
      KPSS_PLATFORM_ENV: "local",
      KPSS_PLATFORM_DB_URL: springJdbcUrl,
      KPSS_PLATFORM_DB_USER: "kpss",
      KPSS_PLATFORM_DB_PASSWORD: "kpss_spring_password",
      KPSS_PLATFORM_BACKBONE_JDBC_URL: springBackboneJdbcUrl,
      KPSS_PLATFORM_BACKBONE_USERNAME: "kpss_backbone_user",
      KPSS_PLATFORM_BACKBONE_PASSWORD: "kpss_backbone_password",
      KPSS_PLATFORM_JWKS_URI: `${stubUrl}/auth/v1/.well-known/jwks.json`,
      KPSS_PLATFORM_JWT_ISSUER: `${stubUrl}/auth/v1`,
      KPSS_PLATFORM_JWT_AUDIENCE: "authenticated",
      KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON: JSON.stringify(springCallers),
      KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_ACCOUNT_DATASOURCE_USERNAME: "kpss_account_lifecycle_app",
      KPSS_PLATFORM_ACCOUNT_DATASOURCE_PASSWORD: rolePassword("kpss_account_lifecycle_app"),
      KPSS_PLATFORM_CURRICULUM_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_CURRICULUM_DATASOURCE_USERNAME: "kpss_curriculum_registry_app",
      KPSS_PLATFORM_CURRICULUM_DATASOURCE_PASSWORD: rolePassword("kpss_curriculum_registry_app"),
      KPSS_PLATFORM_EXAMCATALOG_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_EXAMCATALOG_DATASOURCE_USERNAME: "kpss_exam_catalog_app",
      KPSS_PLATFORM_EXAMCATALOG_DATASOURCE_PASSWORD: rolePassword("kpss_exam_catalog_app"),
      KPSS_PLATFORM_PREPARATION_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_PREPARATION_DATASOURCE_USERNAME: "kpss_preparation_app",
      KPSS_PLATFORM_PREPARATION_DATASOURCE_PASSWORD: rolePassword("kpss_preparation_app"),
      KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_USERNAME: "kpss_knowledge_engine_app",
      KPSS_PLATFORM_KNOWLEDGEENGINE_DATASOURCE_PASSWORD: rolePassword("kpss_knowledge_engine_app"),
      KPSS_PLATFORM_QUESTIONBANK_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_QUESTIONBANK_DATASOURCE_USERNAME: "kpss_question_bank_app",
      KPSS_PLATFORM_QUESTIONBANK_DATASOURCE_PASSWORD: rolePassword("kpss_question_bank_app"),
      KPSS_PLATFORM_LEARNING_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_LEARNING_DATASOURCE_USERNAME: "kpss_learning_app",
      KPSS_PLATFORM_LEARNING_DATASOURCE_PASSWORD: rolePassword("kpss_learning_app"),
      KPSS_PLATFORM_LEARNING_BASELINE_BASE_URL: apiUrls.progress,
      KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL: LOCAL_SECRETS.platformLearningToProgress,
      KPSS_PLATFORM_PLANNER_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_PLANNER_DATASOURCE_USERNAME: "kpss_planner_app",
      KPSS_PLATFORM_PLANNER_DATASOURCE_PASSWORD: rolePassword("kpss_planner_app"),
      KPSS_PLATFORM_PLANNER_BASELINE_BASE_URL: apiUrls.planner,
      KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL: LOCAL_SECRETS.platformPlannerToPlanner,
      KPSS_PLATFORM_ASSESSMENT_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_ASSESSMENT_DATASOURCE_USERNAME: "kpss_assessment_app",
      KPSS_PLATFORM_ASSESSMENT_DATASOURCE_PASSWORD: rolePassword("kpss_assessment_app"),
      KPSS_PLATFORM_ASSESSMENT_GRADING_DATASOURCE_JDBC_URL: springJdbcUrl,
      KPSS_PLATFORM_ASSESSMENT_GRADING_DATASOURCE_USERNAME: "kpss_assessment_grader",
      KPSS_PLATFORM_ASSESSMENT_GRADING_DATASOURCE_PASSWORD: rolePassword("kpss_assessment_grader"),
      KPSS_PLATFORM_ASSESSMENT_BASELINE_BASE_URL: apiUrls.exams,
      KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL: LOCAL_SECRETS.platformAssessmentToExams,
      KPSS_PLATFORM_ASSESSMENT_ATTEMPT_ROUTES_ENABLED: "true",
      KPSS_PLATFORM_ASSESSMENT_RESULTS_ROUTE_ENABLED: "true",
    },
  };

  const stub = {
    name: "identity-stub",
    port: FINAL_PORT_BLOCK.identityStub,
    baseUrl: stubUrl,
    jwksUrl: `${stubUrl}/auth/v1/.well-known/jwks.json`,
    issuer: `${stubUrl}/auth/v1`,
    command: ["npx", "tsx", "scripts/final/identity-stub.ts"],
    env: {
      KPSS_FINAL_LOCAL: "1",
      KPSS_FINAL_STUB_HOST: "127.0.0.1",
      KPSS_FINAL_STUB_PORT: String(FINAL_PORT_BLOCK.identityStub),
      KPSS_FINAL_CORE_DB_URL: coreDbUrl,
      KPSS_FINAL_STUB_ANON_KEY: LOCAL_SECRETS.anonKey,
      KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN: LOCAL_SECRETS.serviceRoleToken,
    },
  };

  const core = {
    name: "core-next",
    port: FINAL_PORT_BLOCK.coreNext,
    baseUrl: coreUrl,
    healthUrl: `${coreUrl}/giris`,
    command: ["npx", "next", "start", "-H", "127.0.0.1", "-p", String(FINAL_PORT_BLOCK.coreNext)],
    env: {
      NODE_ENV: "production",
      PORT: String(FINAL_PORT_BLOCK.coreNext),
      NEXT_PUBLIC_SUPABASE_URL: stubUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: LOCAL_SECRETS.anonKey,
      NEXT_PUBLIC_SITE_URL: coreUrl,
      NEXT_PUBLIC_MAPTILER_API_KEY: "",
      SUPABASE_SERVICE_ROLE: LOCAL_SECRETS.serviceRoleToken,
      DATABASE_URL: coreDbUrl,
      CRON_SECRET: LOCAL_SECRETS.cronSecret,
      OWNER_USER_ID: LOCAL_SECRETS.ownerUserId,
      GAME_API_BASE_URL: apiUrls.game,
      GAME_SERVICE_SECRET: LOCAL_SECRETS.coreToGame,
      AI_API_BASE_URL: apiUrls.ai,
      AI_SERVICE_SECRET: LOCAL_SECRETS.coreToAi,
      AI_COACH_ORCHESTRATION_IN_AI_API: "1",
      SELECTED_PREPARATION_ADAPTER: "on",
      SOCIAL_API_BASE_URL: apiUrls.social,
      CONTENT_API_BASE_URL: apiUrls.content,
      CONTENT_SERVICE_SECRET: LOCAL_SECRETS.coreToContent,
      PROGRESS_API_BASE_URL: apiUrls.progress,
      PROGRESS_SERVICE_SECRET: LOCAL_SECRETS.coreToProgress,
      ANALYTICS_API_BASE_URL: apiUrls.analytics,
      ANALYTICS_SERVICE_SECRET: LOCAL_SECRETS.coreToAnalytics,
      EXAMS_API_BASE_URL: apiUrls.exams,
      EXAMS_SERVICE_SECRET: LOCAL_SECRETS.coreToExams,
      SETTINGS_API_BASE_URL: apiUrls.settings,
      SETTINGS_SERVICE_SECRET: LOCAL_SECRETS.coreToSettings,
      PLANNER_API_BASE_URL: apiUrls.planner,
      PLANNER_SERVICE_SECRET: LOCAL_SECRETS.coreToPlanner,
      READ_API_BASE_URL: apiUrls.readApi,
      READ_API_SERVICE_SECRET: LOCAL_SECRETS.coreToReadApi,
      SPRING_PLATFORM_BASE_URL: springUrl,
      SPRING_PLATFORM_CORE_SERVICE_SECRET: LOCAL_SECRETS.coreToPlatform,
      // Backwards-compat aliases
      KPSS_PLATFORM_API_BASE_URL: springUrl,
      KPSS_PLATFORM_SERVICE_SECRET: LOCAL_SECRETS.coreToPlatform,
    },
  };

  // Validate every URL present anywhere in env objects
  for (const item of [...relays, ...workers, spring, stub, core]) {
    for (const [key, val] of Object.entries(item.env)) {
      if (typeof val === "string" && /^(https?|postgresql?|jdbc:postgresql):\/\//i.test(val)) {
        assertLoopbackUrl(val, `${item.name}.env.${key}`);
      }
    }
  }

  return {
    portBlock: FINAL_PORT_BLOCK,
    declaredPorts: FINAL_DECLARED_PORTS,
    apiUrls,
    databases,
    composeServices,
    overrideServices,
    relays,
    notificationsWorker,
    workers,
    spring,
    stub,
    core,
    processes: [
      ...composeServices.map((s) => ({ kind: "compose", ...s })),
      ...overrideServices.map((s) => ({ kind: "override", ...s })),
      ...relays.map((r) => ({ kind: "relay", ...r })),
      ...workers.map((w) => ({
        kind: w.name === "notifications-worker" ? "notifications-worker" : "worker",
        ...w,
      })),
      { kind: "spring", ...spring },
      { kind: "stub", ...stub },
      { kind: "core", ...core },
    ],
  };
}
