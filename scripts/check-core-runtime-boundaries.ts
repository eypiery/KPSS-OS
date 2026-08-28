import fs from "node:fs";
import path from "node:path";

// ============================================================================
// MACHINE-READABLE ARCHITECTURE INVENTORY & DEFINITIONS
// ============================================================================

export interface ClosedTable {
  drizzle: string;
  sql: string;
}

export type DomainCutoverStatus = "SEALED" | "PARTIAL_RESIDUAL_GAP" | "ACTIVE_CORE_RESIDENT";

export interface DomainDefinition {
  label: string;
  status: DomainCutoverStatus;
  tables: ClosedTable[];
  serviceDir?: string;
  serviceDbPrefix?: string;
  clientPath?: string;
  serviceSecretEnvVars?: string[];
  servicePort?: string;
  knownActiveCoreFiles?: string[];
}

export type CoreTableClassification = "ACTIVE_RESIDUAL" | "LEGACY" | "FUTURE_EXTRACTION_CANDIDATE" | "LEGACY_PHYSICAL_COMPATIBILITY";

export interface ResidualCoreTable {
  classification: CoreTableClassification;
  removable?: boolean;
  notes: string;
}

export interface AllowedLegacyFile {
  path: string;
  domains: string[];
  reason: string;
}

/**
 * Domain definitions categorized honestly by actual runtime call graph.
 */
