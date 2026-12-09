/**
 * @fileoverview Idempotent migration runner for the Notifications service's OWN PostgreSQL database (W11-N).
 * Physical isolation: runs ONLY against the Notifications DB handed to it; never a Core or sibling-service DB.
 *
 * Steps are NUMBERED and applied in order inside one transaction under a transaction-scoped advisory lock (two
 * concurrent runners serialize instead of racing on `CREATE ... IF NOT EXISTS`). Every step is idempotent, so
 * re-running is a no-op. W11-R appends exactly one numbered step (its consumer cursor; hand-off recorded in WAVE11 §7).
 *
 * The CLI form (`migrateNotificationsDb()` with no argument, used by `scripts/migrate-service-db.ts notifications`)
 * takes the URL from `config.ts`, the only file that names the Notifications DB identifier (D-W11-15).
 */

import postgres from "postgres";
import { loadNotificationsDatabaseUrl } from "../config.js";

type Tx = postgres.TransactionSql;

export interface NotificationsMigrationStep {
  readonly id: string;
  apply(tx: Tx): Promise<void>;
}

/** Arbitrary but fixed: serializes concurrent Notifications migration runs on one database. */
const NOTIFICATIONS_MIGRATION_LOCK_KEY = 1_107_311_001;

export const NOTIFICATIONS_MIGRATION_STEPS: readonly NotificationsMigrationStep[] = [
  {
    id: "0001_records_deliveries_dead_letters",
    async apply(tx) {
      // The durable record: one row per `notification.created` envelope, idempotent on the envelope's eventId.
      await tx`
        CREATE TABLE IF NOT EXISTS notification_records (
            id UUID PRIMARY KEY,
            recipient_user_id UUID NOT NULL,
            kind VARCHAR(64) NOT NULL,
            source_context VARCHAR(32) NOT NULL,
            source_key VARCHAR(128) NOT NULL,
            source_event_id UUID NOT NULL,
            params JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT notification_records_source_event_uq UNIQUE (source_event_id)
        );
      `;
      await tx`
        CREATE INDEX IF NOT EXISTS idx_notification_records_recipient
          ON notification_records(recipient_user_id, created_at DESC);
      `;

      // Per-channel delivery state. `lease_token` fences a claimed attempt (a stale worker cannot finish a reclaimed
      // delivery); while leased, `next_attempt_at` is the lease expiry, so a crashed worker's claim becomes due again.
      await tx`
        CREATE TABLE IF NOT EXISTS notification_deliveries (
            id UUID PRIMARY KEY,
            record_id UUID NOT NULL REFERENCES notification_records(id),
            channel VARCHAR(32) NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'pending',
            attempts INTEGER NOT NULL DEFAULT 0,
            idempotency_key VARCHAR(200) NOT NULL,
            next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            lease_token UUID,
            last_error TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT notification_deliveries_idempotency_key_uq UNIQUE (idempotency_key),
            CONSTRAINT notification_deliveries_record_channel_uq UNIQUE (record_id, channel),
            CONSTRAINT chk_notification_deliveries_status CHECK (status IN ('pending', 'sent', 'failed', 'dead')),
            CONSTRAINT chk_notification_deliveries_attempts CHECK (attempts >= 0),
            CONSTRAINT chk_notification_deliveries_last_error CHECK (last_error IS NULL OR char_length(last_error) <= 1000)
        );
      `;
      await tx`
        CREATE INDEX IF NOT EXISTS idx_notification_deliveries_due
          ON notification_deliveries(next_attempt_at, id) WHERE status IN ('pending', 'failed');
      `;

      // DLQ: durable, queryable, never auto-retried.
      await tx`
        CREATE TABLE IF NOT EXISTS notification_dead_letters (
            delivery_id UUID PRIMARY KEY REFERENCES notification_deliveries(id),
            reason TEXT NOT NULL,
            payload JSONB NOT NULL,
            dead_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `;
    },
  },
  {
    // W11-R (hand-off from W11-N, WAVE11 §7): the `notification.created` backbone consumer's cursor and incidents.
    // Named `backbone_consumer_*` (not `notification_*`): the cursor is transport state, not a Notifications fact, and
    // the W11-N schema tests pin the `notification%` table set.
    id: "0002_backbone_consumer_cursor_and_incidents",
    async apply(tx) {
      // One keyset position `(last_append_xid, last_event_id)` per consumer and subscribed event type; locked
      // `FOR UPDATE` and advanced in the same transaction as the records it covers.
      await tx`
        CREATE TABLE IF NOT EXISTS backbone_consumer_cursor (
            consumer_name VARCHAR(128) NOT NULL,
            event_type VARCHAR(128) NOT NULL,
            last_append_xid xid8 NOT NULL,
            last_event_id UUID NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT backbone_consumer_cursor_pk PRIMARY KEY (consumer_name, event_type)
        );
      `;
      // Durable incidents: a backbone row the consumer could not record (invalid envelope, record conflict). Never
      // silently skipped; idempotent per consumer and event (a cursor rewind does not duplicate them).
      await tx`
        CREATE TABLE IF NOT EXISTS backbone_consumer_incidents (
            consumer_name VARCHAR(128) NOT NULL,
            event_id UUID NOT NULL,
            event_type VARCHAR(128) NOT NULL,
            append_xid xid8 NOT NULL,
            reason VARCHAR(64) NOT NULL,
            detail TEXT NOT NULL,
            recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT backbone_consumer_incidents_pk PRIMARY KEY (consumer_name, event_id),
            CONSTRAINT chk_backbone_consumer_incidents_detail CHECK (char_length(detail) <= 1000)
        );
      `;
    },
  },
];

export async function runNotificationsMigrations(sql: postgres.Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${NOTIFICATIONS_MIGRATION_LOCK_KEY})`;
    for (const step of NOTIFICATIONS_MIGRATION_STEPS) {
      await step.apply(tx);
    }
  });
}

/**
 * Applies the Notifications schema to the database at `databaseUrl`. Throws (zero fallback to any other database)
 * when the URL is missing.
 */
export async function migrateNotificationsDb(databaseUrl: string | undefined = loadNotificationsDatabaseUrl()): Promise<void> {
  if (!databaseUrl || databaseUrl.trim().length === 0) {
    throw new Error(
      "migrateNotificationsDb: the Notifications database URL is not set. Notifications migrations require explicit Notifications DB configuration."
    );
  }

  const sql = postgres(databaseUrl, { max: 1, connect_timeout: 10, onnotice: () => undefined });
  try {
    console.log("[notifications-db] Applying migrations to the Notifications PostgreSQL database...");
    await runNotificationsMigrations(sql);
    console.log("[notifications-db] Migrations successfully applied.");
  } finally {
    await sql.end();
  }
}

if (process.env.NODE_ENV !== "test" && import.meta.url.endsWith(process.argv[1] ?? "")) {
  migrateNotificationsDb().catch((err) => {
    console.error("[notifications-db] Migration failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
