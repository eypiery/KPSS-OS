/**
 * W11-N governance registration tests (WAVE11_EXECUTION_BRIEF §3.2, §4 "W11-N" tests (8) and (10)); they land with
 * the Node governance registry hunks (D-W11-15).
 * - (8) notifications-api names no other service's DB URL and opens no foreign DB module (check 2 + check 6 on the
 *   real tree); Core runtime references no `notification_*` table (the SEALED domain's table list);
 * - the `notifications` ownership entry, the `domainDefinitions.notifications` entry and the S / P table rows
 *   (`social_mentions` is kept: it is a Core legacy table, so its Core-side seal guard stays);
 * - (10) the `calleeRegistrySlots` game row passes on the real tree and FAILS on a fixture root whose
 *   `services/game-api/src/config.ts` lacks `process.env.GAME_SERVICE_AUTH_CALLERS_JSON` (bite).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  allServiceDbUrls,
  auditDbConnectionAccess,
  checkCoreRuntimeBoundaries,
  dbConnectionAccessExceptions,
  dbConnectionOwnership,
  domainDefinitions,
  getAllTsFiles,
  type BoundaryCheckResult,
} from "../../../../scripts/check-core-runtime-boundaries";

const ROOT = path.resolve(__dirname, "../../../..");

describe("W11-N Node governance registration", () => {
  const tempRoots: string[] = [];
  let realTree: BoundaryCheckResult;

  beforeAll(() => {
    realTree = checkCoreRuntimeBoundaries(ROOT);
  }, 120_000);

  afterAll(() => {
    for (const dir of tempRoots) fs.rmSync(dir, { recursive: true, force: true });
  });

  function tempRoot(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempRoots.push(dir);
    return dir;
  }

  it("registers NOTIFICATIONS_DATABASE_URL / TEST_NOTIFICATIONS_DATABASE_URL to the notifications owner only", () => {
    expect(allServiceDbUrls).toEqual(
      expect.arrayContaining(["NOTIFICATIONS_DATABASE_URL", "TEST_NOTIFICATIONS_DATABASE_URL"])
    );
    expect(dbConnectionOwnership.find((o) => o.ownerKey === "notifications")).toEqual({
      ownerKey: "notifications",
      label: "Notifications service database",
      envVars: ["NOTIFICATIONS_DATABASE_URL", "TEST_NOTIFICATIONS_DATABASE_URL"],
      allowedPathPrefixes: ["services/notifications-api/"],
    });
    const migrateException = dbConnectionAccessExceptions.find((e) => e.path === "scripts/migrate-service-db.ts");
    expect(migrateException?.owners).toContain("notifications");
  });

  it("domainDefinitions.notifications is SEALED with its tables, serviceDir and prefix, and no Core client", () => {
    const def = domainDefinitions.notifications;
    expect(def).toBeDefined();
    expect(def.status).toBe("SEALED");
    expect(def.serviceDir).toBe("services/notifications-api/src");
    expect(def.serviceDbPrefix).toBe("NOTIFICATIONS");
    expect(def.clientPath).toBeUndefined();
    expect(def.tables.map((t) => t.sql).sort()).toEqual([
      "notification_dead_letters",
      "notification_deliveries",
      "notification_records",
    ]);
  });

  it("the S and P table rows: social lists its W11-S tables; settings lists settings_refresh_schedule", () => {
    const social = domainDefinitions.social.tables.map((t) => t.sql);
    expect(social).toEqual(expect.arrayContaining(["social_moderators", "social_moderation_actions", "social_outbox"]));
    // Kept (W11-N decision): `social_mentions` is a Core legacy table (src/db/schema/social/mention.ts), so the row keeps
    // the Core-side seal guard over it.
    expect(social).toContain("social_mentions");
    expect(domainDefinitions.settings.tables.map((t) => t.sql)).toContain("settings_refresh_schedule");
  });

  it("(8) notifications-api runtime files name no foreign DB URL and import no foreign DB module", () => {
    const files = getAllTsFiles(path.join(ROOT, "services/notifications-api/src"));
    expect(files.length).toBeGreaterThan(0);
    const foreign = allServiceDbUrls.filter((u) => !u.startsWith("NOTIFICATIONS") && !u.startsWith("TEST_NOTIFICATIONS"));
    const pattern = new RegExp(`process\\.env\\.(${foreign.join("|")})(?!_\\w)`);
    // W11-R (WAVE11 §3.2, L422, D-W11-15): mirrors check 2's W7-T carve-out. The backbone URL leaves the forbidden list
    // in the one exact consumer config file only; check 6 below still audits that file against the ownership row.
    const backboneConfig = "services/notifications-api/src/backbone/consumer-config.ts";
    const backbonePattern = new RegExp(
      `process\\.env\\.(${foreign.filter((u) => u !== "PLATFORM_EVENT_BACKBONE_DATABASE_URL").join("|")})(?!_\\w)`
    );
    for (const file of files) {
      const rel = path.relative(ROOT, file).replace(/\\/g, "/");
      const content = fs.readFileSync(file, "utf-8");
      expect((rel === backboneConfig ? backbonePattern : pattern).test(content), rel).toBe(false);
      expect(auditDbConnectionAccess(rel, content), rel).toEqual([]);
    }
    // The identifier is read in exactly one runtime file (D-W11-15).
    const naming = files.filter((f) => fs.readFileSync(f, "utf-8").includes("process.env.NOTIFICATIONS_DATABASE_URL"));
    expect(naming.map((f) => path.relative(ROOT, f).replace(/\\/g, "/"))).toEqual([
      "services/notifications-api/src/config.ts",
    ]);
  });

  it("(8) the real tree has no boundary violation in the notifications domain or under services/notifications-api", () => {
    const mine = realTree.violations.filter(
      (v) => v.domain === "notifications" || v.file.startsWith("services/notifications-api/")
    );
    expect(mine).toEqual([]);
  });

  it("(8) Core references no notification_* table: a synthetic Core runtime file doing so is flagged", () => {
    const tmp = tempRoot("w11n-core-");
    fs.mkdirSync(path.join(tmp, "src/lib"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "src/lib/leak.ts"), "export const q = `SELECT * FROM notification_records`;\n");
    const result = checkCoreRuntimeBoundaries(tmp);
    expect(result.violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "RAW_SQL", domain: "notifications", file: "src/lib/leak.ts" }),
      ])
    );
  });

  it("(10) the calleeRegistrySlots game row passes on the real tree", () => {
    expect(
      realTree.violations.filter(
        (v) => v.category === "SERVICE_AUTH_REGISTRY_MISSING" && v.file === "services/game-api/src/config.ts"
      )
    ).toEqual([]);
  });

  it("(10) bite: a fixture game-api config.ts without process.env.GAME_SERVICE_AUTH_CALLERS_JSON fails", () => {
    const tmp = tempRoot("w11n-callee-");
    const configPath = path.join(tmp, "services/game-api/src/config.ts");
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    // Check 5 (service auth) runs only for a tree that has the shared primitive; it is excluded from the scan itself.
    const primitive = path.join(tmp, "packages/service-core/src/service-auth.ts");
    fs.mkdirSync(path.dirname(primitive), { recursive: true });
    fs.writeFileSync(primitive, "export {};\n");
    const gameSlotViolations = () =>
      checkCoreRuntimeBoundaries(tmp).violations.filter(
        (v) => v.category === "SERVICE_AUTH_REGISTRY_MISSING" && v.file === "services/game-api/src/config.ts"
      );

    fs.writeFileSync(configPath, 'export const enabled = process.env.GAME_FINALIZE_COMMAND_ENABLED === "1";\n');
    expect(gameSlotViolations()).toHaveLength(1);

    fs.writeFileSync(configPath, "export const callers = process.env.GAME_SERVICE_AUTH_CALLERS_JSON;\n");
    expect(gameSlotViolations()).toEqual([]);
  });
});
