import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

function getAllTsFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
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

describe("Architecture Boundaries & Anti-Corruption Layer Guards", () => {
  const rootDir = path.resolve(__dirname, "../..");

  it("Game API service MUST NOT import Core DB clients, Drizzle schemas, or Server Actions", () => {
    const gameApiSrc = path.join(rootDir, "services/game-api/src");
    const gameFiles = getAllTsFiles(gameApiSrc);

    expect(gameFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']@\/domain\/social\//,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of gameFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `File ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("AI API service MUST NOT import Core DB clients, Drizzle schemas, or Server Actions", () => {
    const aiApiSrc = path.join(rootDir, "services/ai-api/src");
    const aiFiles = getAllTsFiles(aiApiSrc);

    expect(aiFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']@\/domain\/social\//,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of aiFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `File ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Social API service MUST NOT import Core Study DB clients, Game DB, AI internals, or Server Actions", () => {
    const socialApiSrc = path.join(rootDir, "services/social-api/src");
    const socialFiles = getAllTsFiles(socialApiSrc);

    expect(socialFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/ai-api/,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of socialFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `File ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Game API service MUST NOT read or fallback to Core DATABASE_URL (only GAME_DATABASE_URL / TEST_GAME_DATABASE_URL)", () => {
    const gameApiSrc = path.join(rootDir, "services/game-api/src");
    const gameFiles = getAllTsFiles(gameApiSrc);

    const illegalEnvPattern = /process\.env\.DATABASE_URL(?!_)/;

    for (const filePath of gameFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references process.env.DATABASE_URL`
      ).toBeNull();
    }
  });

  it("Social API service MUST NOT read or fallback to Core DATABASE_URL (only SOCIAL_DATABASE_URL / TEST_SOCIAL_DATABASE_URL)", () => {
    const socialApiSrc = path.join(rootDir, "services/social-api/src");
    const socialFiles = getAllTsFiles(socialApiSrc);

    const illegalEnvPattern = /process\.env\.DATABASE_URL(?!_)/;

    for (const filePath of socialFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references process.env.DATABASE_URL`
      ).toBeNull();
    }
  });

  it("Shared Contracts package MUST NOT import service implementations or app source", () => {
    const contractsSrc = path.join(rootDir, "packages/contracts/src");
    const contractFiles = getAllTsFiles(contractsSrc);

    expect(contractFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\//,
      /from\s+["']@kpss\/service-core/,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/ai-api/,
      /from\s+["']@kpss\/social-api/,
    ];

    for (const filePath of contractFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Contract file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Shared Service Core package MUST NOT import Next.js server actions or app source", () => {
    const serviceCoreSrc = path.join(rootDir, "packages/service-core/src");
    const serviceCoreFiles = getAllTsFiles(serviceCoreSrc);

    expect(serviceCoreFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\//,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/ai-api/,
      /from\s+["']@kpss\/social-api/,
      /from\s+["']next\/navigation/,
    ];

    for (const filePath of serviceCoreFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Service-core file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Next.js Social Server Actions (src/actions/social/**) MUST NOT import Core DB, Drizzle, or rls-client", () => {
    const socialActionsSrc = path.join(rootDir, "src/actions/social");
    const socialActionFiles = getAllTsFiles(socialActionsSrc);

    expect(socialActionFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']@\/db["']/,
      /from\s+["']@\/db\/rls-client["']/,
      /from\s+["']@\/db\/schema["']/,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of socialActionFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Social Action file ${path.relative(rootDir, filePath)} contains illegal Core DB import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Content API service MUST NOT import Game DB, Social DB, AI internals, or Server Actions", () => {
    const contentApiSrc = path.join(rootDir, "services/content-api/src");
    const contentFiles = getAllTsFiles(contentApiSrc);

    expect(contentFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/ai-api/,
      /from\s+["']@kpss\/social-api/,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of contentFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Content API file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Study Content package MUST NOT import Next.js, React components, Core DB, or Server Actions", () => {
    const studyContentSrc = path.join(rootDir, "packages/study-content/src");
    const studyContentFiles = getAllTsFiles(studyContentSrc);

    expect(studyContentFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']react["']/,
      /from\s+["']react-dom["']/,
      /from\s+["']next\//,
      /from\s+["']@\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of studyContentFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Study Content file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Progress API service MUST NOT import Core DB clients, Drizzle schemas from Core, Game DB, Social DB, AI, or Server Actions", () => {
    const progressApiSrc = path.join(rootDir, "services/progress-api/src");
    const progressFiles = getAllTsFiles(progressApiSrc);

    expect(progressFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/ai-api/,
      /from\s+["']@kpss\/social-api/,
    ];

    for (const filePath of progressFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Progress API file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Progress API service MUST NOT read or fallback to Core DATABASE_URL (only PROGRESS_DATABASE_URL / TEST_PROGRESS_DATABASE_URL)", () => {
    const progressApiSrc = path.join(rootDir, "services/progress-api/src");
    const progressFiles = getAllTsFiles(progressApiSrc);

    const illegalEnvPattern = /process\.env\.DATABASE_URL(?!_)/;

    for (const filePath of progressFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references process.env.DATABASE_URL`
      ).toBeNull();
    }
  });

  it("Next.js Progress Server Actions (src/actions/{topics,wrong-answers,sr,study-sessions}.ts) MUST NOT import Core DB, Drizzle, or rls-client", () => {
    const actionFiles = [
      path.join(rootDir, "src/actions/topics.ts"),
      path.join(rootDir, "src/actions/wrong-answers.ts"),
      path.join(rootDir, "src/actions/sr.ts"),
      path.join(rootDir, "src/actions/study-sessions.ts"),
    ];

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']@\/db["']/,
      /from\s+["']@\/db\/rls-client["']/,
      /from\s+["']@\/db\/schema["']/,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of actionFiles) {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Progress Action file ${path.relative(rootDir, filePath)} contains illegal Core DB import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Analytics API service (services/analytics-api/src) MUST NOT import Core DB, Drizzle, Game DB, or Social DB", () => {
    const analyticsApiSrc = path.join(rootDir, "services/analytics-api/src");
    const analyticsFiles = getAllTsFiles(analyticsApiSrc);

    const illegalPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']drizzle-orm/,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/social-api/,
    ];

    for (const filePath of analyticsFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Analytics API file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("Analytics API service MUST NOT contain Core DB or sibling DB connection strings", () => {
    const analyticsApiSrc = path.join(rootDir, "services/analytics-api/src");
    const analyticsFiles = getAllTsFiles(analyticsApiSrc);

    const illegalEnvPattern = /process\.env\.(DATABASE_URL|GAME_DATABASE_URL|SOCIAL_DATABASE_URL|PROGRESS_DATABASE_URL|PLANNER_DATABASE_URL|SETTINGS_DATABASE_URL|EXAMS_DATABASE_URL)(?!_)/;

    for (const filePath of analyticsFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references database connection string`
      ).toBeNull();
    }
  });


  it("Next.js Analytics UI data loaders (src/app/(app)/analiz/{dersler,konular,istatistik}/data.ts) MUST NOT import Core DB or Drizzle", () => {
    const analizDataFiles = [
      path.join(rootDir, "src/app/(app)/analiz/dersler/data.ts"),
      path.join(rootDir, "src/app/(app)/analiz/konular/data.ts"),
      path.join(rootDir, "src/app/(app)/analiz/istatistik/data.ts"),
    ];

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']@\/db["']/,
      /from\s+["']@\/db\/rls-client["']/,
      /from\s+["']@\/db\/schema["']/,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of analizDataFiles) {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Analytics data loader file ${path.relative(rootDir, filePath)} contains illegal Core DB import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("ANALYTICS-CUTOVER-CLOSE-A: ALL src/app/(app)/analiz/** files MUST NOT import ProgressServiceClient directly", () => {
    const analizDir = path.join(rootDir, "src/app/(app)/analiz");
    const analizFiles = getAllTsFiles(analizDir);

    const illegalProgressPattern = /from\s+["']@\/lib\/api-edge\/progress-client["']/;

    for (const filePath of analizFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalProgressPattern);
      expect(
        matches,
        `Analytics file ${path.relative(rootDir, filePath)} illegally imports ProgressServiceClient directly (must use AnalyticsServiceClient)`
      ).toBeNull();
    }
  });

  it("ANALYTICS-CUTOVER-CLOSE-A: ALL src/app/(app)/analiz/** files MUST NOT query Core Progress tables", () => {
    const analizDir = path.join(rootDir, "src/app/(app)/analiz");
    const analizFiles = getAllTsFiles(analizDir);

    const illegalTablePatterns = [
      /\buser_topic_progress\b/,
      /\bwrong_answers\b/,
      /\bsr_items\b/,
      /\bstudy_sessions\b/,
    ];

    for (const filePath of analizFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalTablePatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Analytics file ${path.relative(rootDir, filePath)} illegally references Core Progress table ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("EXAMS-DB-A: Exams API service (services/exams-api/src) MUST NOT import Core DB, Drizzle, Game DB, Social DB, or Progress DB", () => {
    const examsApiSrc = path.join(rootDir, "services/exams-api/src");
    const examsFiles = getAllTsFiles(examsApiSrc);

    const illegalPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']drizzle-orm/,
      /from\s+["']@kpss\/game-api/,
      /from\s+["']@kpss\/social-api/,
      /from\s+["']@kpss\/progress-api/,
    ];

    for (const filePath of examsFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Exams API file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("EXAMS-DB-A: Exams API service MUST NOT fall back to Core DB or other service DB URLs", () => {
    const examsApiSrc = path.join(rootDir, "services/exams-api/src");
    const examsFiles = getAllTsFiles(examsApiSrc);

    const illegalEnvPattern = /process\.env\.(DATABASE_URL|GAME_DATABASE_URL|SOCIAL_DATABASE_URL|PROGRESS_DATABASE_URL)/;

    for (const filePath of examsFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references cross-service database connection string`
      ).toBeNull();
    }
  });

  it("EXAMS-CUTOVER-A: ALL src/app/(app)/denemeler/** files MUST NOT query Core exams or exam results tables", () => {
    const denemelerDir = path.join(rootDir, "src/app/(app)/denemeler");
    const denemelerFiles = getAllTsFiles(denemelerDir);

    const illegalTablePatterns = [
      /\bfrom\s+exams\b/i,
      /\bjoin\s+exam_subject_results\b/i,
      /\bjoin\s+exam_topic_results\b/i,
      /\bfrom\s+exam_subject_results\b/i,
      /\bfrom\s+exam_topic_results\b/i,
    ];

    for (const filePath of denemelerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalTablePatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Denemeler file ${path.relative(rootDir, filePath)} illegally queries Core Exams table with ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("EXAMS-CUTOVER-A: src/actions/exams.ts MUST NOT import Core DB, withRlsDb, or Core exams application mutators", () => {
    const actionsPath = path.join(rootDir, "src/actions/exams.ts");
    const content = fs.readFileSync(actionsPath, "utf-8");

    const illegalPatterns = [
      /from\s+["']@\/db/,
      /withRlsDb/,
      /createExamCore/,
      /updateExamCore/,
      /deleteExamCore/,
    ];

    for (const pattern of illegalPatterns) {
      const matches = content.match(pattern);
      expect(
        matches,
        `src/actions/exams.ts contains illegal reference matching ${pattern}`
      ).toBeNull();
    }
  });

  it("SETTINGS-SERVICE-EXTRACT-A: Settings API domain & routes MUST NOT import Core DB or Next Server Actions", () => {
    const settingsApiSrc = path.join(rootDir, "services/settings-api/src");
    const nonAdapterFiles = getAllTsFiles(settingsApiSrc).filter(
      (f) => !f.includes("temporary-core-settings-repository") && !f.includes("config.ts") && !f.includes("app.ts")
    );

    const illegalPatterns = [
      /from\s+["']@\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\//,
      /from\s+["']@\/db/,
      /withRlsDb/,
      /withRlsReadDb/,
    ];

    for (const filePath of nonAdapterFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Settings service file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("SETTINGS-SERVICE-EXTRACT-A: Settings API MUST NOT import profiles, Planner, Progress, Analytics, Exams, Social, Game, or AI domains", () => {
    const settingsApiSrc = path.join(rootDir, "services/settings-api/src");
    const allFiles = getAllTsFiles(settingsApiSrc);

    const illegalPatterns = [
      /\bfrom\s+["'].*profiles/,
      /\bfrom\s+["'].*program_days/,
      /\bfrom\s+["'].*tasks/,
      /@kpss\/game-api/,
      /@kpss\/ai-api/,
      /@kpss\/social-api/,
      /@kpss\/progress-api/,
      /@kpss\/analytics-api/,
      /@kpss\/exams-api/,
    ];

    for (const filePath of allFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Settings service file ${path.relative(rootDir, filePath)} illegally imports cross-domain entity matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("SETTINGS-SERVICE-CLOSE-A: TemporaryCoreSettingsRepository accesses table settings ONLY (ZERO queries to subjects/topics)", () => {
    const adapterPath = path.join(rootDir, "services/settings-api/src/adapters/temporary-core-settings-repository.ts");
    const content = fs.readFileSync(adapterPath, "utf-8");

    const illegalTablePatterns = [
      /\bfrom\s+subjects\b/i,
      /\bfrom\s+topics\b/i,
      /\bjoin\s+subjects\b/i,
      /\bjoin\s+topics\b/i,
      /\bfrom\s+profiles\b/i,
      /\bfrom\s+program_days\b/i,
      /\bfrom\s+tasks\b/i,
    ];

    for (const pattern of illegalTablePatterns) {
      const matches = content.match(pattern);
      expect(
        matches,
        `TemporaryCoreSettingsRepository illegally queries non-settings table with ${pattern}`
      ).toBeNull();
    }
  });

  it("SETTINGS-DB-FOUNDATION-A: Settings DB migration creates ONLY settings — zero cross-service tables, zero FKs, no auth.users", () => {
    const migrate = fs.readFileSync(
      path.join(rootDir, "services/settings-api/src/db/migrate.ts"),
      "utf-8",
    );
    const createdTables = [...migrate.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)].map((m) => m[1]);
    expect(createdTables.sort()).toEqual(["settings"]);

    for (const forbidden of [
      /CREATE TABLE[^;]*\bsubjects\b/i,
      /CREATE TABLE[^;]*\btopics\b/i,
      /CREATE TABLE[^;]*\bprofiles\b/i,
      /CREATE TABLE[^;]*\bprogram_days\b/i,
      /CREATE TABLE[^;]*\btasks\b/i,
      /CREATE TABLE[^;]*\bstudy_sessions\b/i,
      /CREATE TABLE[^;]*\bdaily_metrics\b/i,
    ]) {
      expect(migrate.match(forbidden), `settings migrate.ts creates a forbidden table matching ${forbidden}`).toBeNull();
    }
    expect(migrate).not.toMatch(/FOREIGN KEY\s*\(/i);
    expect(migrate).not.toMatch(/REFERENCES\s+[\w.]+\s*\(/i);
    expect(migrate).not.toMatch(/REFERENCES\s+auth\.users/i);
    // scheduler markers are retained on the settings row
    expect(migrate).toMatch(/last_refresh_date/);
    expect(migrate).toMatch(/last_refresh_attempt_at/);
  });

  it("SETTINGS-DB-FOUNDATION-A: PostgresSettingsRepository queries the settings table ONLY", () => {
    const repo = fs.readFileSync(
      path.join(rootDir, "services/settings-api/src/adapters/postgres-settings-repository.ts"),
      "utf-8",
    );
    for (const pattern of [
      /\bfrom\s+subjects\b/i,
      /\bfrom\s+topics\b/i,
      /\bfrom\s+profiles\b/i,
      /\bfrom\s+program_days\b/i,
      /\bfrom\s+tasks\b/i,
      /\bfrom\s+study_sessions\b/i,
      /\bfrom\s+daily_metrics\b/i,
      /\bjoin\s+subjects\b/i,
      /\bjoin\s+topics\b/i,
    ]) {
      expect(repo.match(pattern), `PostgresSettingsRepository queries a non-settings table matching ${pattern}`).toBeNull();
    }
    // default target-nets come from the content-provider seam, never a DB read
    expect(repo).toMatch(/contentProvider\.getSubjectWeights/);
  });

  it("SETTINGS-DB-FOUNDATION-A: Settings DB client / migrate use SETTINGS_DATABASE_URL ONLY — no Core / sibling fallback", () => {
    const dbFiles = getAllTsFiles(path.join(rootDir, "services/settings-api/src/db"));
    expect(dbFiles.length).toBeGreaterThan(0);
    const illegalEnv =
      /process\.env\.(DATABASE_URL|TEST_DATABASE_URL|GAME_DATABASE_URL|SOCIAL_DATABASE_URL|PROGRESS_DATABASE_URL|PLANNER_DATABASE_URL|EXAMS_DATABASE_URL)(?!_)/;
    for (const filePath of dbFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(illegalEnv),
        `${path.relative(rootDir, filePath)} references a non-Settings database URL`,
      ).toBeNull();
    }
  });

  it("SETTINGS-CUTOVER-A: runtime wiring uses PostgresSettingsRepository — TemporaryCoreSettingsRepository is NOT in normal runtime, no dual-write", () => {
    const app = fs.readFileSync(path.join(rootDir, "services/settings-api/src/app.ts"), "utf-8");
    // default repo selection binds the Postgres adapter
    expect(app).toMatch(/new PostgresSettingsRepository/);
    expect(app).not.toMatch(/new TemporaryCoreSettingsRepository/);
    expect(app).toMatch(/from\s+["']\.\/adapters\/postgres-settings-repository/);
    expect(app).toMatch(/SETTINGS_DATABASE_URL is required/);
    // no synchronization / dual-write layer
    expect(app).not.toMatch(/syncToSettingsDb|dualWrite|DualWrite/i);

    const config = fs.readFileSync(path.join(rootDir, "services/settings-api/src/config.ts"), "utf-8");
    // Settings DB URL is the dedicated persistence source
    expect(config).toMatch(/settingsDatabaseUrl:\s*process\.env\.SETTINGS_DATABASE_URL/);
    expect(config).not.toMatch(/settingsDatabaseUrl:\s*process\.env\.SETTINGS_DATABASE_URL\s*\|\|\s*process\.env\.DATABASE_URL/);
  });

  it("PLANNER-SERVICE-EXTRACT-A: Planner API domain & routes MUST NOT import Core DB or Next Server Actions", () => {
    const plannerApiSrc = path.join(rootDir, "services/planner-api/src");
    const nonAdapterFiles = getAllTsFiles(plannerApiSrc).filter(
      (f) => !f.includes("config.ts") && !f.includes("app.ts")
    );

    const illegalPatterns = [
      /from\s+["']@\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\//,
      /from\s+["']@\/db/,
      /withRlsDb/,
      /withRlsReadDb/,
    ];

    for (const filePath of nonAdapterFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Planner service file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("PLANNER-SERVICE-EXTRACT-A: Planner API MUST NOT import settings, subjects, topics, study_sessions, daily_metrics, profiles", () => {
    const plannerApiSrc = path.join(rootDir, "services/planner-api/src");
    const allFiles = getAllTsFiles(plannerApiSrc);

    const illegalPatterns = [
      /\bfrom\s+["'].*settings(?!\.js)/,
      /\bfrom\s+["'].*subjects/,
      /\bfrom\s+["'].*topics/,
      /\bfrom\s+["'].*study_sessions/,
      /\bfrom\s+["'].*daily_metrics/,
      /\bfrom\s+["'].*profiles/,
      /@kpss\/game-api/,
      /@kpss\/ai-api/,
      /@kpss\/social-api/,
      /@kpss\/analytics-api/,
      /@kpss\/exams-api/,
    ];

    for (const filePath of allFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `Planner service file ${path.relative(rootDir, filePath)} illegally imports cross-domain entity matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("PLANNER-DB-A: PostgresPlannerRepository queries program_days and tasks ONLY (ZERO queries to settings, subjects, topics, study_sessions, daily_metrics)", () => {
    const adapterPath = path.join(rootDir, "services/planner-api/src/adapters/postgres-planner-repository.ts");
    const content = fs.readFileSync(adapterPath, "utf-8");

    const illegalTablePatterns = [
      /\bfrom\s+settings\b/i,
      /\bfrom\s+subjects\b/i,
      /\bfrom\s+topics\b/i,
      /\bfrom\s+study_sessions\b/i,
      /\bfrom\s+daily_metrics\b/i,
      /\bfrom\s+profiles\b/i,
      /\bfrom\s+exams\b/i,
      /\bfrom\s+sr_items\b/i,
      /\bfrom\s+wrong_answers\b/i,
      /\bjoin\s+settings\b/i,
      /\bjoin\s+subjects\b/i,
      /\bjoin\s+topics\b/i,
      /\bjoin\s+study_sessions\b/i,
      /\bjoin\s+daily_metrics\b/i,
    ];

    for (const pattern of illegalTablePatterns) {
      const matches = content.match(pattern);
      expect(
        matches,
        `PostgresPlannerRepository illegally queries non-planner table with ${pattern}`
      ).toBeNull();
    }
  });

  it("PLANNER-DB-A: Planner DB migration creates program_days and tasks ONLY (no cross-domain tables)", () => {
    const migratePath = path.join(rootDir, "services/planner-api/src/db/migrate.ts");
    const content = fs.readFileSync(migratePath, "utf-8");

    const createdTables = [...content.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)].map((m) => m[1]);
    expect(createdTables.sort()).toEqual(["program_days", "tasks"]);

    for (const forbidden of [/CREATE TABLE[^;]*\bsettings\b/i, /CREATE TABLE[^;]*\bsubjects\b/i, /CREATE TABLE[^;]*\btopics\b/i, /CREATE TABLE[^;]*\bstudy_sessions\b/i, /CREATE TABLE[^;]*\bdaily_metrics\b/i]) {
      expect(content.match(forbidden), `migrate.ts creates a forbidden table matching ${forbidden}`).toBeNull();
    }

    // The only foreign keys are the internal tasks -> program_days / tasks ownership edges.
    const fkTargets = [...content.matchAll(/REFERENCES\s+(\w+)\s*\(/gi)].map((m) => m[1].toLowerCase());
    for (const target of fkTargets) {
      expect(["program_days", "tasks"]).toContain(target);
    }
    expect(content).not.toMatch(/REFERENCES\s+auth\.users/i);
  });

  it("PLANNER-DB-A: temporary-core-planner-repository.ts is deleted and nothing imports TemporaryCorePlannerRepository", () => {
    const removedPath = path.join(rootDir, "services/planner-api/src/adapters/temporary-core-planner-repository.ts");
    expect(fs.existsSync(removedPath)).toBe(false);

    const plannerFiles = getAllTsFiles(path.join(rootDir, "services/planner-api/src"));
    for (const filePath of plannerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.includes("TemporaryCorePlannerRepository"),
        `${path.relative(rootDir, filePath)} still references the removed TemporaryCorePlannerRepository`,
      ).toBe(false);
    }
  });

  it("PLANNER-DB-A: Planner API MUST NOT fall back to Core DB or other service DB URLs", () => {
    const plannerFiles = getAllTsFiles(path.join(rootDir, "services/planner-api/src"));
    const illegalEnvPattern = /process\.env\.(DATABASE_URL|TEST_DATABASE_URL|GAME_DATABASE_URL|SOCIAL_DATABASE_URL|PROGRESS_DATABASE_URL|SETTINGS_DATABASE_URL|EXAMS_DATABASE_URL)(?!_)/;

    for (const filePath of plannerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const matches = content.match(illegalEnvPattern);
      expect(
        matches,
        `File ${path.relative(rootDir, filePath)} illegally references a non-Planner database URL`,
      ).toBeNull();
    }
  });

  it("PLANNER-DB-A: Planner API MUST NOT import Core DB, Drizzle, or sibling service APIs", () => {
    const plannerFiles = getAllTsFiles(path.join(rootDir, "services/planner-api/src"));
    const illegalPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']drizzle-orm/,
      /from\s+["']@kpss\/(progress|settings|content|analytics|exams|game|social|ai)-api/,
    ];

    for (const filePath of plannerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        expect(
          content.match(pattern),
          `Planner service file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`,
        ).toBeNull();
      }
    }
  });

  it("PLANNER-DB-A: Production Planner app uses PostgresPlannerRepository and refuses to start with no dedicated DB", async () => {
    const { createPlannerApp } = await import("../../services/planner-api/src/app.js");
    const { PostgresPlannerRepository } = await import(
      "../../services/planner-api/src/adapters/postgres-planner-repository.js"
    );

    expect(() =>
      createPlannerApp({ config: { environment: "production", databaseUrl: undefined } }),
    ).toThrow(/PLANNER_DATABASE_URL/);

    const app = createPlannerApp({
      config: { environment: "production" },
      dbClient: {} as unknown as import("postgres").Sql,
    });
    expect(app.repository).toBeInstanceOf(PostgresPlannerRepository);
  });

  it("PLANNER-DB-UNBLOCK-A: Planner persists canonical curriculum string keys — ZERO fabricated / hash-derived / uuid-stub identity", () => {
    const plannerFiles = getAllTsFiles(path.join(rootDir, "services/planner-api/src"));

    const bannedIdentityPatterns = [
      /deterministicContentUuid/,
      /uuid-stub/,
      /CanonicalPlannerContentProvider/,
      /IPlannerContentProvider/,
      /resolveSubjectId/,
      /resolveTopicId/,
      /createHash\s*\(\s*["']sha1["']\s*\)/,
    ];

    for (const filePath of plannerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of bannedIdentityPatterns) {
        expect(
          content.match(pattern),
          `Planner service file ${path.relative(rootDir, filePath)} still carries fabricated-identity code matching ${pattern}`,
        ).toBeNull();
      }
    }

    // Persistence columns are TEXT keys, never UUID curriculum identity.
    const migrate = fs.readFileSync(
      path.join(rootDir, "services/planner-api/src/db/migrate.ts"),
      "utf-8",
    );
    expect(migrate).toMatch(/subject_key TEXT/);
    expect(migrate).toMatch(/topic_key TEXT/);
    expect(migrate).not.toMatch(/subject_id UUID/);
    expect(migrate).not.toMatch(/topic_id UUID/);

    const pgRepo = fs.readFileSync(
      path.join(rootDir, "services/planner-api/src/adapters/postgres-planner-repository.ts"),
      "utf-8",
    );
    expect(pgRepo).not.toMatch(/subject_id|topic_id/);
    expect(pgRepo).toMatch(/subject_key/);
  });

  it("PLANNER-DB-UNBLOCK-A: Planner curriculum resolution is @kpss/curriculum-backed, never the Content API/catalog", () => {
    const plannerFiles = getAllTsFiles(path.join(rootDir, "services/planner-api/src"));

    for (const filePath of plannerFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      // The Content service is a game-question catalog, not the curriculum taxonomy.
      expect(
        content.match(/from\s+["']@kpss\/study-content/),
        `${path.relative(rootDir, filePath)} imports the game-question catalog for curriculum identity`,
      ).toBeNull();
      expect(
        content.match(/content-client|ContentServiceClient/),
        `${path.relative(rootDir, filePath)} calls the Content API for curriculum identity`,
      ).toBeNull();
    }

    const providers = fs.readFileSync(
      path.join(rootDir, "services/planner-api/src/adapters/providers.ts"),
      "utf-8",
    );
    expect(providers).toMatch(/from\s+["']@kpss\/curriculum["']/);
    expect(providers).toMatch(/CanonicalPlannerCurriculumProvider/);
  });

  it("CURRICULUM-IDENTITY-FOUNDATION-A: @kpss/curriculum is a generated projection of the single authored source", async () => {
    const dataFile = path.join(rootDir, "packages/curriculum/src/data/curriculum-data.ts");
    const content = fs.readFileSync(dataFile, "utf-8");
    expect(content).toMatch(/AUTO-GENERATED from docs\/master-program\/KPSS_OS_topics_v1_0\.json/);
    expect(content).toMatch(/DO NOT EDIT MANUALLY/);

    const { projectCurriculum, renderCurriculumDataFile } = await import(
      "../../scripts/generate-curriculum.js"
    );
    expect(renderCurriculumDataFile(projectCurriculum())).toBe(content);

    const { CANONICAL_SUBJECTS, CANONICAL_TOPICS } = await import("@kpss/curriculum");
    expect(CANONICAL_SUBJECTS.length).toBe(6);
    expect(CANONICAL_TOPICS.length).toBe(104);
  });

  it("CURRICULUM-IDENTITY-FOUNDATION-A: @kpss/curriculum has no cross-service DB / framework dependencies", () => {
    const curriculumFiles = getAllTsFiles(path.join(rootDir, "packages/curriculum/src"));
    const illegalPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']drizzle-orm/,
      /from\s+["']postgres["']/,
      /from\s+["']react/,
      /from\s+["']next/,
      /from\s+["']@kpss\/(planner-api|progress-api|settings-api|content-api)/,
    ];
    for (const filePath of curriculumFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        expect(
          content.match(pattern),
          `@kpss/curriculum file ${path.relative(rootDir, filePath)} has an illegal dependency matching ${pattern}`,
        ).toBeNull();
      }
    }
  });

  it("PLANNER-SERVICE-CLOSE-A: Production Planner app wires real HTTP providers (HttpPlannerSettingsProvider & HttpPlannerProgressProvider)", async () => {
    const { createPlannerApp } = await import("../../services/planner-api/src/app.js");
    const { HttpPlannerSettingsProvider, HttpPlannerProgressProvider } = await import(
      "../../services/planner-api/src/adapters/providers.js"
    );

    const app = createPlannerApp({
      config: {
        environment: "production",
        settingsApiBaseUrl: "http://127.0.0.1:3008",
        progressApiBaseUrl: "http://127.0.0.1:3005",
      },
      dbClient: {} as unknown as import("postgres").Sql,
    });

    expect(app.settingsProvider).toBeInstanceOf(HttpPlannerSettingsProvider);
    expect(app.progressProvider).toBeInstanceOf(HttpPlannerProgressProvider);
  });

  it("PLANNER-SERVICE-CLOSE-A: Canonical study program is exactly 82 days and 399 tasks with NO 110-day assumption", async () => {
    const { CANONICAL_MASTER_PROGRAM, TOTAL_PROGRAM_DAYS, TOTAL_PROGRAM_TASKS, EXAM_DATE, PROGRAM_FIRST_DATE } =
      await import("../../packages/planner-program/src/index.js");

    expect(TOTAL_PROGRAM_DAYS).toBe(82);
    expect(TOTAL_PROGRAM_TASKS).toBe(399);
    expect(CANONICAL_MASTER_PROGRAM.days.length).toBe(82);
    expect(CANONICAL_MASTER_PROGRAM.days[0].date).toBe("2026-07-15");
    expect(CANONICAL_MASTER_PROGRAM.days[81].date).toBe("2026-10-04");
    expect(PROGRAM_FIRST_DATE).toBe("2026-07-15");
    expect(EXAM_DATE).toBe("2026-10-04");

    const totalCalculatedTasks = CANONICAL_MASTER_PROGRAM.days.reduce(
      (acc, d) => acc + d.tasks.length,
      0
    );
    expect(totalCalculatedTasks).toBe(399);
  });

  // ==========================================================================
  // PLANNER-CUTOVER-A
  // ==========================================================================

  /**
   * PLANNER-CUTOVER-CLOSE-A — the ONLY code allowed to name Core program_days /
   * tasks: historical schema / migrations / seed / build utilities (not runtime)
   * and @deprecated LEGACY rollback code that is unreachable from any runtime
   * entry point (kept for rollback + gated legacy tests). data-export.ts and
   * data-import.ts are NOT here any more — the backup path is fully cut over.
   */
  const CORE_PLANNER_ALLOWLIST = [
    "src/db/",
    "src/application/program.ts",
    "src/application/tasks.ts",
    "src/application/task-schemas.ts",
    "src/application/program-provisioning.ts",
    "src/application/study-sessions.ts",
    "src/application/exams.ts",
    "src/application/legacy-resnapshot-inputs.ts",
  ];

  function plannerCutoverRuntimeFiles(): string[] {
    const roots = [
      path.join(rootDir, "src/actions"),
      path.join(rootDir, "src/app"),
      path.join(rootDir, "src/application"),
      path.join(rootDir, "src/lib"),
    ];
    return roots
      .flatMap((r) => getAllTsFiles(r))
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .filter((f) => !/[\\/]__tests__[\\/]/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => {
        const rel = path.relative(rootDir, f).replace(/\\/g, "/");
        return !CORE_PLANNER_ALLOWLIST.some((allow) => rel.startsWith(allow) || rel === allow);
      });
  }

  it("PLANNER-CUTOVER-A: normal runtime code does NOT import the Core program_days / tasks schema", () => {
    const illegal = [
      /from\s+["'][^"']*\/db\/schema[^"']*["'][^;]*\b(programDays|tasks)\b/,
      /import\s*\{[^}]*\b(programDays|tasks)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/,
    ];
    for (const filePath of plannerCutoverRuntimeFiles()) {
      const content = fs.readFileSync(filePath, "utf-8");
      // only care about lines that actually import the drizzle schema
      if (!/\/db\/schema/.test(content)) continue;
      for (const pattern of illegal) {
        expect(
          content.match(pattern),
          `${path.relative(rootDir, filePath)} imports the Core programDays/tasks schema`,
        ).toBeNull();
      }
    }
  });

  it("PLANNER-CUTOVER-A: normal runtime code issues ZERO direct SQL against Core program_days / tasks", () => {
    const illegal = [
      /\bfrom\s+program_days\b/i,
      /\bjoin\s+program_days\b/i,
      /\binto\s+program_days\b/i,
      /\bupdate\s+program_days\b/i,
      /\bfrom\s+tasks\s+(t\b|where|order|group|join|left|as)/i,
      /\bjoin\s+tasks\b/i,
      /\binsert\s+into\s+tasks\b/i,
      /\bupdate\s+tasks\s+set\b/i,
    ];
    for (const filePath of plannerCutoverRuntimeFiles()) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegal) {
        expect(
          content.match(pattern),
          `${path.relative(rootDir, filePath)} issues direct SQL against Core program_days/tasks matching ${pattern}`,
        ).toBeNull();
      }
    }
  });

  it("PLANNER-CUTOVER-A: PlannerServiceClient is the transport; no physical Planner URL in client/browser code", () => {
    const clientFiles = getAllTsFiles(path.join(rootDir, "src")).filter((f) => {
      const c = fs.readFileSync(f, "utf-8");
      return /^"use client"|^'use client'/m.test(c);
    });
    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(/PLANNER_API_BASE_URL|NEXT_PUBLIC_PLANNER|:3009|planner-api:/),
        `client component ${path.relative(rootDir, filePath)} references a physical Planner URL`,
      ).toBeNull();
      expect(
        content.match(/from\s+["']@\/lib\/api-edge\/planner-client["']/),
        `client component ${path.relative(rootDir, filePath)} imports the server-only planner client`,
      ).toBeNull();
    }
    // The server transport must NOT expose a NEXT_PUBLIC (browser) planner URL.
    const plannerClient = fs.readFileSync(
      path.join(rootDir, "src/lib/api-edge/planner-client.ts"),
      "utf-8",
    );
    expect(plannerClient).toMatch(/import "server-only"|process\.env\.PLANNER_API_BASE_URL/);
    expect(plannerClient).not.toMatch(/NEXT_PUBLIC_PLANNER/);
  });

  it("PLANNER-CUTOVER-A: daily_metrics compatibility code reads NO Core program_days / tasks / study_sessions", () => {
    const files = [
      "src/application/daily-metrics.ts",
      "src/lib/resnapshot-inputs.ts",
      "src/lib/temporary-daily-metrics-compat.ts",
      "src/lib/temporary-progress-planner-reconcile.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(rootDir, rel), "utf-8");
      for (const pattern of [
        /\bfrom\s+program_days\b/i,
        /\bfrom\s+tasks\b/i,
        /\bfrom\s+study_sessions\b/i,
        /\bjoin\s+program_days\b/i,
        /\bjoin\s+tasks\b/i,
        // daily-metrics.ts legitimately imports { dailyMetrics } (the compat
        // table it owns) — only the Planner/Progress table symbols are banned.
        /import\s*\{[^}]*\b(programDays|tasks|studySessions|userTopicProgress|srItems)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/,
      ]) {
        expect(content.match(pattern), `${rel} matches forbidden ${pattern}`).toBeNull();
      }
    }
    // The two compat seams are genuinely split.
    const reconcile = fs.readFileSync(
      path.join(rootDir, "src/lib/temporary-progress-planner-reconcile.ts"),
      "utf-8",
    );
    expect(reconcile).not.toMatch(/resnapshot|daily_metrics|dailyMetrics/i);
    const metricsCompat = fs.readFileSync(
      path.join(rootDir, "src/lib/temporary-daily-metrics-compat.ts"),
      "utf-8",
    );
    expect(metricsCompat).not.toMatch(/reconcileTasks|setTaskStatus|carryOver/);
    expect(fs.existsSync(path.join(rootDir, "src/lib/temporary-progress-planner-compat.ts"))).toBe(false);
  });

  it("PLANNER-CUTOVER-A: nightly cron does NOT directly mutate Core program_days / tasks", () => {
    const cron = fs.readFileSync(path.join(rootDir, "src/application/cron.ts"), "utf-8");
    expect(cron).not.toMatch(/tx\.insert\(tasks\)|tx\.update\(tasks\)|tx\.insert\(programDays\)|tx\.update\(programDays\)/);
    expect(cron).not.toMatch(/import\s*\{[^}]*\b(programDays|tasks)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/);
    expect(cron).toMatch(/plannerServiceClient\.system(Carryover|Seal|AppendTask)/);
  });

  it("PLANNER-CUTOVER-CLOSE-A: the backup path (data-export / data-import) is fully cut over — zero Core program_days / tasks", () => {
    for (const rel of ["src/application/data-export.ts", "src/application/data-import.ts"]) {
      const content = fs.readFileSync(path.join(rootDir, rel), "utf-8");
      expect(
        content.match(/import\s*\{[^}]*\b(programDays|tasks)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/),
        `${rel} still imports the Core programDays/tasks schema`,
      ).toBeNull();
      for (const pattern of [
        /\bfrom\s+program_days\b/i,
        /\bfrom\s+tasks\s+(where|order|group|join|left|as|t\b)/i,
        /\binto\s+program_days\b/i,
        /\binsert\s+into\s+tasks\b/i,
        /\.from\(programDays\)/,
        /\.from\(tasks\)/,
        /\.insert\(programDays\)/,
        /\.insert\(tasks\)/,
      ]) {
        expect(content.match(pattern), `${rel} still touches Core program_days/tasks (${pattern})`).toBeNull();
      }
      // Planner slice of the backup goes through the service.
      expect(content).toMatch(/plannerServiceClient\.(exportProgram|importProgram|getProgramOverview)/);
    }
    // Import validates canonical curriculum identity and never persists a UUID.
    const importSrc = fs.readFileSync(path.join(rootDir, "src/application/data-import.ts"), "utf-8");
    expect(importSrc).toMatch(/@kpss\/curriculum/);
    expect(importSrc).toMatch(/subjectKey/);
  });

  // ==========================================================================
  // SETTINGS-CUTOVER-A
  // ==========================================================================

  const CORE_SETTINGS_ALLOWLIST = [
    "src/db/",
    "src/application/program-provisioning.ts",
  ];

  function settingsCutoverRuntimeFiles(): string[] {
    const roots = [
      path.join(rootDir, "src/actions"),
      path.join(rootDir, "src/app"),
      path.join(rootDir, "src/application"),
      path.join(rootDir, "src/lib"),
    ];
    return roots
      .flatMap((r) => getAllTsFiles(r))
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .filter((f) => !/[\\/]__tests__[\\/]/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => {
        const rel = path.relative(rootDir, f).replace(/\\/g, "/");
        return !CORE_SETTINGS_ALLOWLIST.some((allow) => rel.startsWith(allow) || rel === allow);
      });
  }

  it("SETTINGS-CUTOVER-A: normal runtime code does NOT import the Core settings schema", () => {
    const illegal = [
      /from\s+["'][^"']*\/db\/schema[^"']*["'][^;]*\bsettings\b/,
      /import\s*\{[^}]*\bsettings\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/,
    ];
    for (const filePath of settingsCutoverRuntimeFiles()) {
      const content = fs.readFileSync(filePath, "utf-8");
      if (!/\/db\/schema/.test(content)) continue;
      for (const pattern of illegal) {
        expect(
          content.match(pattern),
          `${path.relative(rootDir, filePath)} imports the Core settings schema`,
        ).toBeNull();
      }
    }
  });

  it("SETTINGS-CUTOVER-A: normal runtime code issues ZERO direct SQL against Core settings", () => {
    const illegal = [
      /\bfrom\s+settings\b/i,
      /\bjoin\s+settings\b/i,
      /\binto\s+settings\b/i,
      /\bupdate\s+settings\b/i,
      /\bdelete\s+from\s+settings\b/i,
    ];
    for (const filePath of settingsCutoverRuntimeFiles()) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegal) {
        expect(
          content.match(pattern),
          `${path.relative(rootDir, filePath)} issues direct SQL against Core settings matching ${pattern}`,
        ).toBeNull();
      }
    }
  });

  it("SETTINGS-CUTOVER-A: SettingsServiceClient is the transport; no physical Settings URL in client/browser code", () => {
    const clientFiles = getAllTsFiles(path.join(rootDir, "src")).filter((f) => {
      const c = fs.readFileSync(f, "utf-8");
      return /^"use client"|^'use client'/m.test(c);
    });
    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(/SETTINGS_API_BASE_URL|NEXT_PUBLIC_SETTINGS|:3008|settings-api:/),
        `client component ${path.relative(rootDir, filePath)} references a physical Settings URL`,
      ).toBeNull();
      expect(
        content.match(/from\s+["']@\/lib\/api-edge\/settings-client["']/),
        `client component ${path.relative(rootDir, filePath)} imports the server-only settings client`,
      ).toBeNull();
    }
    const settingsClient = fs.readFileSync(
      path.join(rootDir, "src/lib/api-edge/settings-client.ts"),
      "utf-8",
    );
    expect(settingsClient).toMatch(/import "server-only"|process\.env\.SETTINGS_API_BASE_URL/);
    expect(settingsClient).not.toMatch(/NEXT_PUBLIC_SETTINGS/);
  });

  it("SETTINGS-CUTOVER-A: nightly cron does NOT directly mutate or read Core settings", () => {
    const cron = fs.readFileSync(path.join(rootDir, "src/application/cron.ts"), "utf-8");
    expect(cron).not.toMatch(/tx\.insert\(settings\)|tx\.update\(settings\)|tx\.delete\(settings\)/);
    expect(cron).not.toMatch(/import\s*\{[^}]*\bsettings\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/);
    expect(cron).toMatch(/settingsServiceClient\.system(GetSettings|GetRefreshCandidates|MarkRefreshAttempt|MarkRefreshSuccess)/);
  });

  it("SETTINGS-CUTOVER-A: the backup path (data-export / data-import) is fully cut over — zero Core settings", () => {
    for (const rel of ["src/application/data-export.ts", "src/application/data-import.ts"]) {
      const content = fs.readFileSync(path.join(rootDir, rel), "utf-8");
      expect(
        content.match(/import\s*\{[^}]*\bsettings\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/),
        `${rel} still imports the Core settings schema`,
      ).toBeNull();
      for (const pattern of [
        /\bfrom\s+settings\b/i,
        /\binto\s+settings\b/i,
        /\.from\(settings\)/,
        /\.insert\(settings\)/,
        /\.update\(settings\)/,
      ]) {
        expect(content.match(pattern), `${rel} still touches Core settings (${pattern})`).toBeNull();
      }
      expect(content).toMatch(/settingsServiceClient\.(exportSettings|importSettings)/);
    }
  });

  it("SETTINGS-CUTOVER-A: program-provisioning.ts is unreachable from active normal runtime", () => {
    const runtimeFiles = settingsCutoverRuntimeFiles();
    for (const filePath of runtimeFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(/from\s+["'][^"']*program-provisioning["']/),
        `${path.relative(rootDir, filePath)} imports legacy program-provisioning`,
      ).toBeNull();
      expect(
        content.match(/import\s*\{[^}]*\b(ensureProgramProvisionedCore|isProvisioningComplete)\b[^}]*\}\s*from/),
        `${path.relative(rootDir, filePath)} imports legacy program-provisioning symbols`,
      ).toBeNull();
    }
  });

  // ==========================================================================
  // PROGRESS-RESIDUAL-CUTOVER-A
  // ==========================================================================

  const CORE_PROGRESS_ALLOWLIST = [
    "src/db/",
    "src/lib/temporary-daily-metrics-compat.ts",
    "src/lib/import-resnapshot-inputs.ts",
    "src/application/legacy-resnapshot-inputs.ts",
    "src/application/study-sessions.ts",
    "src/application/topics.ts",
    "src/application/sr.ts",
    "src/application/wrong-answers.ts",
    "src/application/wrong-answer-photo.ts",
    "src/application/workbook.ts",
    "src/application/social/",
  ];







  function progressCutoverRuntimeFiles(): string[] {
    const roots = [
      path.join(rootDir, "src/actions"),
      path.join(rootDir, "src/app"),
      path.join(rootDir, "src/application"),
      path.join(rootDir, "src/lib"),
    ];
    return roots
      .flatMap((r) => getAllTsFiles(r))
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .filter((f) => !/[\\/]__tests__[\\/]/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => {
        const rel = path.relative(rootDir, f).replace(/\\/g, "/");
        return !CORE_PROGRESS_ALLOWLIST.some((allow) => rel.startsWith(allow) || rel === allow);
      });
  }

  it("PROGRESS-RESIDUAL-CUTOVER-A: normal runtime code does NOT import Core progress tables", () => {
    const tables = ["studySessions", "wrongAnswers", "srItems", "srReviews", "userTopicProgress"];
    for (const table of tables) {
      const illegal = new RegExp(`import\\s*\\{[^}]*\\b${table}\\b[^}]*\\}\\s*from\\s+["'][^"']*\\/db\\/schema`);
      for (const filePath of progressCutoverRuntimeFiles()) {
        const content = fs.readFileSync(filePath, "utf-8");
        if (!/\/db\/schema/.test(content)) continue;
        expect(
          content.match(illegal),
          `${path.relative(rootDir, filePath)} imports the Core ${table} schema`,
        ).toBeNull();
      }
    }
  });

  it("PROGRESS-RESIDUAL-CUTOVER-A: normal runtime code issues ZERO direct SQL against Core progress tables", () => {
    const tables = ["study_sessions", "wrong_answers", "sr_items", "sr_reviews", "user_topic_progress"];
    for (const table of tables) {
      const illegal = [
        new RegExp(`\\bfrom\\s+${table}\\b`, "i"),
        new RegExp(`\\bjoin\\s+${table}\\b`, "i"),
        new RegExp(`\\binto\\s+${table}\\b`, "i"),
        new RegExp(`\\bupdate\\s+${table}\\b`, "i"),
        new RegExp(`\\bdelete\\s+from\\s+${table}\\b`, "i"),
      ];
      for (const filePath of progressCutoverRuntimeFiles()) {
        const content = fs.readFileSync(filePath, "utf-8");
        for (const pattern of illegal) {
          expect(
            content.match(pattern),
            `${path.relative(rootDir, filePath)} issues direct SQL against Core ${table} matching ${pattern}`,
          ).toBeNull();
        }
      }
    }
  });

  it("PROGRESS-RESIDUAL-CUTOVER-A: Progress API service MUST NOT import Core DB clients, Drizzle schemas, or Server Actions", () => {
    const progressApiSrc = path.join(rootDir, "services/progress-api/src");
    const progressFiles = getAllTsFiles(progressApiSrc);

    expect(progressFiles.length).toBeGreaterThan(0);

    const illegalPatterns = [
      /from\s+["']@\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']drizzle-orm/,
    ];

    for (const filePath of progressFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `File ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("PROGRESS-RESIDUAL-CUTOVER-A: ProgressServiceClient is the transport; no physical Progress URL in client/browser code", () => {
    const clientFiles = getAllTsFiles(path.join(rootDir, "src")).filter((f) => {
      const c = fs.readFileSync(f, "utf-8");
      return /^"use client"|^'use client'/m.test(c);
    });
    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(/PROGRESS_API_BASE_URL|NEXT_PUBLIC_PROGRESS|:3005|progress-api:/),
        `client component ${path.relative(rootDir, filePath)} references a physical Progress URL`,
      ).toBeNull();
    }
  });

  it("PROGRESS-RESIDUAL-CUTOVER-A: the backup path (data-export / data-import) is fully cut over — zero Core progress tables", () => {
    for (const rel of ["src/application/data-export.ts", "src/application/data-import.ts"]) {
      const content = fs.readFileSync(path.join(rootDir, rel), "utf-8");
      expect(
        content.match(/import\s*\{[^}]*\b(studySessions|wrongAnswers|srItems|srReviews|userTopicProgress)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/),
        `${rel} still imports Core progress tables from schema`,
      ).toBeNull();
      expect(content).toMatch(/progressServiceClient\.(exportProgress|importProgress)/);
    }
  });

  it("INSIGHTS-DB-FOUNDATION-A: Analytics DB migration creates ONLY insights — zero cross-service tables, zero FKs, no auth.users", () => {
    const migrate = fs.readFileSync(
      path.join(rootDir, "services/analytics-api/src/db/migrate.ts"),
      "utf-8",
    );
    const createdTables = [...migrate.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)].map((m) => m[1]);
    expect(createdTables.sort()).toEqual(["insights"]);

    for (const forbidden of [
      /CREATE TABLE[^;]*\bsubjects\b/i,
      /CREATE TABLE[^;]*\btopics\b/i,
      /CREATE TABLE[^;]*\bprofiles\b/i,
      /CREATE TABLE[^;]*\bprogram_days\b/i,
      /CREATE TABLE[^;]*\btasks\b/i,
      /CREATE TABLE[^;]*\bstudy_sessions\b/i,
      /CREATE TABLE[^;]*\bsettings\b/i,
      /CREATE TABLE[^;]*\bdaily_metrics\b/i,
    ]) {
      expect(migrate.match(forbidden), `analytics migrate.ts creates a forbidden table matching ${forbidden}`).toBeNull();
    }
    expect(migrate).not.toMatch(/FOREIGN KEY\s*\(/i);
    expect(migrate).not.toMatch(/REFERENCES\s+[\w.]+\s*\(/i);
    expect(migrate).not.toMatch(/REFERENCES\s+auth\.users/i);
  });

  it("INSIGHTS-DB-FOUNDATION-A: PostgresInsightsRepository queries the insights table ONLY", () => {
    const repo = fs.readFileSync(
      path.join(rootDir, "services/analytics-api/src/adapters/postgres-insights-repository.ts"),
      "utf-8",
    );
    for (const pattern of [
      /\bfrom\s+subjects\b/i,
      /\bfrom\s+topics\b/i,
      /\bfrom\s+profiles\b/i,
      /\bfrom\s+program_days\b/i,
      /\bfrom\s+tasks\b/i,
      /\bfrom\s+study_sessions\b/i,
      /\bfrom\s+settings\b/i,
      /\bfrom\s+daily_metrics\b/i,
      /\bjoin\s+subjects\b/i,
      /\bjoin\s+topics\b/i,
    ]) {
      expect(repo.match(pattern), `PostgresInsightsRepository queries a non-insights table matching ${pattern}`).toBeNull();
    }
  });

  it("INSIGHTS-DB-FOUNDATION-A: Analytics DB client / migrate use ANALYTICS_DATABASE_URL ONLY — no Core / sibling fallback", () => {
    const dbFiles = getAllTsFiles(path.join(rootDir, "services/analytics-api/src/db"));
    expect(dbFiles.length).toBeGreaterThan(0);

    const illegalEnv =
      /process\.env\.(DATABASE_URL|TEST_DATABASE_URL|GAME_DATABASE_URL|SOCIAL_DATABASE_URL|PROGRESS_DATABASE_URL|PLANNER_DATABASE_URL|SETTINGS_DATABASE_URL|EXAMS_DATABASE_URL)(?!_)/;

    for (const filePath of dbFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      expect(
        content.match(illegalEnv),
        `${path.relative(rootDir, filePath)} references a non-Analytics database URL`,
      ).toBeNull();
      expect(content).toMatch(/ANALYTICS_DATABASE_URL/);
    }
  });

  // ==========================================================================
  // INSIGHTS-CUTOVER-A — the persisted rule-engine `insights` table is served
  // from the Standalone Analytics service. Core `insights` stays physically
  // present (legacy / rollback only) but ZERO runtime code reads or writes it.
  // ==========================================================================

  it("INSIGHTS-CUTOVER-A: Analytics runtime resolves PostgresInsightsRepository fail-closed on ANALYTICS_DATABASE_URL — never Core, never in-memory", () => {
    const app = fs.readFileSync(path.join(rootDir, "services/analytics-api/src/app.ts"), "utf-8");
    expect(app).toMatch(/createPostgresInsightsRepository/);
    // fail-closed: a non-test boot with neither an injected repo nor a DB URL throws
    expect(app).toMatch(/ANALYTICS_DATABASE_URL is required/);
    expect(app).not.toMatch(/createInMemoryInsightsRepository/);
    // no Core DATABASE_URL fallback anywhere in the service runtime
    const runtime = getAllTsFiles(path.join(rootDir, "services/analytics-api/src")).filter(
      (f) => !/__tests__|\.test\.ts$/.test(f),
    );
    for (const f of runtime) {
      const c = fs.readFileSync(f, "utf-8");
      expect(
        c.match(/process\.env\.(DATABASE_URL|TEST_DATABASE_URL|PROGRESS_DATABASE_URL|PLANNER_DATABASE_URL|SETTINGS_DATABASE_URL)(?!_)/),
        `${path.relative(rootDir, f)} references a non-Analytics database URL`,
      ).toBeNull();
    }
  });

  it("INSIGHTS-CUTOVER-A: zero Core `insights` table access in Next runtime (app / actions / application / lib)", () => {
    const runtimeRoots = ["src/app", "src/actions", "src/application", "src/lib"].map((r) => path.join(rootDir, r));
    const files = runtimeRoots.flatMap((r) => getAllTsFiles(r)).filter((f) => !/__tests__|\.test\.tsx?$/.test(f));

    const drizzleAccess = /\b(from|insert|update|delete)\s*\(\s*insights\s*[),]/;
    const schemaImport = /import\s*(?:type\s*)?\{[^}]*\binsights\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/;
    const rawSql = /\b(from|into|update|delete\s+from)\s+insights\b/i;

    for (const f of files) {
      const rel = path.relative(rootDir, f);
      const c = fs.readFileSync(f, "utf-8");
      expect(c.match(schemaImport), `${rel} imports the Core \`insights\` table from db/schema`).toBeNull();
      expect(c.match(drizzleAccess), `${rel} runs a drizzle query against the Core \`insights\` table`).toBeNull();
      expect(c.match(rawSql), `${rel} runs raw SQL against the Core \`insights\` table`).toBeNull();
    }
  });

  it("INSIGHTS-CUTOVER-A: the insight consumers route through analyticsServiceClient", () => {
    const cron = fs.readFileSync(path.join(rootDir, "src/application/cron.ts"), "utf-8");
    expect(cron).toMatch(/analyticsServiceClient\.systemReconcileInsights/);

    const dash = fs.readFileSync(path.join(rootDir, "src/app/(app)/dashboard-data.ts"), "utf-8");
    expect(dash).toMatch(/analyticsServiceClient\.listActiveInsights/);

    for (const rel of ["src/application/data-export.ts", "src/application/data-import.ts"]) {
      const c = fs.readFileSync(path.join(rootDir, rel), "utf-8");
      expect(c, `${rel} does not route insights backup through the Analytics service`).toMatch(
        /analyticsServiceClient\.(exportInsightsBackup|importInsightsBackup)/,
      );
    }

    const actions = fs.readFileSync(path.join(rootDir, "src/actions/insights.ts"), "utf-8");
    expect(actions).toMatch(/analyticsServiceClient\.(markInsightRead|archiveInsight)/);
  });

  it("INSIGHTS-CUTOVER-A: analytics-client is server-only and never leaks the physical URL / service secret to the browser", () => {
    const client = fs.readFileSync(path.join(rootDir, "src/lib/api-edge/analytics-client.ts"), "utf-8");
    expect(client).toMatch(/^import "server-only";/m);

    const clientComponents = getAllTsFiles(path.join(rootDir, "src")).filter((f) => {
      const c = fs.readFileSync(f, "utf-8");
      return /^["']use client["']/m.test(c);
    });
    for (const f of clientComponents) {
      const c = fs.readFileSync(f, "utf-8");
      expect(
        c.match(/ANALYTICS_SERVICE_SECRET|ANALYTICS_API_BASE_URL|analytics-api:|:3006\b/),
        `client component ${path.relative(rootDir, f)} references a physical Analytics URL / secret`,
      ).toBeNull();
    }
  });

  it("INSIGHTS-CUTOVER-A: the Analytics internal insight routes are service-authenticated (fail-closed)", () => {
    const internal = fs.readFileSync(
      path.join(rootDir, "services/analytics-api/src/routes/internal-insights.ts"),
      "utf-8",
    );
    // every route handler in the file guards with requireServiceAuth
    const handlers = internal.match(/server\.(get|post|put|delete)\(/g) ?? [];
    expect(handlers.length).toBeGreaterThan(0);
    expect((internal.match(/requireServiceAuth\(ctx, serviceSecret\)/g) ?? []).length).toBe(handlers.length);
  });

});



