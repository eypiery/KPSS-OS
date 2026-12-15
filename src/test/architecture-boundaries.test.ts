import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  canonicalMigrationStates,
  domainDefinitions,
  auditDbConnectionAccess,
  checkCoreRuntimeBoundaries,
  dbConnectionAccessExceptions,
  dbConnectionOwnership,
  migrationGovernance,
  residualCoreTables,
  allowedLegacyFiles,
  allServiceDbUrls,
  getAllTsFiles,
  validateMigrationGovernance,
} from "../../scripts/check-core-runtime-boundaries";
import {
  MIGRATION_CONTEXT_KEYS,
  MIGRATION_STATES,
} from "../lib/migration";

// ============================================================================
// ARCHITECTURE BOUNDARIES TEST SUITE
// ============================================================================

const rootDir = path.resolve(__dirname, "../..");

/** W11-R (WAVE11 §3.2, D-W11-15) — the three exact files that may name the platform event backbone URL. */
const W11R_BACKBONE_CONFIG_FILES = [
  "services/game-api/src/events/platform-relay-config.ts",
  "services/social-api/src/events/platform-relay-config.ts",
  "services/notifications-api/src/backbone/consumer-config.ts",
] as const;

/**
 * Collects active runtime files from src/app, src/actions, src/application, src/lib.
 * Excludes test files and files matching the provided allowlist paths.
 */