export const domainDefinitions: Record<string, DomainDefinition> = {
  planner: {
    label: "Planner",
    status: "SEALED",
    tables: [
      { drizzle: "programDays", sql: "program_days" },
      { drizzle: "tasks", sql: "tasks" },
    ],
    serviceDir: "services/planner-api/src",
    serviceDbPrefix: "PLANNER",
    clientPath: "src/lib/api-edge/planner-client.ts",
    serviceSecretEnvVars: ["PLANNER_SERVICE_SECRET"],
    servicePort: "3009",
    knownActiveCoreFiles: [],
  },
  settings: {
    label: "Settings",
    status: "SEALED",
    tables: [{ drizzle: "settings", sql: "settings" }],
    serviceDir: "services/settings-api/src",
    serviceDbPrefix: "SETTINGS",
    clientPath: "src/lib/api-edge/settings-client.ts",
    serviceSecretEnvVars: ["SETTINGS_SERVICE_SECRET"],
    servicePort: "3008",
    knownActiveCoreFiles: [],
  },
  insights: {
    label: "Insights",
    status: "SEALED",
    tables: [{ drizzle: "insights", sql: "insights" }],
    serviceDir: "services/analytics-api/src",
    serviceDbPrefix: "ANALYTICS",
    clientPath: "src/lib/api-edge/analytics-client.ts",
    serviceSecretEnvVars: ["ANALYTICS_SERVICE_SECRET"],
    servicePort: "3006",
    knownActiveCoreFiles: [],
  },
  social: {
    label: "Social",
    status: "SEALED",
    tables: [
      { drizzle: "socialProfiles", sql: "social_profiles" },
      { drizzle: "socialFollows", sql: "social_follows" },
      { drizzle: "socialBlocks", sql: "social_blocks" },
      { drizzle: "socialPosts", sql: "social_posts" },
      { drizzle: "socialPostLikes", sql: "social_post_likes" },
      { drizzle: "socialPostBookmarks", sql: "social_post_bookmarks" },
      { drizzle: "socialPostComments", sql: "social_post_comments" },
      { drizzle: "socialNotifications", sql: "social_notifications" },
      { drizzle: "socialReports", sql: "social_reports" },
      { drizzle: "socialMentions", sql: "social_mentions" },
    ],
    serviceDir: "services/social-api/src",
    serviceDbPrefix: "SOCIAL",
    clientPath: "src/lib/api-edge/social-client.ts",
    serviceSecretEnvVars: [],
    servicePort: "3003",
    knownActiveCoreFiles: [],
  },
  exams: {
    label: "Exams",
    status: "PARTIAL_RESIDUAL_GAP",
    tables: [
      { drizzle: "exams", sql: "exams" },
      { drizzle: "examSubjectResults", sql: "exam_subject_results" },
      { drizzle: "examTopicResults", sql: "exam_topic_results" },
    ],
    serviceDir: "services/exams-api/src",
    serviceDbPrefix: "EXAMS",
    clientPath: "src/lib/api-edge/exams-client.ts",
    serviceSecretEnvVars: [],
    servicePort: "3007",
    knownActiveCoreFiles: [
      "src/application/data-export.ts",
      "src/application/data-import.ts",
      "src/app/(app)/dashboard-data.ts",
      "src/app/(app)/analiz/rapor/data.ts",
      "src/application/ai/context.ts",
      "src/application/cron.ts",
    ],
  },
  progress: {
    label: "Progress",
    status: "PARTIAL_RESIDUAL_GAP",
    tables: [
      { drizzle: "studySessions", sql: "study_sessions" },
      { drizzle: "wrongAnswers", sql: "wrong_answers" },
      { drizzle: "srItems", sql: "sr_items" },
      { drizzle: "srReviews", sql: "sr_reviews" },
      { drizzle: "userTopicProgress", sql: "user_topic_progress" },
    ],
    serviceDir: "services/progress-api/src",
    serviceDbPrefix: "PROGRESS",
    clientPath: "src/lib/api-edge/progress-client.ts",
    serviceSecretEnvVars: ["PROGRESS_SERVICE_SECRET"],
    servicePort: "3005",
    knownActiveCoreFiles: [
      "src/application/workbook.ts",
      "src/application/wrong-answer-photo.ts",
    ],
  },
  ai: {
    label: "AI persistence",
    status: "ACTIVE_CORE_RESIDENT",
    tables: [
      { drizzle: "aiCoachThreads", sql: "ai_coach_threads" },
      { drizzle: "aiCoachMessages", sql: "ai_coach_messages" },
      { drizzle: "aiCoachUsage", sql: "ai_coach_usage" },
      { drizzle: "aiCoachRateLimits", sql: "ai_coach_rate_limits" },
    ],
    serviceDir: "services/ai-api/src",
    serviceDbPrefix: "AI",
    clientPath: "src/lib/api-edge/ai-client.ts",
    serviceSecretEnvVars: [],
    servicePort: "3002",
    knownActiveCoreFiles: [
      "src/application/ai/coach.ts",
      "src/application/ai/rate-limit.ts",
      "src/application/ai/usage.ts",
    ],
  },
};

/**
 * Residual Core tables inventory — categorized by current runtime evidence.
 */
export const residualCoreTables: Record<string, ResidualCoreTable> = {
  profiles: { classification: "ACTIVE_RESIDUAL", notes: "Identity and authentication profiles" },
  subjects: { classification: "ACTIVE_RESIDUAL", notes: "Canonical curriculum subject taxonomy" },
  topics: { classification: "ACTIVE_RESIDUAL", notes: "Canonical curriculum topic taxonomy" },
  domain_outbox: { classification: "ACTIVE_RESIDUAL", notes: "Transactional outbox for domain event publishing" },
  knowledge_engine: { classification: "ACTIVE_RESIDUAL", notes: "Knowledge Engine graph and governance entities" },
  daily_metrics: { classification: "LEGACY_PHYSICAL_COMPATIBILITY", removable: true, notes: "Daily aggregated metric snapshots (non-cron runtime cutover complete: zero active reads/writes)" },
  workbook_cards: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "Workbook flashcards (future extraction candidate)" },
  ai_coach_threads: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "AI Coach conversation threads (services/ai-api is stateless)" },
  ai_coach_messages: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "AI Coach chat messages" },
  ai_coach_usage: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "AI Coach token usage logs" },
  ai_coach_rate_limits: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "AI Coach rate limit tracking" },
};

