/**
 * @fileoverview W0-C5 — M39 privileged action taxonomy.
 */

import { describe, expect, it } from "vitest";
import {
  MIGRATION_AUDIT_ACTIONS,
  MIGRATION_AUDIT_ACTION_NAMES,
  actionAffectsMigrationState,
  isMigrationAuditAction,
  resolveMigrationAuditAction,
} from "../index";

const EXPECTED_M39_ACTIONS = [
  "START_BACKFILL",
  "PAUSE_BACKFILL",
  "RESUME_BACKFILL",
  "CUTOVER",
  "ROLLBACK",
  "WRITER_FENCE",
  "CREDENTIAL_GRANT",
  "CREDENTIAL_REVOKE",
  "MANUAL_RECONCILIATION_OVERRIDE",
  "DATA_CORRECTION",
  "LEGACY_RETIREMENT",
] as const;

describe("M39 action taxonomy", () => {
  it("represents every canonical M39 privileged migration action, exactly", () => {
    expect([...MIGRATION_AUDIT_ACTIONS].sort()).toEqual([...EXPECTED_M39_ACTIONS].sort());
    for (const action of EXPECTED_M39_ACTIONS) {
      expect(isMigrationAuditAction(action)).toBe(true);
      expect(MIGRATION_AUDIT_ACTION_NAMES[action]).toMatch(/^migration\.[a-z_]+(\.[a-z_]+)+$/);
    }
  });

  it("rejects an unknown / arbitrary action string", () => {
    for (const bad of ["", "backfill", "MIGRATION_DELETE_EVERYTHING", "migration.backfill", "cutover"]) {
      expect(isMigrationAuditAction(bad)).toBe(false);
      expect(resolveMigrationAuditAction(bad)).toBeNull();
    }
  });

  it("resolves an action from either its enum value or its dotted-namespace name", () => {
    expect(resolveMigrationAuditAction("CUTOVER")).toBe("CUTOVER");
    expect(resolveMigrationAuditAction("migration.authority.cutover")).toBe("CUTOVER");
    expect(resolveMigrationAuditAction("migration.reconciliation.manual_override")).toBe(
      "MANUAL_RECONCILIATION_OVERRIDE",
    );
  });

  it("names exactly the state-affecting actions per the M8 state machine", () => {
    const stateAffecting = MIGRATION_AUDIT_ACTIONS.filter(actionAffectsMigrationState).sort();
    expect(stateAffecting).toEqual(["CUTOVER", "LEGACY_RETIREMENT", "ROLLBACK", "START_BACKFILL"]);
    for (const notAffecting of ["PAUSE_BACKFILL", "RESUME_BACKFILL", "WRITER_FENCE", "CREDENTIAL_GRANT", "CREDENTIAL_REVOKE", "MANUAL_RECONCILIATION_OVERRIDE", "DATA_CORRECTION"] as const) {
      expect(actionAffectsMigrationState(notAffecting)).toBe(false);
    }
  });

  it("every action name is unique", () => {
    const names = Object.values(MIGRATION_AUDIT_ACTION_NAMES);
    expect(new Set(names).size).toBe(names.length);
  });
});
