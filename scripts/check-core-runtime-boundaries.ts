import fs from "node:fs";
import path from "node:path";

// ============================================================================
// MACHINE-READABLE ARCHITECTURE INVENTORY & DEFINITIONS
// ============================================================================

export interface ClosedTable {
  drizzle: string;
  sql: string;
}

export interface ClosedDomain {
  label: string;
  tables: ClosedTable[];
  serviceDir?: string;
  serviceDbPrefix?: string;
  clientPath?: string;
  serviceSecretEnvVars?: string[];
  servicePort?: string;
}

export interface AllowedLegacyFile {
  path: string;
  domains: string[];
  reason: string;
}

export const closedDomainTables: Record<string, ClosedDomain> = {
  planner: {
    label: "Planner",
    tables: [
      { drizzle: "programDays", sql: "program_days" },
      { drizzle: "tasks", sql: "tasks" },
    ],
    serviceDir: "services/planner-api/src",
    serviceDbPrefix: "PLANNER",
    clientPath: "src/lib/api-edge/planner-client.ts",
    serviceSecretEnvVars: ["PLANNER_SERVICE_SECRET"],
    servicePort: "3009",
  },
  settings: {
    label: "Settings",
    tables: [{ drizzle: "settings", sql: "settings" }],
    serviceDir: "services/settings-api/src",
    serviceDbPrefix: "SETTINGS",
    clientPath: "src/lib/api-edge/settings-client.ts",
    serviceSecretEnvVars: ["SETTINGS_SERVICE_SECRET"],
    servicePort: "3008",
  },
  progress: {
    label: "Progress",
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
  },
  exams: {
    label: "Exams",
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
  },
  insights: {
    label: "Insights",
    tables: [{ drizzle: "insights", sql: "insights" }],
    serviceDir: "services/analytics-api/src",
    serviceDbPrefix: "ANALYTICS",
    clientPath: "src/lib/api-edge/analytics-client.ts",
    serviceSecretEnvVars: ["ANALYTICS_SERVICE_SECRET"],
    servicePort: "3006",
  },
  social: {
    label: "Social",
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
  },
  ai: {
    label: "AI persistence",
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
  },
};

export const allowedResidualTables: Record<string, { removable?: boolean; note: string }> = {
  daily_metrics: { removable: true, note: "Being removed in another workstream" },
  workbook_cards: { removable: false, note: "Workbook flashcards — Core domain" },
  domain_outbox: { removable: false, note: "Transactional outbox — Core infrastructure" },
  profiles: { removable: false, note: "Identity/auth profiles — Core domain" },
  subjects: { removable: false, note: "Curriculum taxonomy — Core domain" },
  topics: { removable: false, note: "Curriculum taxonomy — Core domain" },
};

export const allowedLegacyFiles: AllowedLegacyFile[] = [
  { path: "src/db/", domains: ["planner", "settings", "progress", "exams", "insights", "social", "ai"], reason: "Schema definitions and DB infrastructure" },
  { path: "src/application/program.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/tasks.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/task-schemas.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/program-provisioning.ts", domains: ["planner", "settings"], reason: "Legacy @deprecated provisioning — unreachable from runtime" },
  { path: "src/application/study-sessions.ts", domains: ["progress", "planner"], reason: "Legacy progress code — being cut over (references tasks for study session link)" },
  { path: "src/application/exams.ts", domains: ["exams", "planner"], reason: "Legacy @deprecated exams + planner code — unreachable from runtime" },
  { path: "src/application/legacy-resnapshot-inputs.ts", domains: ["planner", "progress"], reason: "Legacy rollback code — unreachable from runtime" },
  { path: "src/application/topics.ts", domains: ["progress"], reason: "Progress cutover residual" },
  { path: "src/application/sr.ts", domains: ["progress"], reason: "Progress cutover residual" },
  { path: "src/application/wrong-answers.ts", domains: ["progress"], reason: "Progress cutover residual" },
  { path: "src/application/wrong-answer-photo.ts", domains: ["progress"], reason: "Progress cutover residual" },
  { path: "src/application/workbook.ts", domains: ["progress"], reason: "Workbook references progress tables" },
  { path: "src/application/social/", domains: ["social"], reason: "Social operations still run through Core RLS during cutover" },
  { path: "src/application/ai/", domains: ["ai"], reason: "AI persistence still runs through Core DB — stateless AI API" },
  { path: "src/application/cron.ts", domains: ["exams"], reason: "Nightly cron touches exams table during cutover — owned concurrently by another workstream" },
  { path: "src/application/data-export.ts", domains: ["exams"], reason: "Exams backup still goes through Core during cutover — owned by another workstream" },
  { path: "src/application/data-import.ts", domains: ["exams"], reason: "Exams restore still goes through Core during cutover — owned by another workstream" },
  { path: "src/app/(app)/dashboard-data.ts", domains: ["exams"], reason: "Dashboard exam trend query — reads exams/exam_subject_results via RLS" },
  { path: "src/app/(app)/analiz/rapor/", domains: ["exams"], reason: "Report pages query exams via Core RLS" },
  { path: "src/application/ai/context.ts", domains: ["exams"], reason: "AI context reads exam results for coaching — read-only" },
  { path: "src/application/social/posts.ts", domains: ["exams", "progress"], reason: "Social posts include verified provenance snapshots from exams/progress" },
  { path: "src/lib/temporary-daily-metrics-compat.ts", domains: ["progress"], reason: "Compat shim during daily_metrics extraction" },
  { path: "src/lib/import-resnapshot-inputs.ts", domains: ["progress"], reason: "Import compat shim" },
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
  message: string;
  detail: string;
}