/**
 * Acceptable allowlist entries for closed domains.
 * ONLY: historical migration/schema, test-only fixtures, or explicitly unreachable legacy helpers with zero active callers.
 * ZERO active runtime files allowed here.
 */
export const allowedLegacyFiles: AllowedLegacyFile[] = [
  // Historical schema & DB infrastructure
  { path: "src/db/", domains: ["planner", "settings", "progress", "exams", "insights", "social", "ai"], reason: "Schema definitions and DB infrastructure" },
  // Planner legacy unreachable code
  { path: "src/application/program.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/tasks.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/task-schemas.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/program-provisioning.ts", domains: ["planner", "settings"], reason: "Legacy @deprecated provisioning — unreachable from runtime" },
  { path: "src/application/legacy-resnapshot-inputs.ts", domains: ["planner", "progress"], reason: "Legacy rollback code — unreachable from runtime" },
  // Progress legacy unreachable code (actions/topics.ts, actions/sr.ts, actions/wrong-answers.ts, actions/study-sessions.ts use progressServiceClient)
  { path: "src/application/topics.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/topics.ts routes to progressServiceClient)" },
  { path: "src/application/sr.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/sr.ts routes to progressServiceClient)" },
  { path: "src/application/wrong-answers.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/wrong-answers.ts routes to progressServiceClient)" },
  { path: "src/application/study-sessions.ts", domains: ["progress", "planner"], reason: "Legacy progress code — unreachable from runtime (actions/study-sessions.ts routes to progressServiceClient)" },
  { path: "src/lib/import-resnapshot-inputs.ts", domains: ["progress"], reason: "Legacy import rollback shim — unreachable from normal runtime" },
  // Exams legacy unreachable code (actions/exams.ts routes to examsServiceClient)
  { path: "src/application/exams.ts", domains: ["exams", "planner"], reason: "Legacy @deprecated exams code — unreachable from runtime (actions/exams.ts routes to examsServiceClient)" },
  // Social legacy unreachable code (all 13 actions/social/* route to socialServiceClient)
  { path: "src/application/social/", domains: ["social", "exams", "progress"], reason: "Legacy social application code — unreachable from runtime (all 13 actions/social/* route to socialServiceClient)" },
];

export const allServiceDbUrls = [
  "DATABASE_URL",
  "TEST_DATABASE_URL",
  "GAME_DATABASE_URL",
  "SOCIAL_DATABASE_URL",
  "PROGRESS_DATABASE_URL",
  "PLANNER_DATABASE_URL",
  "SETTINGS_DATABASE_URL",
  "EXAMS_DATABASE_URL",
  "ANALYTICS_DATABASE_URL",
  "AI_DATABASE_URL",
];

// ============================================================================
// HELPER UTILITIES
// ============================================================================

export function getAllTsFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
  if (!fs.existsSync(dirPath)) return arrayOfFiles;

  const files = fs.readdirSync(dirPath);

  for (const file of files) {
    const fullPath = path.join(dirPath, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (file !== "node_modules" && file !== "dist" && file !== ".next" && file !== "__tests__") {
        getAllTsFiles(fullPath, arrayOfFiles);
      }
    } else if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      arrayOfFiles.push(fullPath);
    }
  }

  return arrayOfFiles;
}

export interface BoundaryViolation {
  file: string;
  category: "SCHEMA_IMPORT" | "DRIZZLE_OP" | "RAW_SQL" | "ENV_FALLBACK" | "CROSS_SERVICE_IMPORT" | "CLIENT_SECRET_LEAK" | "FORBIDDEN_NEXT_PUBLIC";
  domain: string;
  message: string;
  detail: string;
  isKnownGap: boolean;
}

export interface BoundaryCheckResult {
  passed: boolean;
  totalFilesScanned: number;
  sealedDomains: string[];
  domainsWithGaps: string[];
  violations: BoundaryViolation[];
  knownGaps: BoundaryViolation[];
  unexpectedViolations: BoundaryViolation[];
}

