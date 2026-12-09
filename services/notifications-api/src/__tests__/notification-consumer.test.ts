/**
 * W11-R — the Notifications `notification.created` backbone consumer, default vitest lane (WAVE11_EXECUTION_BRIEF §4
 * W11-R):
 *
 *  - the config reader is off by default and fails closed on a typo, a missing / non-postgres / same-database URL;
 *  - disabled → no connection is opened (connection-factory spies);
 *  - (6) the consumer ignores other event types and advances its cursor only for its subscription;
 *  - a full consume records every event once (one delivery per enabled channel) and advances the cursor in the same
 *    transaction; a rewound cursor re-reads everything and creates no new record or delivery;
 *  - an injected failure after `recordNotification` and before the cursor advance rolls both back; the next pass
 *    records once;
 *  - invalid envelopes become durable incidents (never a record, never a silent skip) and the cursor passes them;
 *  - `pollBackbone` never splits a backbone transaction (fake port).
 *
 * Runs on the embedded PostgreSQL engine (two separate instances: notifications DB and backbone DB); there is no
 * concurrency here. Real postgres.js + PG17, concurrent consumers and the late-commit horizon:
 * `notification-consumer.live-pg.test.ts`.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runNotificationsMigrations } from "../db/migrate.js";
import { NOTIFICATION_CHANNELS } from "../domain/types.js";
import {
  NotificationsConsumerConfigError,
  isNotificationsConsumerEnabled,
  resolveNotificationsConsumerConfig,
} from "../backbone/consumer-config.js";
import {
  BACKBONE_MAX_BATCH,
  BackboneTransactionTooLargeError,
  pollBackbone,
  postgresBackboneQueryPort,
  type BackboneQueryPort,
  type BackboneRow,
} from "../backbone/platform-backbone-reader.js";
import {
  NOTIFICATIONS_CONSUMER_NAME,
  consumeNotificationsOnce,
  runNotificationConsumerIfEnabled,
} from "../backbone/notification-consumer.js";
import { ensurePlatformBackboneSchema } from "./support/platform-backbone-ddl.js";
import { makeNotificationEnvelope } from "./support/envelopes.js";

const BACKBONE_URL = "postgres://u:p@127.0.0.1:5432/kpss_platform_backbone";
const NOTIFICATIONS_URL = "postgres://u:p@127.0.0.1:5432/kpss_notifications";

/** A minimal `postgres.Sql` over one embedded engine: tagged templates, `json`, `begin` (BEGIN/COMMIT/ROLLBACK), `end`. */
function embeddedSql(engine: PGlite): postgres.Sql {
  const run = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = "";
    const params: unknown[] = [];
    strings.forEach((part, i) => {
      text += part;
      if (i < values.length) {
        const v = values[i] as { __json?: true; value?: unknown } | unknown;
        params.push(v && typeof v === "object" && "__json" in (v as object) ? JSON.stringify((v as { value: unknown }).value) : v);
        text += `$${params.length}`;
      }
    });
    return (await engine.query(text, params)).rows;
  };
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => run(strings, ...values)) as unknown as Record<string, unknown>;
  sql.json = (value: unknown) => ({ __json: true, value });
  sql.begin = async (fn: (tx: postgres.Sql) => Promise<unknown>) => {
    await engine.exec("BEGIN");
    try {
      const out = await fn(sql as unknown as postgres.Sql);
      await engine.exec("COMMIT");
      return out;
    } catch (err) {
      await engine.exec("ROLLBACK");
      throw err;
    }
  };
  sql.end = async () => undefined;
  return sql as unknown as postgres.Sql;
}