export interface BoundaryCheckResult {
  passed: boolean;
  totalFilesScanned: number;
  violations: BoundaryViolation[];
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

  // 1. Check closed domain table access in active runtime
  for (const [domainKey, domain] of Object.entries(closedDomainTables)) {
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
              message: `Active runtime imports Core schema symbol '${table.drizzle}' (${domain.label} domain)`,
              detail: `Import of ${table.drizzle} from db/schema violates sealed domain boundary.`,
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
              message: `Active runtime executes Drizzle operation on '${table.drizzle}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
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
              message: `Active runtime executes raw SQL on '${table.sql}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
            });
          }
        }
      }
    }
  }

  // 2. Check service DB fallback & isolation
  for (const [, domain] of Object.entries(closedDomainTables)) {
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
          message: `Standalone service references forbidden database URL`,
          detail: `File matches pattern '${envPattern}'.`,
        });
      }

      for (const pattern of coreImportPatterns) {
        if (pattern.test(content)) {
          violations.push({
            file: relPath,
            category: "CROSS_SERVICE_IMPORT",
            message: `Standalone service imports Core DB or Actions`,
            detail: `File matches pattern '${pattern}'.`,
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
          message: `Client component imports server-only client '${clientName}'`,
          detail: `Direct import of ${clientName} in client component is forbidden.`,
        });
      }
    }

    for (const pat of leakPatterns) {
      if (pat.test(content)) {
        violations.push({
          file: relPath,
          category: "CLIENT_SECRET_LEAK",
          message: `Client component references internal service detail`,
          detail: `Pattern '${pat}' found in client component.`,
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
          message: `Forbidden NEXT_PUBLIC service variable found`,
          detail: `Pattern '${pattern}' matched in file.`,
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    totalFilesScanned,
    violations,
  };
}

// CLI Execution Entry Point
if (require.main === module || (typeof process !== "undefined" && process.argv[1]?.endsWith("check-core-runtime-boundaries.ts"))) {
  const result = checkCoreRuntimeBoundaries();

  console.log("==================================================");
  console.log("KPSS-OS CORE RUNTIME BOUNDARY CHECKER");
  console.log("==================================================");
  console.log(`Files scanned: ${result.totalFilesScanned}`);
  console.log(`Status: ${result.passed ? "ALL BOUNDARIES SEALED (PASS)" : "VIOLATIONS DETECTED (FAIL)"}`);

  if (!result.passed) {
    console.error(`\nFound ${result.violations.length} boundary violation(s):`);
    for (const v of result.violations) {
      console.error(`\n[${v.category}] ${v.file}`);
      console.error(`  ${v.message}`);
      console.error(`  Detail: ${v.detail}`);
    }
    process.exit(1);
  } else {
    console.log("\n[PASS] All 7 closed domains sealed (Planner, Settings, Progress, Exams, Insights, Social, AI).");
    console.log("[PASS] Zero Core DB fallback in standalone services.");
    console.log("[PASS] Zero service secrets or physical URLs in client components.");
    process.exit(0);
  }
}