export function checkCoreRuntimeBoundaries(projectRoot?: string): BoundaryCheckResult {
  const root = projectRoot ? path.resolve(projectRoot) : path.resolve(__dirname, "..");
  const violations: BoundaryViolation[] = [];

  const runtimeRoots = [
    path.join(root, "src/actions"),
    path.join(root, "src/app"),
    path.join(root, "src/application"),
    path.join(root, "src/lib"),
  ];

  const allRuntimeFiles = runtimeRoots
    .flatMap((r) => getAllTsFiles(r))
    .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
    .filter((f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f));

  let totalFilesScanned = allRuntimeFiles.length;

  // 1. Check closed domain table access in active runtime (NO ACTIVE RUNTIME ALLOWLISTING)
  for (const [domainKey, domain] of Object.entries(domainDefinitions)) {
    // Only apply legacy unreachable allowlist — zero active runtime allowlisting
    const allowlist = allowedLegacyFiles
      .filter((entry) => entry.domains.includes(domainKey))
      .map((entry) => entry.path);

    const targetFiles = allRuntimeFiles.filter((f) => {
      const rel = path.relative(root, f).replace(/\\/g, "/");
      return !allowlist.some((allow) => rel.startsWith(allow) || rel === allow);
    });

    for (const filePath of targetFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const relPath = path.relative(root, filePath).replace(/\\/g, "/");
      const isKnownGap = (domain.knownActiveCoreFiles ?? []).some(
        (gapFile) => relPath === gapFile || relPath.startsWith(gapFile)
      );

      for (const table of domain.tables) {
        // Schema import check
        if (/\/db\/schema/.test(content)) {
          const importPattern = new RegExp(
            `import\\s*(?:type\\s*)?\\{[^}]*\\b${table.drizzle}\\b[^}]*\\}\\s*from\\s+["'][^"']*\\/db\\/schema`
          );
          if (importPattern.test(content)) {
            violations.push({
              file: relPath,
              category: "SCHEMA_IMPORT",
              domain: domainKey,
              message: `Active runtime imports Core schema symbol '${table.drizzle}' (${domain.label} domain)`,
              detail: `Import of ${table.drizzle} from db/schema violates sealed domain boundary.`,
              isKnownGap,
            });
          }
        }

        // Drizzle ORM operations
        const drizzleOps = [
          new RegExp(`\\.from\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.insert\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.update\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.delete\\(\\s*${table.drizzle}\\s*[),]`),
        ];
        for (const pattern of drizzleOps) {
          if (pattern.test(content)) {
            violations.push({
              file: relPath,
              category: "DRIZZLE_OP",
              domain: domainKey,
              message: `Active runtime executes Drizzle operation on '${table.drizzle}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
              isKnownGap,
            });
          }
        }

        // Raw SQL queries
        const sqlOps = [
          new RegExp(`\\bFROM\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bJOIN\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bINSERT\\s+INTO\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bUPDATE\\s+${table.sql}\\s+SET\\b`, "i"),
          new RegExp(`\\bDELETE\\s+FROM\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bINTO\\s+${table.sql}\\b`, "i"),
        ];
        for (const pattern of sqlOps) {
          if (pattern.test(content)) {
            violations.push({
              file: relPath,
              category: "RAW_SQL",
              domain: domainKey,
              message: `Active runtime executes raw SQL on '${table.sql}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
              isKnownGap,
            });
          }
        }
      }
    }
  }

  // 2. Check service DB fallback & isolation
  for (const [domainKey, domain] of Object.entries(domainDefinitions)) {
    if (!domain.serviceDir) continue;
    const serviceFullPath = path.join(root, domain.serviceDir);
    if (!fs.existsSync(serviceFullPath)) continue;

    const serviceFiles = getAllTsFiles(serviceFullPath).filter(
      (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
    );
    totalFilesScanned += serviceFiles.length;

    const ownPrefix = domain.serviceDbPrefix;
    const forbiddenUrls = allServiceDbUrls.filter((url) => {
      if (!ownPrefix) return true;
      return !url.startsWith(ownPrefix) && !url.startsWith(`TEST_${ownPrefix}`);
    });

    const envPattern = new RegExp(`process\\.env\\.(${forbiddenUrls.join("|")})(?!_\\w)`);
    const coreImportPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/actions\//,
    ];

    for (const filePath of serviceFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const relPath = path.relative(root, filePath).replace(/\\/g, "/");

      if (envPattern.test(content)) {
        violations.push({
          file: relPath,
          category: "ENV_FALLBACK",
          domain: domainKey,
          message: `Standalone service references forbidden database URL`,
          detail: `File matches pattern '${envPattern}'.`,
          isKnownGap: false,
        });
      }

      for (const pattern of coreImportPatterns) {
        if (pattern.test(content)) {
          violations.push({
            file: relPath,
            category: "CROSS_SERVICE_IMPORT",
            domain: domainKey,
            message: `Standalone service imports Core DB or Actions`,
            detail: `File matches pattern '${pattern}'.`,
            isKnownGap: false,
          });
        }
      }
    }
  }

  // 3. Client security checks
  const clientFiles = getAllTsFiles(path.join(root, "src")).filter((f) => {
    if (/[/\\]__tests__[/\\]/.test(f) || /\.test\.tsx?$/.test(f)) return false;
    const c = fs.readFileSync(f, "utf-8");
    return /^["']use client["']/m.test(c);
  });
  totalFilesScanned += clientFiles.length;

  const serverOnlyClients = [
    "analytics-client",
    "progress-client",
    "planner-client",
    "settings-client",
    "exams-client",
    "social-client",
    "ai-client",
  ];

  const leakPatterns = [
    /ANALYTICS_SERVICE_SECRET/,
    /ANALYTICS_API_BASE_URL/,
    /PROGRESS_SERVICE_SECRET/,
    /PROGRESS_API_BASE_URL/,
    /PLANNER_SERVICE_SECRET/,
    /PLANNER_API_BASE_URL/,
    /SETTINGS_SERVICE_SECRET/,
    /SETTINGS_API_BASE_URL/,
    /EXAMS_API_BASE_URL/,
    /SOCIAL_API_BASE_URL/,
    /AI_API_BASE_URL/,
    /analytics-api:/,
    /progress-api:/,
    /planner-api:/,
    /settings-api:/,
    /exams-api:/,
    /social-api:/,
    /ai-api:/,
    /\b:300[1-9]\b/,
  ];

  for (const filePath of clientFiles) {
    const content = fs.readFileSync(filePath, "utf-8");
    const relPath = path.relative(root, filePath).replace(/\\/g, "/");

    for (const clientName of serverOnlyClients) {
      const importPat = new RegExp(`from\\s+["']@\\/lib\\/api-edge\\/${clientName}["']`);
      if (importPat.test(content)) {
        violations.push({
          file: relPath,
          category: "CLIENT_SECRET_LEAK",
          domain: "client",
          message: `Client component imports server-only client '${clientName}'`,
          detail: `Direct import of ${clientName} in client component is forbidden.`,
          isKnownGap: false,
        });
      }
    }

    for (const pat of leakPatterns) {
      if (pat.test(content)) {
        violations.push({
          file: relPath,
          category: "CLIENT_SECRET_LEAK",
          domain: "client",
          message: `Client component references internal service detail`,
          detail: `Pattern '${pat}' found in client component.`,
          isKnownGap: false,
        });
      }
    }
  }

  // 4. NEXT_PUBLIC checks
  const nonTestSrcFiles = getAllTsFiles(path.join(root, "src")).filter(
    (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
  );
  const envFiles = [".env.example", ".env.test.local"]
    .map((f) => path.join(root, f))
    .filter((f) => fs.existsSync(f));

  const forbiddenNextPublicPatterns = [
    /NEXT_PUBLIC_.*SERVICE_SECRET/,
    /NEXT_PUBLIC_.*_API_BASE_URL/,
    /NEXT_PUBLIC_PLANNER/,
    /NEXT_PUBLIC_PROGRESS/,
    /NEXT_PUBLIC_SETTINGS/,
    /NEXT_PUBLIC_EXAMS/,
    /NEXT_PUBLIC_SOCIAL(?!_)/,
    /NEXT_PUBLIC_ANALYTICS/,
    /NEXT_PUBLIC_AI(?!_)/,
    /NEXT_PUBLIC_GAME/,
    /NEXT_PUBLIC_CONTENT/,
  ];

  for (const filePath of [...nonTestSrcFiles, ...envFiles]) {
    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf-8");
    } catch {
      continue;
    }
    const relPath = path.relative(root, filePath).replace(/\\/g, "/");
    for (const pattern of forbiddenNextPublicPatterns) {
      if (pattern.test(content)) {
        violations.push({
          file: relPath,
          category: "FORBIDDEN_NEXT_PUBLIC",
          domain: "client",
          message: `Forbidden NEXT_PUBLIC service variable found`,
          detail: `Pattern '${pattern}' matched in file.`,
          isKnownGap: false,
        });
      }
    }
  }

  const knownGaps = violations.filter((v) => v.isKnownGap);
  const unexpectedViolations = violations.filter((v) => !v.isKnownGap);
  const sealedDomains = Object.entries(domainDefinitions)
    .filter(([, d]) => d.status === "SEALED")
    .map(([k]) => k);
  const domainsWithGaps = Object.entries(domainDefinitions)
    .filter(([, d]) => d.status !== "SEALED")
    .map(([k]) => k);

  return {
    passed: unexpectedViolations.length === 0,
    totalFilesScanned,
    sealedDomains,
    domainsWithGaps,
    violations,
    knownGaps,
    unexpectedViolations,
  };
}

// CLI Execution Entry Point
if (require.main === module || (typeof process !== "undefined" && process.argv[1]?.endsWith("check-core-runtime-boundaries.ts"))) {
  const result = checkCoreRuntimeBoundaries();

  console.log("==================================================");
  console.log("KPSS-OS CORE RUNTIME BOUNDARY CHECKER (AUDIT MODE)");
  console.log("==================================================");
  console.log(`Files scanned: ${result.totalFilesScanned}`);
  console.log(`\n--- SEALED DOMAINS (0 Active Core Access) ---`);
  for (const d of result.sealedDomains) {
    console.log(`  ✓ ${domainDefinitions[d].label}: SEALED`);
  }

  console.log(`\n--- DOMAINS WITH KNOWN RESIDUAL GAPS ---`);
  for (const d of result.domainsWithGaps) {
    const def = domainDefinitions[d];
    console.log(`  ⚠ ${def.label} [${def.status}]:`);
    for (const f of def.knownActiveCoreFiles ?? []) {
      console.log(`    - ${f}`);
    }
  }

  console.log(`\n--- RESIDUAL CORE INVENTORY ---`);
  for (const [table, info] of Object.entries(residualCoreTables)) {
    console.log(`  • ${table} [${info.classification}] ${info.removable ? "(removable)" : ""} — ${info.notes}`);
  }

  if (result.unexpectedViolations.length > 0) {
    console.error(`\n[FAIL] Found ${result.unexpectedViolations.length} UNEXPECTED boundary violation(s):`);
    for (const v of result.unexpectedViolations) {
      console.error(`\n[${v.category}] ${v.file} (${v.domain})`);
      console.error(`  ${v.message}`);
      console.error(`  Detail: ${v.detail}`);
    }
    process.exit(1);
  } else {
    console.log(`\n[PASS] No unexpected boundary violations found.`);
    console.log(`Total known residual gaps explicitly audited: ${result.knownGaps.length}`);
    process.exit(0);
  }
}