function getRuntimeFiles(allowlist: string[]): string[] {
  const roots = [
    path.join(rootDir, "src/actions"),
    path.join(rootDir, "src/app"),
    path.join(rootDir, "src/application"),
    path.join(rootDir, "src/lib"),
  ];
  return roots
    .flatMap((r) => getAllTsFiles(r))
    .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
    .filter((f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter((f) => {
      const rel = path.relative(rootDir, f).replace(/\\/g, "/");
      return !allowlist.some((allow) => rel.startsWith(allow) || rel === allow);
    });
}

/**
 * Collect all "use client" files under src/.
 */
function getClientComponentFiles(): string[] {
  return getAllTsFiles(path.join(rootDir, "src")).filter((f) => {
    if (/[/\\]__tests__[/\\]/.test(f) || /\.test\.tsx?$/.test(f)) return false;
    const c = fs.readFileSync(f, "utf-8");
    return /^["']use client["']/m.test(c);
  });
}

let _clientComponentFiles: string[] | null = null;
function clientComponentFiles(): string[] {
  if (!_clientComponentFiles) {
    _clientComponentFiles = getClientComponentFiles();
  }
  return _clientComponentFiles;
}

describe("Architecture Boundaries & Anti-Corruption Layer Guards", () => {
  // ==========================================================================
  // SECTION 0: M8 MIGRATION GOVERNANCE STATE MACHINE
  // ==========================================================================

  describe("M8 migration governance state machine", () => {
    const expectedMigrationStates = [
      "LEGACY_AUTHORITY",
      "TARGET_BOOTSTRAPPING",
      "BACKFILLING",
      "SHADOWING",
      "READY_FOR_CUTOVER",
      "TARGET_AUTHORITY",
      "STABILIZING",
      "LEGACY_READ_ONLY",
      "LEGACY_RETIRED",
    ];

    it("exposes exactly the canonical nine MigrationState values", () => {
      expect(canonicalMigrationStates).toEqual(expectedMigrationStates);
      expect(canonicalMigrationStates).toBe(MIGRATION_STATES);
    });

    it("rejects empty, undefined, or non-canonical MigrationState values", () => {
      expect(validateMigrationGovernance()).toEqual([]);

      const invalidGovernance = {
        missing: {
          label: "Missing State",
          targetRuntime: "node",
          currentAuthority: "legacy",
          notes: "invalid test fixture",
        },
        empty: {
          label: "Empty State",
          targetRuntime: "node",
          migrationState: "",
          currentAuthority: "legacy",
          notes: "invalid test fixture",
        },
        invented: {
          label: "Invented State",
          targetRuntime: "node",
          migrationState: "HALF_MIGRATED",
          currentAuthority: "legacy",
          notes: "invalid test fixture",
        },
      };

      expect(validateMigrationGovernance(invalidGovernance)).toEqual([
        "missing: migrationState is required",
        "empty: migrationState is required",
        "invented: migrationState 'HALF_MIGRATED' is not canonical",
      ]);
    });

    it("represents every canonical bounded context with an explicit canonical MigrationState", () => {
      const expectedContextKeys = [
        "account-lifecycle",
        "preparation",
        "exam-catalog",
        "curriculum-registry",
        "knowledge-engine",
        "question-bank",
        "learning",
        "planner",
        "assessment",
        "content-delivery",
        "ai-platform",
        "social",
        "notifications",
        "game-core",
        "preferences",
        "external-integrations",
        "realtime-game",
      ];

      expect(Object.keys(migrationGovernance).sort()).toEqual([...expectedContextKeys].sort());

      for (const contextKey of expectedContextKeys) {
        const context = migrationGovernance[contextKey];
        expect(context, `${contextKey} must be represented in migrationGovernance`).toBeDefined();
        expect(context.migrationState, `${contextKey} must have a non-empty migrationState`).toBeTruthy();
        expect(
          canonicalMigrationStates.includes(context.migrationState),
          `${contextKey} uses non-canonical migration state ${context.migrationState}`,
        ).toBe(true);
      }
    });

    it("keeps migration governance machine-readable and linked to real extraction domains where referenced", () => {
      expect(() => JSON.stringify(migrationGovernance)).not.toThrow();

      for (const [contextKey, context] of Object.entries(migrationGovernance)) {
        expect(typeof context.label, `${contextKey} label must be machine-readable text`).toBe("string");
        expect(["spring", "node", "go"]).toContain(context.targetRuntime);
        expect(typeof context.currentAuthority, `${contextKey} currentAuthority must be machine-readable text`).toBe("string");
        expect(typeof context.notes, `${contextKey} notes must be machine-readable text`).toBe("string");

        if (context.domainDefinitionKey) {
          expect(
            domainDefinitions[context.domainDefinitionKey],
            `${contextKey} references missing domainDefinitions.${context.domainDefinitionKey}`,
          ).toBeDefined();
          expect(context.currentExtractionStatus).toBe(domainDefinitions[context.domainDefinitionKey].status);
        }
      }
    });

    it("keeps current Node extraction status distinct from target M8 authority state", () => {
      expect(domainDefinitions.planner.status).toBe("SEALED");
      expect(migrationGovernance.planner.migrationState).toBe("LEGACY_AUTHORITY");
      expect(domainDefinitions.progress.status).toBe("SEALED");
      expect(migrationGovernance.learning.migrationState).toBe("LEGACY_AUTHORITY");
      expect(domainDefinitions.exams.status).toBe("SEALED");
      expect(migrationGovernance.assessment.migrationState).toBe("LEGACY_AUTHORITY");
      expect(canonicalMigrationStates).not.toContain("SEALED");
      expect(canonicalMigrationStates).not.toContain("PARTIAL_RESIDUAL_GAP");
      expect(canonicalMigrationStates).not.toContain("ACTIVE_CORE_RESIDENT");
    });

    it("does not fabricate target migration progress before Spring/Go target migration begins", () => {
      const targetAuthorityContexts = Object.entries(migrationGovernance)
        .filter(([, context]) => context.migrationState === "TARGET_AUTHORITY")
        .map(([contextKey]) => contextKey);

      expect(targetAuthorityContexts).toEqual([]);
      expect(migrationGovernance["realtime-game"].targetRuntime).toBe("go");
      expect(migrationGovernance["realtime-game"].migrationState).toBe("LEGACY_AUTHORITY");
    });

    it("keeps the Wave 2 / 3 / 5 / 6 / 7 / 8 / 9 / 10 / 11 / 12 governance notes truthful: local Spring, Node and Go work exists, authority has not moved", () => {
      // W2-N2 / W3: the notes once said the Spring pilot "has not begun" / "has not been bootstrapped". Local,
      // non-authoritative Spring modules now exist, so those claims are stale — but nothing about them moved authority or
      // certified anything externally. The DEV_READY status a note states must be the one its wave's closure record states
      // (WAVE2_CLOSURE.md / WAVE3_CLOSURE.md / WAVE5_CLOSURE.md / WAVE6_CLOSURE.md / WAVE7_CLOSURE.md / WAVE8_CLOSURE.md / WAVE9_CLOSURE.md / WAVE10_CLOSURE.md / WAVE11_CLOSURE.md / WAVE12_CLOSURE.md), so the two cannot drift apart. A
      // record may say PASS only when its exit table holds no NOT MET row, and a note may never claim a closure the record
      // does not state. A record may say CLOSED only on top of PASS and only when its closure-approval decision is
      // recorded as decided; a carve-out named in the record's status line must be named by every note of that wave.
      // W6-O generalised this block once (Wave 6 brief C17 / C23); W7-O extends it to Wave 7 / learning; W8-O extends it to
      // Wave 8 / planner; W9-O extends it to Wave 9 / assessment; W10-O extends it to Wave 10 / ai-platform; W11-O extends it to Wave 11; W12-O extends it to Wave 12 / realtime-game + game-core. Its title must keep matching the W6-G / W7-G / W8-G locator
      // `^keeps the Wave .* governance notes truthful`.
      type GovernedWave = 2 | 3 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
      const closureApproval: Record<GovernedWave, string> = {
        2: "W2-OWN-4",
        3: "W3-OWN-5",
        5: "W5-OWN-1",
        6: "W6-OWN-1",
        7: "W7-OWN-1",
        8: "W8-OWN-3",
        9: "W9-OWN-CLOSURE",
        10: "W10-OWN-CLOSURE",
        11: "W11-OWN-12",
        12: "W12-OWN-CLOSURE",
      };
      const closure = (wave: GovernedWave): { status: string; closed: boolean; record: string } => {
        const record = fs.readFileSync(path.resolve(__dirname, `../../docs/architecture/WAVE${wave}_CLOSURE.md`), "utf-8");
        const match = new RegExp(`Wave ${wave} status: \`DEV_READY\` — ([A-Z]+)(, CLOSED)?`).exec(record);
        expect(match, `WAVE${wave}_CLOSURE.md must state the wave status`).not.toBeNull();
        return { status: match ? match[1] : "", closed: Boolean(match?.[2]), record };
      };
      // The CLASS cell (second column) of an exit row starts with the class, bold or plain; prose elsewhere in a row is not
      // a class. A NOT MET row, or a row whose reading still awaits reviewer / owner acceptance (PENDING_REVIEW), blocks PASS.
      const blockingExitRows = (record: string): string[] =>
        record.split(/\r?\n/).filter((line) => line.startsWith("| ") && /^\s*\**\s*(NOT MET|PENDING_REVIEW)\b/.test(line.split("|")[2] ?? ""));
      // A draft record marks every value only an evidence run can give as <<EV:...>>; a PASS record must have filled all of them.
      const evidencePlaceholderLines = (record: string): string[] => record.split(/\r?\n/).filter((line) => line.includes("<<EV:"));
      const governedWaves: readonly GovernedWave[] = [2, 3, 5, 6, 7, 8, 9, 10, 11, 12];
      for (const wave of governedWaves) {
        const { status, record } = closure(wave);
        if (status === "PASS") {
          expect(blockingExitRows(record), `WAVE${wave}_CLOSURE.md says PASS but still lists NOT MET / PENDING_REVIEW rows`).toEqual([]);
          expect(evidencePlaceholderLines(record), `WAVE${wave}_CLOSURE.md says PASS but still holds unfilled <<EV:...>> evidence placeholders`).toEqual([]);
        }
        // the guards must bite: the same record with a synthetic NOT MET / PENDING_REVIEW exit row or a leftover placeholder is refused
        expect(blockingExitRows(`${record}\n| Synthetic exit row | NOT MET | bite check |`).length).toBe(blockingExitRows(record).length + 1);
        expect(blockingExitRows(`${record}\n| Synthetic exit row | **PENDING_REVIEW (EV)** | bite check |`).length).toBe(blockingExitRows(record).length + 1);
        expect(evidencePlaceholderLines(`${record}\n| Synthetic value | \`<<EV:synthetic>>\` |`).length).toBe(evidencePlaceholderLines(record).length + 1);
      }
      const waveContexts: ReadonlyArray<readonly [string, GovernedWave]> = [
        ["account-lifecycle", 2],
        ["preparation", 3],
        ["exam-catalog", 3],
        ["curriculum-registry", 3],
        ["knowledge-engine", 5],
        ["question-bank", 5],
        ["content-delivery", 6],
        ["learning", 7],
        ["planner", 8],
        ["assessment", 9],
        ["ai-platform", 10],
        ["content-delivery", 11],
        ["social", 11],
        ["notifications", 11],
        ["game-core", 11],
        ["preferences", 11],
        ["external-integrations", 11],
        ["realtime-game", 12],
        ["game-core", 12],
      ];
      for (const [key, wave] of waveContexts) {
        const context = migrationGovernance[key];
        expect(context.migrationState, `${key} must stay LEGACY_AUTHORITY`).toBe("LEGACY_AUTHORITY");
        expect(context.notes, `${key} notes are stale`).not.toMatch(/has not begun|has not been bootstrapped|is not bootstrapped|exists yet\.|has not been built|not yet materially implemented/i);
        expect(context.notes, `${key} notes must say the Spring / Node work is local and non-authoritative`).toMatch(/LOCAL \/ DEV only/);
        expect(context.notes).toMatch(/non-authoritative/);
        if (wave === 11) {
          expect(context.notes, `${key} notes must state local, off by default, and no production deployment`).toMatch(/local/i);
          expect(context.notes, `${key} notes must state off by default`).toMatch(/off by default/);
          expect(context.notes, `${key} notes must state no production deployment`).toMatch(/no production deployment/);
        }
        const { status, closed, record } = closure(wave);
        expect(["PASS", "PARTIAL"], `WAVE${wave}_CLOSURE.md records an unknown DEV_READY(${wave}) status`).toContain(status);
        if (status === "PASS") {
          // PASS is earned only when every exit-table row is DONE_LOCAL, deferred or carved out by a recorded decision and
          // every evidence placeholder is filled (blockingExitRows / evidencePlaceholderLines above, bite-checked per record)
          expect(blockingExitRows(record), `WAVE${wave}_CLOSURE.md says PASS but still lists NOT MET / PENDING_REVIEW rows`).toEqual([]);
          expect(evidencePlaceholderLines(record), `WAVE${wave}_CLOSURE.md says PASS but still holds unfilled <<EV:...>> evidence placeholders`).toEqual([]);
          expect(context.notes, `${key} notes must state the recorded DEV_READY(${wave}) status`).toContain(
            closed
              ? `DEV_READY(${wave}) is PASS, CLOSED (WAVE${wave}_CLOSURE.md) as a local qualification only`
              : `DEV_READY(${wave}) is PASS (WAVE${wave}_CLOSURE.md) as a local qualification only`,
          );
        } else {
          expect(context.notes, `${key} notes must state the recorded DEV_READY(${wave}) status`).toContain(
            `DEV_READY(${wave}) is PARTIAL (WAVE${wave}_CLOSURE.md), not PASS`,
          );
          expect(context.notes, `${key} notes must not claim a DEV_READY PASS`).not.toMatch(/DEV_READY\(\d+\)\s*(?:—|-|=|:|is)?\s*PASS/);
        }
        if (closed) {
          // a closure closes a PASS, never a PARTIAL, and only through the wave's recorded closure-approval decision
          expect(status, `WAVE${wave}_CLOSURE.md may say CLOSED only on top of PASS`).toBe("PASS");
          const approval = closureApproval[wave];
          const decidedRows = record
            .split(/\r?\n/)
            .filter((line) => line.startsWith(`| \`${approval}\` |`) && /\bdecided \d{4}-\d{2}-\d{2} by delegated owner authority\b/i.test(line));
          expect(decidedRows.length, `WAVE${wave}_CLOSURE.md says CLOSED but ${approval} is not recorded as decided`).toBeGreaterThan(0);
          expect(
            record.split(/\r?\n/).filter((line) => line.startsWith(`| \`${approval}\` |`) && /\bOpen\b|NEEDS_HUMAN/.test(line)),
            `WAVE${wave}_CLOSURE.md says CLOSED but still lists ${approval} as open`,
          ).toEqual([]);
          const statusLine = record.split(/\r?\n/).find((line) => line.includes(`Wave ${wave} status:`)) ?? "";
          if (/carved out/i.test(statusLine)) {
            expect(context.notes, `${key} notes must name the carve-out the closure record states`).toMatch(/carved out/i);
          }
        } else {
          expect(context.notes, `${key} notes must not claim a DEV_READY closure the record does not state`).not.toMatch(
            /DEV_READY\(\d+\)[^.;]*\bCLOSED\b/,
          );
        }
        expect(context.notes, `${key} notes must not claim external certification`).not.toMatch(/(?<!no stage is )EXTERNAL_CERTIFIED/);
      }
      expect(migrationGovernance["account-lifecycle"].notes).toMatch(/Core profiles \+ Supabase Auth stay authoritative/);
      expect(migrationGovernance["account-lifecycle"].notes).toMatch(/profiles\.ke_role later becomes a Knowledge Engine grant/);
      // Wave 6 brief C1 / C2: content-api holds no DB connection and no Core KE dependency; the Core KE tables live in Core schema public.
      expect(migrationGovernance["content-delivery"].currentAuthority).not.toMatch(/Core Knowledge Engine|knowledge_engine/);
      expect(migrationGovernance["knowledge-engine"].currentAuthority).toMatch(/Core schema public/);
      expect(migrationGovernance["knowledge-engine"].notes).toMatch(/Core KE \(schema public\) stays the only writer/);
      // D-W6-13: QB learner artifacts are server-only in Wave 6.
      expect(migrationGovernance["question-bank"].notes).toMatch(/no route serves them \(D-W6-13\)/);
      // W7-O: Learning authority stays in progress-api; concept re-keying is carved out to W7-OWN-1.
      expect(migrationGovernance.learning.currentAuthority).toBe("progress-api");
      expect(migrationGovernance.learning.notes).toMatch(/progress-api stays authoritative/);
      expect(migrationGovernance.learning.notes).toMatch(/W7-OWN-1/);
      // W11-O: MIGRATION_ROADMAP.md §M25 carries the Wave 11 closure line, and stale Wave 11 notifications/EI claims are gone.
      const roadmap = fs.readFileSync(path.resolve(__dirname, "../../docs/architecture/MIGRATION_ROADMAP.md"), "utf-8");
      expect(roadmap).toMatch(/Wave 11 closure note .*DEV_READY\(11\).*PASS, CLOSED \(WAVE11_CLOSURE\.md\)/);
      expect(roadmap).toContain("off by default");
      expect(migrationGovernance.notifications.currentAuthority).not.toMatch(/not yet materially implemented/);
      expect(migrationGovernance["external-integrations"].currentAuthority).not.toMatch(/not yet materially implemented/);
    });

    it("keeps the runtime routing registry as an explicit subset of the canonical governance catalogue", () => {
      expect(MIGRATION_CONTEXT_KEYS.length).toBeLessThan(Object.keys(migrationGovernance).length);

      for (const routingContextKey of MIGRATION_CONTEXT_KEYS) {
        expect(
          migrationGovernance[routingContextKey],
          `${routingContextKey} routing context must be a governed migration context`,
        ).toBeDefined();
      }
    });
  });

  // ==========================================================================
  // SECTION 0b: DB CONNECTION OWNERSHIP AUDIT
  // ==========================================================================

  describe("DB connection ownership audit", () => {
    it("assigns every known current DB identifier to exactly one runtime owner", () => {
      const seen = new Map<string, string>();

      for (const owner of dbConnectionOwnership) {
        expect(owner.ownerKey).toBeTruthy();
        expect(owner.allowedPathPrefixes.length, `${owner.ownerKey} must declare allowed paths`).toBeGreaterThan(0);

        for (const envVar of owner.envVars) {
          expect(seen.has(envVar), `${envVar} is owned by both ${seen.get(envVar)} and ${owner.ownerKey}`).toBe(false);
          seen.set(envVar, owner.ownerKey);
        }
      }

      expect([...seen.keys()].sort()).toEqual([
        "AI_DATABASE_URL",
        "ANALYTICS_DATABASE_URL",
        "DATABASE_READ_URL",
        "DATABASE_URL",
        "EVENT_BACKBONE_DATABASE_URL",
        "EXAMS_DATABASE_URL",
        "GAME_DATABASE_URL",
        "NOTIFICATIONS_DATABASE_URL",
        "PLANNER_DATABASE_URL",
        "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
        "PROGRESS_DATABASE_URL",
        "READ_API_DATABASE_URL",
        "SETTINGS_DATABASE_URL",
        "SOCIAL_DATABASE_URL",
        "TEST_AI_DATABASE_URL",
        "TEST_ANALYTICS_DATABASE_URL",
        "TEST_DATABASE_URL",
        "TEST_EXAMS_DATABASE_URL",
        "TEST_GAME_DATABASE_URL",
        "TEST_NOTIFICATIONS_DATABASE_URL",
        "TEST_PLANNER_DATABASE_URL",
        "TEST_PROGRESS_DATABASE_URL",
        "TEST_READ_API_DATABASE_URL",
        "TEST_SETTINGS_DATABASE_URL",
        "TEST_SOCIAL_DATABASE_URL",
      ]);
    });

    it("allows a service to use its own DB identifier", () => {
      const violations = auditDbConnectionAccess(
        "services/planner-api/src/config.ts",
        "const databaseUrl = process.env.PLANNER_DATABASE_URL ?? process.env.TEST_PLANNER_DATABASE_URL;",
      );

      expect(violations).toEqual([]);
    });

    it("W11-N: only services/notifications-api/ may name the Notifications DB identifiers", () => {
      const owner = dbConnectionOwnership.find((entry) => entry.ownerKey === "notifications");
      expect(owner?.allowedPathPrefixes).toEqual(["services/notifications-api/"]);
      expect(owner?.envVars).toEqual(["NOTIFICATIONS_DATABASE_URL", "TEST_NOTIFICATIONS_DATABASE_URL"]);

      const read = "const url = process.env.NOTIFICATIONS_DATABASE_URL ?? process.env.TEST_NOTIFICATIONS_DATABASE_URL;";
      expect(auditDbConnectionAccess("services/notifications-api/src/config.ts", read)).toEqual([]);
      expect(auditDbConnectionAccess("services/social-api/src/config.ts", read)).toEqual([
        expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "notifications", identifier: "NOTIFICATIONS_DATABASE_URL" }),
        expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "notifications", identifier: "TEST_NOTIFICATIONS_DATABASE_URL" }),
      ]);
      expect(auditDbConnectionAccess("src/lib/notifications.ts", "const url = process.env.NOTIFICATIONS_DATABASE_URL;")).toEqual([
        expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "notifications" }),
      ]);
      expect(
        auditDbConnectionAccess("services/notifications-api/src/config.ts", "const url = process.env.SOCIAL_DATABASE_URL;"),
      ).toEqual([expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "social" })]);
    });

    it("rejects synthetic cross-context DB access from service runtime code", () => {
      const violations = auditDbConnectionAccess(
        "services/planner-api/src/config.ts",
        "const databaseUrl = process.env.PROGRESS_DATABASE_URL;",
      );

      expect(violations).toEqual([
        expect.objectContaining({
          category: "CROSS_CONTEXT_DB_ENV",
          owner: "progress",
          file: "services/planner-api/src/config.ts",
        }),
      ]);
    });

    it("does not treat contracts or API clients as direct DB access", () => {
      const violations = auditDbConnectionAccess(
        "services/planner-api/src/routes/tasks.ts",
        [
          "import type { PlannerTaskDto } from '@kpss/contracts';",
          "import { progressServiceClient } from '@/lib/api-edge/progress-client';",
          "export const ok = progressServiceClient;",
        ].join("\n"),
      );

      expect(violations).toEqual([]);
    });

    it("requires migration tooling multi-DB access to be narrowly allowlisted", () => {
      const allowed = auditDbConnectionAccess(
        "scripts/backfill-curriculum-identity.ts",
        "const progressUrl = process.env.PROGRESS_DATABASE_URL; const analyticsUrl = process.env.ANALYTICS_DATABASE_URL;",
      );
      const unlisted = auditDbConnectionAccess(
        "scripts/unlisted-cross-db-tool.ts",
        "const progressUrl = process.env.PROGRESS_DATABASE_URL; const analyticsUrl = process.env.ANALYTICS_DATABASE_URL;",
      );

      // The allowlist stays TINY and is only for repo-native migration/identity
      // tooling that invokes each owner's own DB — never an ad-hoc cross-DB path.
      expect(dbConnectionAccessExceptions).toHaveLength(2);
      expect(dbConnectionAccessExceptions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: "scripts/backfill-curriculum-identity.ts",
            reason: expect.stringContaining("curriculum identity"),
          }),
          expect.objectContaining({
            path: "scripts/migrate-service-db.ts",
            reason: expect.stringContaining("SERVICE TEST TOPOLOGY"),
          }),
        ]),
      );
      for (const entry of dbConnectionAccessExceptions) {
        expect(entry.path.startsWith("scripts/")).toBe(true);
      }
      expect(allowed).toEqual([]);
      expect(unlisted.length).toBeGreaterThan(0);
    });

    it("rejects unknown new service-specific DB identifiers instead of silently bypassing audit", () => {
      const violations = auditDbConnectionAccess(
        "services/planner-api/src/config.ts",
        "const databaseUrl = process.env.UNREGISTERED_DATABASE_URL;",
      );

      expect(violations).toEqual([
        expect.objectContaining({
          category: "UNKNOWN_DB_ENV",
          identifier: "UNREGISTERED_DATABASE_URL",
        }),
      ]);
    });

    it("rejects direct DB module imports across context boundaries", () => {
      const violations = auditDbConnectionAccess(
        "services/planner-api/src/app.ts",
        "import { createProgressDbClient } from '../../progress-api/src/db/client.js';",
      );

      expect(violations).toEqual([
        expect.objectContaining({
          category: "CROSS_CONTEXT_DB_IMPORT",
          owner: "progress",
          file: "services/planner-api/src/app.ts",
        }),
      ]);
    });

    it("W6-M: inside content-api only src/materializer/config.ts may name the platform event backbone URL", () => {
      const configPath = "services/content-api/src/materializer/config.ts";
      const read = "const url = process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL;";
      const owner = dbConnectionOwnership.find((entry) => entry.ownerKey === "platform-event-backbone");
      expect(owner, "platform-event-backbone owner").toBeDefined();
      // The allowance is the exact file (never a content-api directory prefix): the serving graph stays DB-free.
      // (W7-T adds its exact relay config file next to W6-M's — WAVE7 §3.1 item 6 / §7; W11-R adds its three exact
      // config files — WAVE11 §3.2.)
      expect(owner!.allowedPathPrefixes).toEqual([
        "scripts/ke/run-authoring-relay.ts",
        configPath,
        "services/progress-api/src/events/platform-relay-config.ts",
        "services/planner-api/src/events/platform-relay-config.ts",
        ...W11R_BACKBONE_CONFIG_FILES,
      ]);

      expect(auditDbConnectionAccess(configPath, read)).toEqual([]);

      // Any other content-api runtime file naming the variable is a cross-context violation.
      for (const other of [
        "services/content-api/src/materializer/materializer.ts",
        "services/content-api/src/materializer/platform-backbone-reader.ts",
        "services/content-api/src/materializer-index.ts",
        "services/content-api/src/config.ts",
        "services/content-api/src/index.ts",
        "services/content-api/src/routes/delivery.ts",
      ]) {
        expect(auditDbConnectionAccess(other, read), other).toEqual([
          expect.objectContaining({
            category: "CROSS_CONTEXT_DB_ENV",
            owner: "platform-event-backbone",
            identifier: "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
            file: other,
          }),
        ]);
      }

      // Bite: with the allowance removed, config.ts itself fails the audit.
      const index = owner!.allowedPathPrefixes.indexOf(configPath);
      owner!.allowedPathPrefixes.splice(index, 1);
      try {
        expect(auditDbConnectionAccess(configPath, read)).toEqual([
          expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "platform-event-backbone", file: configPath }),
        ]);
      } finally {
        owner!.allowedPathPrefixes.splice(index, 0, configPath);
      }
      expect(owner!.allowedPathPrefixes).toContain(configPath);

      // Real tree: no other non-test content-api file (getAllTsFiles skips __tests__/) names the variable, and every
      // content-api runtime file passes the DB-ownership audit.
      const contentApiFiles = getAllTsFiles(path.join(rootDir, "services/content-api/src")).filter(
        (f) => !/\.test\.tsx?$/.test(f),
      );
      expect(contentApiFiles.length).toBeGreaterThan(0);
      const naming = contentApiFiles
        .filter((f) => fs.readFileSync(f, "utf-8").includes("PLATFORM_EVENT_BACKBONE_DATABASE_URL"))
        .map((f) => path.relative(rootDir, f).replace(/\\/g, "/"));
      expect(naming.filter((f) => f !== configPath)).toEqual([]);
      for (const f of contentApiFiles) {
        const rel = path.relative(rootDir, f).replace(/\\/g, "/");
        expect(auditDbConnectionAccess(rel, fs.readFileSync(f, "utf-8")), rel).toEqual([]);
      }
    });

    it("W11-R: in game-api, social-api and notifications-api only the relay / consumer config file may name the platform event backbone URL", () => {
      const read = "const url = process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL;";
      const backboneUse = /process\.env\.PLATFORM_EVENT_BACKBONE_DATABASE_URL(?!_\w)/;
      const owner = dbConnectionOwnership.find((entry) => entry.ownerKey === "platform-event-backbone");
      expect(owner, "platform-event-backbone owner").toBeDefined();
      // Exact files (never a service-directory prefix), appended after the W5-E / W6-M / W7-T entries.
      expect(owner!.allowedPathPrefixes.slice(-3)).toEqual([...W11R_BACKBONE_CONFIG_FILES]);
      for (const prefix of owner!.allowedPathPrefixes) expect(prefix, prefix).toMatch(/\.ts$/);

      const services = [
        { dir: "services/game-api/src", config: W11R_BACKBONE_CONFIG_FILES[0], domainKey: undefined },
        { dir: "services/social-api/src", config: W11R_BACKBONE_CONFIG_FILES[1], domainKey: "social" },
        { dir: "services/notifications-api/src", config: W11R_BACKBONE_CONFIG_FILES[2], domainKey: "notifications" },
      ] as const;

      for (const service of services) {
        // Check 6: the config file passes; any other file of the service (relay, consumer, entry point) is flagged.
        expect(auditDbConnectionAccess(service.config, read), service.config).toEqual([]);
        for (const other of [
          `${service.dir}/events/other.ts`,
          `${service.dir}/relay-index.ts`,
          `${service.dir}/consumer-index.ts`,
          `${service.dir}/backbone/notification-consumer.ts`,
          `${service.dir}/config.ts`,
        ]) {
          expect(auditDbConnectionAccess(other, read), other).toEqual([
            expect.objectContaining({
              category: "CROSS_CONTEXT_DB_ENV",
              owner: "platform-event-backbone",
              identifier: "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
              file: other,
            }),
          ]);
        }

        // Check 2 (mirror of the W7-T carve-out) for the services with a domain entry: the config file is admitted,
        // an extra file naming the backbone URL is flagged (bite), and the carve-out covers that one URL only.
        if (service.domainKey) {
          const domain = domainDefinitions[service.domainKey];
          expect(domain?.serviceDir).toBe(service.dir);
          const ownPrefix = domain!.serviceDbPrefix!;
          const forbiddenUrls = allServiceDbUrls.filter(
            (url) => !url.startsWith(ownPrefix) && !url.startsWith(`TEST_${ownPrefix}`),
          );
          expect(forbiddenUrls).toContain("PLATFORM_EVENT_BACKBONE_DATABASE_URL");
          const patternFor = (relPath: string): RegExp => {
            const allowed = owner!.allowedPathPrefixes.some((prefix) => relPath.startsWith(prefix));
            const urls = allowed ? forbiddenUrls.filter((url) => url !== "PLATFORM_EVENT_BACKBONE_DATABASE_URL") : forbiddenUrls;
            return new RegExp(`process\\.env\\.(${urls.join("|")})(?!_\\w)`);
          };
          const configContent = fs.readFileSync(path.join(rootDir, service.config), "utf-8");
          expect(patternFor(service.config).test(configContent), service.config).toBe(false);
          expect(patternFor(`${service.dir}/events/extra.ts`).test(read)).toBe(true);
          expect(patternFor(service.config).test("process.env.DATABASE_URL")).toBe(true);
        }

        // Real tree: exactly the config file of each service names the variable, and every runtime file passes check 6.
        const runtimeFiles = getAllTsFiles(path.join(rootDir, service.dir)).filter(
          (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f),
        );
        const naming = runtimeFiles
          .filter((f) => backboneUse.test(fs.readFileSync(f, "utf-8")))
          .map((f) => path.relative(rootDir, f).replace(/\\/g, "/"));
        expect(naming, service.dir).toEqual([service.config]);
        for (const f of runtimeFiles) {
          const rel = path.relative(rootDir, f).replace(/\\/g, "/");
          expect(auditDbConnectionAccess(rel, fs.readFileSync(f, "utf-8")), rel).toEqual([]);
        }
      }

      // Bite: with one W11-R allowance removed, that config file fails check 6.
      const index = owner!.allowedPathPrefixes.indexOf(W11R_BACKBONE_CONFIG_FILES[1]);
      owner!.allowedPathPrefixes.splice(index, 1);
      try {
        expect(auditDbConnectionAccess(W11R_BACKBONE_CONFIG_FILES[1], read)).toEqual([
          expect.objectContaining({ category: "CROSS_CONTEXT_DB_ENV", owner: "platform-event-backbone" }),
        ]);
      } finally {
        owner!.allowedPathPrefixes.splice(index, 0, W11R_BACKBONE_CONFIG_FILES[1]);
      }
      expect(owner!.allowedPathPrefixes.slice(-3)).toEqual([...W11R_BACKBONE_CONFIG_FILES]);
    });
  });

  // ==========================================================================
  // SECTION 1: FULLY SEALED DOMAINS (Planner, Settings, Insights, Social)
  //
  // For each sealed domain, verify that active runtime code in
  // src/app, src/actions, src/application, src/lib has ZERO Core table access.
  // ==========================================================================

  const sealedDomainKeys = Object.entries(domainDefinitions)
    .filter(([, d]) => d.status === "SEALED")
    .map(([k]) => k);

  for (const domainKey of sealedDomainKeys) {
    const domain = domainDefinitions[domainKey];
    const allowlist = allowedLegacyFiles
      .filter((entry) => entry.domains.includes(domainKey))
      .map((entry) => entry.path);

    describe(`${domain.label} domain boundary seal (STATUS: SEALED)`, () => {
      it(`${domain.label}: active runtime does NOT import Core Drizzle schema symbols`, () => {
        const files = getRuntimeFiles(allowlist);
        expect(files.length).toBeGreaterThan(0);

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");
          if (!/\/db\/schema/.test(content)) continue;

          for (const table of domain.tables) {
            const pattern = new RegExp(
              `import\\s*(?:type\\s*)?\\{[^}]*\\b${table.drizzle}\\b[^}]*\\}\\s*from\\s+["'][^"']*\\/db\\/schema`
            );
            expect(
              content.match(pattern),
              `${path.relative(rootDir, filePath)} imports Core ${table.drizzle} schema (${domain.label} boundary violation)`
            ).toBeNull();
          }
        }
      });

      it(`${domain.label}: active runtime issues ZERO Drizzle ORM operations against closed tables`, () => {
        const files = getRuntimeFiles(allowlist);

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");

          for (const table of domain.tables) {
            const drizzleOps = [
              new RegExp(`\\.from\\(\\s*${table.drizzle}\\s*[),]`),
              new RegExp(`\\.insert\\(\\s*${table.drizzle}\\s*[),]`),
              new RegExp(`\\.update\\(\\s*${table.drizzle}\\s*[),]`),
              new RegExp(`\\.delete\\(\\s*${table.drizzle}\\s*[),]`),
            ];
            for (const pattern of drizzleOps) {
              expect(
                content.match(pattern),
                `${path.relative(rootDir, filePath)} runs Drizzle operation against ${table.drizzle} (${domain.label} boundary violation, pattern: ${pattern})`
              ).toBeNull();
            }
          }
        }
      });

      it(`${domain.label}: active runtime issues ZERO raw SQL against closed tables`, () => {
        const files = getRuntimeFiles(allowlist);

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");

          for (const table of domain.tables) {
            const sqlOps = [
              new RegExp(`\\bFROM\\s+${table.sql}\\b`, "i"),
              new RegExp(`\\bJOIN\\s+${table.sql}\\b`, "i"),
              new RegExp(`\\bINSERT\\s+INTO\\s+${table.sql}\\b`, "i"),
              new RegExp(`\\bUPDATE\\s+${table.sql}\\s+SET\\b`, "i"),
              new RegExp(`\\bDELETE\\s+FROM\\s+${table.sql}\\b`, "i"),
              new RegExp(`\\bINTO\\s+${table.sql}\\b`, "i"),
            ];
            for (const pattern of sqlOps) {
              expect(
                content.match(pattern),
                `${path.relative(rootDir, filePath)} issues raw SQL against ${table.sql} (${domain.label} boundary violation, pattern: ${pattern})`
              ).toBeNull();
            }
          }
        }
      });
    });
  }

  // ==========================================================================
  // SECTION 2: EXAMS DOMAIN AUDIT (STATUS: SEALED)
  //
  // EXAMS-RESIDUAL-CUTOVER-A: All 6 residual consumer files (data-export,
  // data-import, dashboard-data, analiz/rapor/data, ai/context, cron R2/R3)
  // and UI/actions have been cut over to Standalone Practice Exams API / Exams DB.
  // Active runtime Core access to exams, exam_subject_results, and exam_topic_results = ZERO.
  // ==========================================================================

  describe("Exams domain boundary audit (STATUS: SEALED)", () => {
    const examsDomain = domainDefinitions.exams;

    it("EXAMS-RESIDUAL-CUTOVER-A: Exams domain status is SEALED with zero known active residual files", () => {
      expect(examsDomain.status).toBe("SEALED");
      expect(examsDomain.knownActiveCoreFiles).toEqual([]);
    });

    it("EXAMS-RESIDUAL-CUTOVER-A: The 6 formerly residual runtime files have ZERO Core Exams access", () => {
      const formerResidualFiles = [
        "src/application/data-export.ts",
        "src/application/data-import.ts",
        "src/app/(app)/dashboard-data.ts",
        "src/app/(app)/analiz/rapor/data.ts",
        "src/application/ai/context.ts",
        "src/application/cron.ts",
      ];

      const illegalTablePatterns = [
        /\bfrom\s+exams\b/i,
        /\bjoin\s+exams\b/i,
        /\binto\s+exams\b/i,
        /\bjoin\s+exam_subject_results\b/i,
        /\bjoin\s+exam_topic_results\b/i,
        /\bfrom\s+exam_subject_results\b/i,
        /\bfrom\s+exam_topic_results\b/i,
        /\binto\s+exam_subject_results\b/i,
        /\binto\s+exam_topic_results\b/i,
        /\.from\(\s*exams\s*[),]/,
        /\.insert\(\s*exams\s*[),]/,
        /\.update\(\s*exams\s*[),]/,
        /\.delete\(\s*exams\s*[),]/,
        /\.from\(\s*examSubjectResults\s*[),]/,
        /\.insert\(\s*examSubjectResults\s*[),]/,
        /\.from\(\s*examTopicResults\s*[),]/,
        /\.insert\(\s*examTopicResults\s*[),]/,
      ];

      for (const relPath of formerResidualFiles) {
        const fullPath = path.join(rootDir, relPath);
        expect(fs.existsSync(fullPath), `${relPath} must exist`).toBe(true);
        const content = fs.readFileSync(fullPath, "utf-8");

        for (const pattern of illegalTablePatterns) {
          expect(
            content.match(pattern),
            `Former residual file ${relPath} still has illegal Core Exams access matching ${pattern}`
          ).toBeNull();
        }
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
          expect(
            content.match(pattern),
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
        expect(
          content.match(pattern),
          `src/actions/exams.ts contains illegal reference matching ${pattern}`
        ).toBeNull();
      }
    });
  });

  // ==========================================================================
  // SECTION 3b: PROGRESS RESIDUAL AUDIT (PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A)
  //
  // Progress domain is fully cut over (actions, data-export/import, workbook, photo).
  // ==========================================================================

  describe("Progress domain boundary audit (STATUS: SEALED)", () => {
    const progressDomain = domainDefinitions.progress;
    const knownProgressCoreFiles = progressDomain.knownActiveCoreFiles ?? [];

    it("PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A: Progress domain is SEALED with zero known active residual files", () => {
      expect(progressDomain.status).toBe("SEALED");
      expect(knownProgressCoreFiles).toEqual([]);
    });

    it("PROGRESS-RESIDUAL-CUTOVER-A: server actions, workbook, and data backup are fully cut over — ZERO Core progress queries", () => {
      const actionFiles = [
        path.join(rootDir, "src/actions/topics.ts"),
        path.join(rootDir, "src/actions/wrong-answers.ts"),
        path.join(rootDir, "src/actions/sr.ts"),
        path.join(rootDir, "src/actions/study-sessions.ts"),
        path.join(rootDir, "src/application/workbook.ts"),
        path.join(rootDir, "src/application/wrong-answer-photo.ts"),
        path.join(rootDir, "src/application/data-export.ts"),
        path.join(rootDir, "src/application/data-import.ts"),
      ];

      for (const filePath of actionFiles) {
        if (!fs.existsSync(filePath)) continue;
        const content = fs.readFileSync(filePath, "utf-8");
        expect(
          content.match(/import\s*\{[^}]*\b(studySessions|wrongAnswers|srItems|srReviews|userTopicProgress)\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/),
          `${path.relative(rootDir, filePath)} contains illegal Core progress schema import`
        ).toBeNull();
      }
    });
  });

  // ==========================================================================
  // SECTION 4: SERVICE → CORE DB FALLBACK & SIBLING ISOLATION GUARDS
  // ==========================================================================

  describe("Service → Core DB fallback & sibling isolation guards", () => {
    const siblingServicePackages = [
      "@kpss/game-api",
      "@kpss/ai-api",
      "@kpss/social-api",
      "@kpss/progress-api",
      "@kpss/analytics-api",
      "@kpss/exams-api",
      "@kpss/planner-api",
      "@kpss/settings-api",
      "@kpss/content-api",
    ];

    for (const [domainKey, domain] of Object.entries(domainDefinitions)) {
      if (!domain.serviceDir) continue;
      const fullDir = path.join(rootDir, domain.serviceDir);
      if (!fs.existsSync(fullDir)) continue;

      const ownPrefix = domain.serviceDbPrefix;

      it(`${domain.label} service MUST NOT reference Core DATABASE_URL or sibling service DB URLs`, () => {
        const files = getAllTsFiles(fullDir).filter(
          (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
        );

        const forbiddenUrls = allServiceDbUrls.filter((url) => {
          if (!ownPrefix) return true;
          return !url.startsWith(ownPrefix) && !url.startsWith(`TEST_${ownPrefix}`);
        });

        // W7-T mirror carve-out (WAVE7 §3.2 item 3): PLATFORM_EVENT_BACKBONE_DATABASE_URL leaves a file's forbidden list
        // only when that file's repo-relative path starts with a `platform-event-backbone` allowedPathPrefixes entry.
        const backboneOwner = dbConnectionOwnership.find((entry) => entry.ownerKey === "platform-event-backbone");
        const patternFor = (relPath: string): RegExp => {
          const allowed = backboneOwner?.allowedPathPrefixes.some((prefix) => relPath.startsWith(prefix)) ?? false;
          const urls = allowed ? forbiddenUrls.filter((url) => url !== "PLATFORM_EVENT_BACKBONE_DATABASE_URL") : forbiddenUrls;
          return new RegExp(`process\\.env\\.(${urls.join("|")})(?!_\\w)`);
        };

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");
          const relPath = path.relative(rootDir, filePath).replace(/\\/g, "/");
          const pattern = patternFor(relPath);
          expect(
            content.match(pattern),
            `${domain.label} service file ${relPath} references forbidden database URL (${pattern})`
          ).toBeNull();
        }

        // Bite: any other file of this service naming the backbone URL still fails; the carve-out covers that one URL only.
        if (forbiddenUrls.includes("PLATFORM_EVENT_BACKBONE_DATABASE_URL")) {
          expect(patternFor(`${domain.serviceDir}/events/other.ts`).test("process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL")).toBe(true);
          for (const allowedPath of backboneOwner?.allowedPathPrefixes ?? []) {
            expect(patternFor(allowedPath).test("process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL")).toBe(false);
            expect(patternFor(allowedPath).test("process.env.DATABASE_URL")).toBe(true);
          }
        }
      });

      it(`${domain.label} service MUST NOT import Core DB clients, Drizzle schemas, or Server Actions`, () => {
        const files = getAllTsFiles(fullDir).filter(
          (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
        );

        const illegalPatterns = [
          /from\s+["']@\/db/,
          /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
          /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/db\//,
          /from\s+["']@\/actions\//,
          /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
          /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/actions\//,
        ];

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");
          for (const pattern of illegalPatterns) {
            expect(
              content.match(pattern),
              `${domain.label} service file ${path.relative(rootDir, filePath)} imports Core DB/actions (${pattern})`
            ).toBeNull();
          }
        }
      });

      it(`${domain.label} service MUST NOT import sibling service packages`, () => {
        const files = getAllTsFiles(fullDir).filter(
          (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
        );

        const ownPackageName = `@kpss/${domainKey}-api`;

        for (const filePath of files) {
          const content = fs.readFileSync(filePath, "utf-8");
          for (const pkg of siblingServicePackages) {
            if (pkg === ownPackageName) continue;
            const pattern = new RegExp(`from\\s+["']${pkg.replace("/", "\\/")}`);
            expect(
              content.match(pattern),
              `${domain.label} service file ${path.relative(rootDir, filePath)} imports sibling service ${pkg}`
            ).toBeNull();
          }
        }
      });
    }
  });

  // ==========================================================================
  // SECTION 5: CLIENT SECURITY — SERVICE CLIENTS
  // ==========================================================================

  describe("Client security — service client boundary", () => {
    for (const [, domain] of Object.entries(domainDefinitions)) {
      if (!domain.clientPath) continue;

      it(`${domain.label} client: no physical service URL/port/secret in client components`, () => {
        const clientName = path.basename(domain.clientPath!, ".ts");

        for (const filePath of clientComponentFiles()) {
          const content = fs.readFileSync(filePath, "utf-8");

          // Import check
          const importPattern = new RegExp(`from\\s+["']@\\/lib\\/api-edge\\/${clientName}["']`);
          expect(
            content.match(importPattern),
            `client component ${path.relative(rootDir, filePath)} imports server-only ${clientName}`
          ).toBeNull();

          // Port / URL leak check
          if (domain.servicePort) {
            const portPattern = new RegExp(`\\b:${domain.servicePort}\\b`);
            expect(
              content.match(portPattern),
              `client component ${path.relative(rootDir, filePath)} references physical port ${domain.servicePort}`
            ).toBeNull();
          }

          // Secret env vars leak check
          for (const secretVar of domain.serviceSecretEnvVars ?? []) {
            const secretPattern = new RegExp(`\\b${secretVar}\\b`);
            expect(
              content.match(secretPattern),
              `client component ${path.relative(rootDir, filePath)} references service secret ${secretVar}`
            ).toBeNull();
          }
        }
      });
    }

    it("No NEXT_PUBLIC service secret or service URL env var exists anywhere", () => {
      const srcFiles = getAllTsFiles(path.join(rootDir, "src")).filter(
        (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
      );
      const envFiles = [".env.example", ".env.test.local"]
        .map((f) => path.join(rootDir, f))
        .filter((f) => fs.existsSync(f));

      const allFiles = [...srcFiles, ...envFiles];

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

      for (const filePath of allFiles) {
        let content: string;
        try {
          content = fs.readFileSync(filePath, "utf-8");
        } catch {
          continue;
        }
        for (const pattern of forbiddenNextPublicPatterns) {
          expect(
            content.match(pattern),
            `${path.relative(rootDir, filePath)} contains forbidden NEXT_PUBLIC service env var (${pattern})`
          ).toBeNull();
        }
      }
    });
  });

  // ==========================================================================
  // SECTION 6: RESIDUAL CORE INVENTORY AUDIT
  // ==========================================================================

  describe("Residual Core inventory integrity", () => {
    it("daily_metrics is marked as removable (non-cron runtime cutover complete)", () => {
      expect(residualCoreTables["daily_metrics"]).toBeDefined();
      expect(residualCoreTables["daily_metrics"].removable).toBe(true);
      expect(residualCoreTables["daily_metrics"].classification).toBe("LEGACY_PHYSICAL_COMPATIBILITY");
    });

    it("sealed domain tables are NOT in the residual inventory", () => {
      const sealedTables = Object.entries(domainDefinitions)
        .filter(([, d]) => d.status === "SEALED")
        .flatMap(([, d]) => d.tables.map((t) => t.sql));

      for (const table of sealedTables) {
        expect(
          residualCoreTables[table],
          `Sealed domain table '${table}' must NOT be in residualCoreTables`
        ).toBeUndefined();
      }
    });

    it("workbook_cards is categorized as FUTURE_EXTRACTION_CANDIDATE", () => {
      expect(residualCoreTables["workbook_cards"].classification).toBe("FUTURE_EXTRACTION_CANDIDATE");
    });
  });

  // ==========================================================================
  // SECTION 7: LEGACY / DOMAIN SPECIFIC INTEGRATION ASSERTIONS
  // ==========================================================================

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
        expect(
          content.match(pattern),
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
        expect(
          content.match(pattern),
          `Service-core file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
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
        expect(
          content.match(pattern),
          `Study Content file ${path.relative(rootDir, filePath)} contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("CURRICULUM-IDENTITY-FOUNDATION-A: @kpss/curriculum is a generated projection of the single authored source", async () => {
    const dataFile = path.join(rootDir, "packages/curriculum/src/data/curriculum-data.ts");
    const content = fs.readFileSync(dataFile, "utf-8");
    expect(content).toMatch(/AUTO-GENERATED from docs\/master-program\/KPSS_OS_topics_v1_0\.json/);
    expect(content).toMatch(/DO NOT EDIT MANUALLY/);

    const { projectCurriculum, renderCurriculumDataFile } = await import(
      "../../scripts/generate-curriculum.js"
    );
    expect(renderCurriculumDataFile(projectCurriculum()).replace(/\r\n/g, "\n")).toBe(content.replace(/\r\n/g, "\n"));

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
          `@kpss/curriculum file ${path.relative(rootDir, filePath)} has an illegal dependency matching ${pattern}`
        ).toBeNull();
      }
    }
  });

  it("CURRICULUM-IDENTITY-NORMALIZE-A: the Core subject-UUID runtime compatibility shim is gone with zero callers", () => {
    const shimPath = path.join(rootDir, "src/lib/temporary-curriculum-core-id-compat.ts");
    expect(
      fs.existsSync(shimPath),
      "src/lib/temporary-curriculum-core-id-compat.ts must not exist — the Progress study-session curriculum identity is canonical now",
    ).toBe(false);

    for (const filePath of getRuntimeFiles([])) {
      const content = fs.readFileSync(filePath, "utf-8");
      const rel = path.relative(rootDir, filePath).replace(/\\/g, "/");
      expect(
        /temporary-curriculum-core-id-compat|resolveCoreSubjectIds?\b/.test(content),
        `${rel} still references the removed Core subject-UUID compatibility shim`,
      ).toBe(false);
    }
  });

  it("CURRICULUM-IDENTITY-NORMALIZE-A: Progress + Analytics DBs constrain curriculum identity to canonical keys", () => {
    const progressMigrate = fs.readFileSync(
      path.join(rootDir, "services/progress-api/src/db/migrate.ts"),
      "utf-8",
    );
    // subject_id is a canonical @kpss/curriculum key, closed-set checked, never a UUID column
    expect(progressMigrate).toMatch(/CANONICAL_SUBJECT_KEYS/);
    expect(progressMigrate).toMatch(/_subject_id_curriculum_key_check/);
    expect(progressMigrate).not.toMatch(/subject_id\s+UUID/i);
    expect(progressMigrate).not.toMatch(/topic_id\s+UUID/i);

    const analyticsMigrate = fs.readFileSync(
      path.join(rootDir, "services/analytics-api/src/db/migrate.ts"),
      "utf-8",
    );
    expect(analyticsMigrate).toMatch(/subject_id TEXT/);
    expect(analyticsMigrate).toMatch(/topic_id TEXT/);
    expect(analyticsMigrate).not.toMatch(/subject_id UUID/);
    expect(analyticsMigrate).not.toMatch(/topic_id UUID/);

    const insightsRepo = fs.readFileSync(
      path.join(rootDir, "services/analytics-api/src/adapters/postgres-insights-repository.ts"),
      "utf-8",
    );
    // no curriculum id is cast to ::uuid any more (user_id / id casts are fine)
    expect(insightsRepo).not.toMatch(/subjectId[^\n]*\}::uuid/);
    expect(insightsRepo).not.toMatch(/topicId[^\n]*\}::uuid/);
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
      (acc: number, d: { tasks: unknown[] }) => acc + d.tasks.length,
      0
    );
    expect(totalCalculatedTasks).toBe(399);
  });

  // ==========================================================================
  // SECTION 8: AI PERSISTENCE FOUNDATION GUARDS (AI-PERSISTENCE-DB-FOUNDATION-A)
  // ==========================================================================

  describe("AI Persistence Database Foundation Guards (AI-PERSISTENCE-DB-FOUNDATION-A)", () => {
    it("AI service DB client enforces AI_DATABASE_URL and has ZERO Core DATABASE_URL fallback", () => {
      const clientPath = path.join(rootDir, "services/ai-api/src/db/client.ts");
      expect(fs.existsSync(clientPath), "services/ai-api/src/db/client.ts must exist").toBe(true);
      const content = fs.readFileSync(clientPath, "utf-8");

      expect(content).toMatch(/AI_DATABASE_URL/);
      expect(content).not.toMatch(/process\.env\.DATABASE_URL\b/);
      expect(content).not.toMatch(/process\.env\.PROGRESS_DATABASE_URL\b/);
      expect(content).not.toMatch(/process\.env\.ANALYTICS_DATABASE_URL\b/);
    });

    it("AI service migration creates ONLY the 4 AI coach persistence tables", () => {
      const migratePath = path.join(rootDir, "services/ai-api/src/db/migrate.ts");
      expect(fs.existsSync(migratePath), "services/ai-api/src/db/migrate.ts must exist").toBe(true);
      const content = fs.readFileSync(migratePath, "utf-8");

      expect(content).toMatch(/CREATE TABLE IF NOT EXISTS ai_coach_threads/);
      expect(content).toMatch(/CREATE TABLE IF NOT EXISTS ai_coach_messages/);
      expect(content).toMatch(/CREATE TABLE IF NOT EXISTS ai_coach_usage/);
      expect(content).toMatch(/CREATE TABLE IF NOT EXISTS ai_coach_rate_limits/);

      // Verify no other tables
      const createdTables = [...content.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)/gi)].map(
        (m) => m[1]
      );
      expect(createdTables).toEqual([
        "ai_coach_threads",
        "ai_coach_messages",
        "ai_coach_usage",
        "ai_coach_rate_limits",
      ]);
    });

    it("AI service repository owns ONLY AI persistence tables with zero cross-service imports", () => {
      const repoPath = path.join(rootDir, "services/ai-api/src/adapters/postgres-ai-persistence-repository.ts");
      expect(fs.existsSync(repoPath), "PostgresAiPersistenceRepository must exist").toBe(true);
      const content = fs.readFileSync(repoPath, "utf-8");

      const illegalImports = [
        /from\s+["']@\/db/,
        /from\s+["']@\/application/,
        /from\s+["']drizzle-orm/,
      ];

      for (const pattern of illegalImports) {
        expect(
          content.match(pattern),
          `postgres-ai-persistence-repository.ts contains illegal import matching ${pattern}`
        ).toBeNull();
      }
    });

    it("AI-PERSISTENCE-COORDINATED-CUTOVER-A: AI persistence and Progress cutovers are complete with ZERO active Core files", () => {
      expect(domainDefinitions.ai.status).toBe("SEALED");
      expect(domainDefinitions.ai.knownActiveCoreFiles).toEqual([]);
      expect(domainDefinitions.progress.status).toBe("SEALED");
      expect(domainDefinitions.progress.knownActiveCoreFiles).toEqual([]);

      // Verify active application files have ZERO direct Core DB access
      const appAiFiles = [
        path.join(rootDir, "src/application/ai/coach.ts"),
        path.join(rootDir, "src/application/ai/rate-limit.ts"),
        path.join(rootDir, "src/application/ai/usage.ts"),
      ];

      const illegalImports = [
        /from\s+["']@\/db/,
        /from\s+["']drizzle-orm/,
        /ai_coach_threads/,
        /ai_coach_messages/,
        /ai_coach_usage/,
        /ai_coach_rate_limits/,
      ];

      for (const filePath of appAiFiles) {
        const content = fs.readFileSync(filePath, "utf-8");
        for (const pattern of illegalImports) {
          expect(
            content.match(pattern),
            `${path.relative(rootDir, filePath)} contains illegal Core DB import/reference matching ${pattern}`
          ).toBeNull();
        }
      }
    });
  });

  // ==========================================================================
  // SECTION 7: X1b DB OWNERSHIP SCANNER HARDENING (AST GOVERNANCE)
  // ==========================================================================

  describe("SECTION 7: X1b DB ownership scanner hardening (AST governance)", () => {
    it("A. own dot-form DB env passes", () => {
      const violations = auditDbConnectionAccess(
        "services/progress-api/src/db/client.ts",
        "export const dbUrl = process.env.PROGRESS_DATABASE_URL;",
      );
      expect(violations).toHaveLength(0);
    });

    it("B. foreign dot-form fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        "export const foreignUrl = process.env.PROGRESS_DATABASE_URL;",
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("PROGRESS_DATABASE_URL");
    });

    it("C. foreign bracket literal fails (both double and single quote)", () => {
      const doubleQuoteViolations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        'export const foreignUrl = process.env["PROGRESS_DATABASE_URL"];',
      );
      expect(doubleQuoteViolations).toHaveLength(1);
      expect(doubleQuoteViolations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(doubleQuoteViolations[0].identifier).toBe("PROGRESS_DATABASE_URL");

      const singleQuoteViolations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        "export const foreignUrl = process.env['PROGRESS_DATABASE_URL'];",
      );
      expect(singleQuoteViolations).toHaveLength(1);
      expect(singleQuoteViolations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(singleQuoteViolations[0].identifier).toBe("PROGRESS_DATABASE_URL");
    });

    it("D. foreign destructured env fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        "const { PROGRESS_DATABASE_URL } = process.env;\nexport const x = PROGRESS_DATABASE_URL;",
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("PROGRESS_DATABASE_URL");
    });

    it("E. aliased foreign destructuring fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        "const { PROGRESS_DATABASE_URL: customDbUrl } = process.env;\nexport const x = customDbUrl;",
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("PROGRESS_DATABASE_URL");
    });

    it("E2. W13-RA: injected env object reads (env.X) are audited", () => {
      const violations = auditDbConnectionAccess(
        "services/analytics-api/src/x.ts",
        "export const foreignUrl = env.PROGRESS_DATABASE_URL;",
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("PROGRESS_DATABASE_URL");
    });

    it("F. foreign ES DB import fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        'import { db } from "../../services/progress-api/src/db/client.js";\nexport const x = db;',
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_IMPORT");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("../../services/progress-api/src/db/client.js");
    });

    it("G. foreign import() DB access fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        'export async function load() { return await import("../../services/progress-api/src/db/client.js"); }',
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_IMPORT");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("../../services/progress-api/src/db/client.js");
    });

    it("H. foreign require() DB access fails", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        'export const foreignMod = require("../../services/progress-api/src/db/client.js");',
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("CROSS_CONTEXT_DB_IMPORT");
      expect(violations[0].owner).toBe("progress");
      expect(violations[0].identifier).toBe("../../services/progress-api/src/db/client.js");
    });

    it("I. ungoverned dynamic process.env[key] cannot silently bypass", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        "const dynKey = 'PROGRESS_' + 'DATABASE_URL';\nexport const sneakyUrl = process.env[dynKey];",
      );
      expect(violations).toHaveLength(1);
      expect(violations[0].category).toBe("DYNAMIC_ENV_ACCESS_UNGOVERNED");
      expect(violations[0].identifier).toContain("process.env[dynKey]");
    });

    it("J. contracts/API imports remain allowed", () => {
      const violations = auditDbConnectionAccess(
        "src/actions/planner.ts",
        `
        import type { ProgressOverviewDto } from "@kpss/contracts";
        import { progressServiceClient } from "@/lib/api-edge/progress-client";
        export const client = progressServiceClient;
        `,
      );
      expect(violations).toHaveLength(0);
    });

    it("K. narrow migration exception remains narrow", () => {
      // Allowed exception
      const allowedViolations = auditDbConnectionAccess(
        "scripts/backfill-curriculum-identity.ts",
        "export const progressUrl = process.env.PROGRESS_DATABASE_URL;",
      );
      expect(allowedViolations).toHaveLength(0);

      // Same access from non-exempt script fails
      const nonExemptViolations = auditDbConnectionAccess(
        "scripts/some-other-tool.ts",
        "export const progressUrl = process.env.PROGRESS_DATABASE_URL;",
      );
      expect(nonExemptViolations).toHaveLength(1);
      expect(nonExemptViolations[0].category).toBe("CROSS_CONTEXT_DB_ENV");
    });

    it("L. current real repo remains green", () => {
      const fullResult = checkCoreRuntimeBoundaries(rootDir);
      expect(fullResult.passed).toBe(true);
      expect(fullResult.unexpectedViolations).toHaveLength(0);
      expect(fullResult.totalFilesScanned).toBeGreaterThan(1400);
      // Whole-repo AST scan: ~12 s alone, over the 30 s default under the full parallel suite.
    }, 120_000);
  });
});