describe("W11-R notifications consumer config (off by default, fail closed)", () => {
  it("unset, empty, 0 and false disable without reading the URL", () => {
    for (const enabled of [undefined, "", "0", "false"]) {
      expect(resolveNotificationsConsumerConfig(NOTIFICATIONS_URL, { enabled, platformBackboneDatabaseUrl: "::" })).toEqual({ enabled: false });
    }
  });

  it("1 and true enable with a distinct postgres URL; a typo is refused", () => {
    expect(resolveNotificationsConsumerConfig(NOTIFICATIONS_URL, { enabled: "1", platformBackboneDatabaseUrl: BACKBONE_URL })).toEqual({
      enabled: true,
      platformBackboneDatabaseUrl: BACKBONE_URL,
    });
    for (const raw of ["yes", "on", "True", "01"]) {
      expect(() => isNotificationsConsumerEnabled(raw)).toThrow(NotificationsConsumerConfigError);
    }
  });

  it("enabled with a missing, non-postgres or same-database URL fails closed without echoing the value", () => {
    const cases: Array<[string | undefined, RegExp]> = [
      [undefined, /is not set/],
      ["redis://u:secret-value@h/0", /scheme must be postgres/],
      ["postgres://u:secret-value@elsewhere/kpss_notifications", /distinct from the Notifications database/],
    ];
    for (const [url, message] of cases) {
      let thrown: unknown;
      try {
        resolveNotificationsConsumerConfig(NOTIFICATIONS_URL, { enabled: "true", platformBackboneDatabaseUrl: url });
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(NotificationsConsumerConfigError);
      expect((thrown as Error).message).toMatch(message);
      expect((thrown as Error).message).not.toContain("secret-value");
    }
  });

  it("disabled: runNotificationConsumerIfEnabled returns null and opens no connection", async () => {
    const getNotificationsSql = vi.fn((): postgres.Sql => {
      throw new Error("must not open the Notifications DB");
    });
    const connect = vi.fn((): postgres.Sql => {
      throw new Error("must not open the backbone");
    });
    const config = resolveNotificationsConsumerConfig(NOTIFICATIONS_URL, { enabled: undefined, platformBackboneDatabaseUrl: BACKBONE_URL });
    await expect(
      runNotificationConsumerIfEnabled(config, {
        getNotificationsSql,
        connect,
        channels: NOTIFICATION_CHANNELS,
        signal: new AbortController().signal,
      }),
    ).resolves.toBeNull();
    expect(getNotificationsSql).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("W11-R pollBackbone keeps backbone transactions whole (fake port)", () => {
  const row = (xid: number, n: number): BackboneRow => ({
    eventId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    eventType: "notification.created",
    appendXid: String(xid),
    envelopeJson: "{}",
  });

  function fakePort(rows: BackboneRow[]): BackboneQueryPort {
    const after = (r: BackboneRow, xid: string, id: string) =>
      BigInt(r.appendXid) > BigInt(xid) || (r.appendXid === xid && r.eventId > id);
    return {
      async selectSettledAfter(_t, cursor, limit) {
        return rows.filter((r) => after(r, cursor.appendXid, cursor.eventId)).slice(0, limit);
      },
      async selectSameXidAfter(_t, xid, afterId, limit) {
        return rows.filter((r) => r.appendXid === xid && r.eventId > afterId).slice(0, limit);
      },
    };
  }

  it("a page ending inside a transaction is completed when it fits, else the transaction is left whole", async () => {
    const rows = [row(10, 1), row(10, 2), row(11, 3), row(11, 4), row(11, 5)];
    const start = { appendXid: "0", eventId: "00000000-0000-0000-0000-000000000000" };
    expect((await pollBackbone(fakePort(rows), "notification.created", start, 3)).map((r) => r.eventId)).toEqual(rows.map((r) => r.eventId));

    const big = [row(5, 0), ...Array.from({ length: BACKBONE_MAX_BATCH + 1 }, (_, i) => row(6, i + 1))];
    expect(await pollBackbone(fakePort(big), "notification.created", start, 2)).toEqual([big[0]]);
    await expect(pollBackbone(fakePort(big.slice(1)), "notification.created", start, 2)).rejects.toBeInstanceOf(
      BackboneTransactionTooLargeError,
    );
  });
});

describe("W11-R notifications consumer passes (embedded engine)", () => {
  const CHANNELS = { channels: NOTIFICATION_CHANNELS };
  let notificationsEngine: PGlite;
  let backboneEngine: PGlite;
  let notifications: postgres.Sql;
  let backboneSql: postgres.Sql;
  let backbone: BackboneQueryPort;

  beforeAll(async () => {
    notificationsEngine = new PGlite();
    backboneEngine = new PGlite();
    notifications = embeddedSql(notificationsEngine);
    backboneSql = embeddedSql(backboneEngine);
    await runNotificationsMigrations(notifications);
    await ensurePlatformBackboneSchema(backboneSql);
    backbone = postgresBackboneQueryPort(backboneSql);
  }, 60_000);

  afterAll(async () => {
    await notificationsEngine?.close();
    await backboneEngine?.close();
  });

  beforeEach(async () => {
    await notifications`DELETE FROM notification_dead_letters`;
    await notifications`DELETE FROM notification_deliveries`;
    await notifications`DELETE FROM notification_records`;
    await notifications`DELETE FROM backbone_consumer_cursor`;
    await notifications`DELETE FROM backbone_consumer_incidents`;
    await backboneSql`DELETE FROM platform_event_backbone`;
  });

  /** Publishes the given (eventId, type, envelope) rows in ONE backbone transaction (one append_xid). */
  async function publish(rows: Array<{ eventId: string; type: string; envelope: unknown }>): Promise<void> {
    await backboneSql.begin(async (tx) => {
      for (const r of rows) {
        const text = JSON.stringify(r.envelope);
        await tx`
          INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
          VALUES (${r.eventId}::uuid, ${r.type}, ${text}, ${text}::text::jsonb)
        `;
      }
    });
  }

  async function counts(): Promise<{ records: number; deliveries: number; incidents: number }> {
    const [r] = await notifications<{ records: number; deliveries: number; incidents: number }[]>`
      SELECT (SELECT count(*)::int FROM notification_records) AS records,
             (SELECT count(*)::int FROM notification_deliveries) AS deliveries,
             (SELECT count(*)::int FROM backbone_consumer_incidents) AS incidents
    `;
    return r!;
  }

  async function cursors(): Promise<Array<{ consumer_name: string; event_type: string; last_event_id: string }>> {
    return notifications<{ consumer_name: string; event_type: string; last_event_id: string }[]>`
      SELECT consumer_name, event_type, last_event_id::text AS last_event_id FROM backbone_consumer_cursor
    `;
  }

  const asRow = (e: { eventId: string; type: string }) => ({ eventId: e.eventId, type: e.type, envelope: e });

  it("(6) other event types are never read, never recorded and never move the cursor", async () => {
    const n1 = makeNotificationEnvelope();
    const n2 = makeNotificationEnvelope();
    const otherA = { eventId: randomUUID(), type: "game.session.completed", envelope: { eventId: "x" } };
    const otherB = { eventId: randomUUID(), type: "account.registered", envelope: { eventId: "y" } };
    await publish([asRow(n1), otherA]);
    await publish([asRow(n2)]);
    await publish([otherB]); // the latest backbone row is NOT a subscribed one

    const pass = await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    expect(pass).toMatchObject({ rowsRead: 2, recorded: 2, alreadyRecorded: 0, deliveriesCreated: 4, incidents: [] });
    expect(await counts()).toEqual({ records: 2, deliveries: 4, incidents: 0 });
    expect(await cursors()).toEqual([
      { consumer_name: NOTIFICATIONS_CONSUMER_NAME, event_type: "notification.created", last_event_id: n2.eventId },
    ]);
    expect(await consumeNotificationsOnce(notifications, backbone, CHANNELS)).toMatchObject({ rowsRead: 0, recorded: 0 });
  });

  it("a rewound cursor re-reads everything and creates no new record or delivery", async () => {
    const envelopes = Array.from({ length: 5 }, () => makeNotificationEnvelope());
    await publish(envelopes.slice(0, 3).map(asRow));
    await publish(envelopes.slice(3).map(asRow));
    await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    const after = await counts();
    expect(after).toEqual({ records: 5, deliveries: 10, incidents: 0 });

    await notifications`
      UPDATE backbone_consumer_cursor SET last_append_xid = '0'::xid8, last_event_id = '00000000-0000-0000-0000-000000000000'::uuid
    `;
    const replay = await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    expect(replay).toMatchObject({ rowsRead: 5, recorded: 0, alreadyRecorded: 5, deliveriesCreated: 0 });
    expect(await counts()).toEqual(after);
  });

  it("an injected failure after recordNotification and before the cursor advance rolls both back; the next pass records once", async () => {
    const envelopes = [makeNotificationEnvelope(), makeNotificationEnvelope()];
    await publish(envelopes.map(asRow));
    await expect(
      consumeNotificationsOnce(notifications, backbone, {
        ...CHANNELS,
        hooks: {
          beforeCursorAdvance: (r) => {
            expect(r.recorded).toBe(2);
            throw new Error("injected consumer crash");
          },
        },
      }),
    ).rejects.toThrow(/injected consumer crash/);
    expect(await counts()).toEqual({ records: 0, deliveries: 0, incidents: 0 });
    expect(await cursors()).toEqual([]);

    expect(await consumeNotificationsOnce(notifications, backbone, CHANNELS)).toMatchObject({ rowsRead: 2, recorded: 2 });
    expect(await counts()).toEqual({ records: 2, deliveries: 4, incidents: 0 });
  });

  it("invalid envelopes become durable incidents (no record), the cursor passes them, and a rewind does not duplicate them", async () => {
    const valid = makeNotificationEnvelope();
    const mention = makeNotificationEnvelope({ kind: "mention" });
    const mismatch = makeNotificationEnvelope();
    await publish([asRow(valid), asRow(mention), { eventId: randomUUID(), type: "notification.created", envelope: mismatch }]);

    const pass = await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    expect(pass.recorded).toBe(1);
    expect(pass.incidents.map((i) => i.reason).sort()).toEqual(["ENVELOPE_EVENT_ID_MISMATCH", "ENVELOPE_INVALID"]);
    expect(await counts()).toEqual({ records: 1, deliveries: 2, incidents: 2 });

    await notifications`
      UPDATE backbone_consumer_cursor SET last_append_xid = '0'::xid8, last_event_id = '00000000-0000-0000-0000-000000000000'::uuid
    `;
    await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    expect(await counts()).toEqual({ records: 1, deliveries: 2, incidents: 2 });
  });

  it("a record conflict (same eventId, different content) is an incident; the stored record is never overwritten", async () => {
    const original = makeNotificationEnvelope({ kind: "social.like" });
    await publish([asRow(original)]);
    await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    // Simulate a stored record that disagrees with the backbone (the backbone read-back should make this impossible).
    await notifications`UPDATE notification_records SET kind = 'social.follow' WHERE source_event_id = ${original.eventId}::uuid`;
    await notifications`
      UPDATE backbone_consumer_cursor SET last_append_xid = '0'::xid8, last_event_id = '00000000-0000-0000-0000-000000000000'::uuid
    `;
    const pass = await consumeNotificationsOnce(notifications, backbone, CHANNELS);
    expect(pass.incidents).toEqual([expect.objectContaining({ eventId: original.eventId, reason: "RECORD_CONFLICT" })]);
    const [kept] = await notifications<{ kind: string }[]>`SELECT kind FROM notification_records WHERE source_event_id = ${original.eventId}::uuid`;
    expect(kept!.kind).toBe("social.follow");
  });

  it("the enabled channel list is required", async () => {
    await expect(consumeNotificationsOnce(notifications, backbone, { channels: [] })).rejects.toThrow(/channel list is required/);
  });
});
