/**
 * @fileoverview Types and schemas for Wave 0 Backup/Restore Validation Harness (W0-G6).
 *
 * Requirements:
 * 1. Inventory all current logical databases without exposing credentials.
 * 2. Hard protection against accidental production restoration.
 * 3. Machine-readable validation results.
 * 4. Verification of schema and data structure.
 */

export interface LogicalDatabaseDescriptor {
  readonly id: string; // e.g. "core-db", "planner-api-db"
  readonly displayName: string; // e.g. "Core Application Database (Supabase Postgres)"
  readonly owningService: string; // e.g. "Core Next.js", "services/planner-api"
  readonly productionEnvVar: string; // e.g. "DATABASE_URL", "PLANNER_DATABASE_URL"
  readonly testEnvVar: string; // e.g. "TEST_DATABASE_URL", "TEST_PLANNER_DATABASE_URL"
  readonly isExtractedService: boolean;
  readonly defaultPort: number;
  readonly criticalTables: readonly string[];
  readonly targetCutoverWave: string;
}

export type RestoreDestinationKind =
  | "pglite_memory" // In-memory ephemeral scratch database (safe, deterministic, isolated)
  | "scratch_postgres"; // Live external scratch/test PostgreSQL instance

export interface RestoreTargetConfig {
  readonly destinationKind: RestoreDestinationKind;
  readonly connectionUrl?: string; // Only for scratch_postgres (redacted in output)
  readonly confirmScratchOptIn: boolean; // Must be true (e.g. KPSS_SCRATCH_RESTORE_CONFIRM=true)
}

export interface TableVerificationDetail {
  readonly tableName: string;
  readonly exists: boolean;
  readonly rowCount: number;
  readonly sampleColumnNames: readonly string[];
}

export interface SecurityVerificationDetail {
  readonly noAuthSessionTablesFound: boolean; // Confirms C-01 guarantee (no auth.users/sessions in app dump)
  readonly noStorageSessionTablesFound: boolean; // Confirms C-01 guarantee (no storage.objects in app dump)
  readonly credentialsRedacted: boolean; // Confirms connection string never logged raw
}

export type RestoreStatus = "PASS" | "FAIL" | "REJECTED_SAFETY_VIOLATION";

export interface DatabaseRestoreResult {
  readonly databaseId: string;
  readonly status: RestoreStatus;
  readonly destinationKind: RestoreDestinationKind;
  readonly targetRedacted: string;
  readonly durationMs: number;
  readonly restoredAt: string;
  readonly verifiedTables: readonly TableVerificationDetail[];
  readonly securityChecks: SecurityVerificationDetail;
  readonly error?: string;
  readonly rejectionReason?: string;
}

export interface RestoreValidationReport {
  readonly status: "PASS" | "FAIL";
  readonly reportVersion: string;
  readonly totalDatabasesAudited: number;
  readonly successfulRestores: number;
  readonly failedRestores: number;
  readonly safetyRejections: number;
  readonly durationMs: number;
  readonly executedAt: string;
  readonly results: readonly DatabaseRestoreResult[];
}
