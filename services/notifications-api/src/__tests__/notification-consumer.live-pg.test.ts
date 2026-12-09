/**
 * W11-R live PostgreSQL 17 proofs of the Notifications `notification.created` consumer (WAVE11_EXECUTION_BRIEF §4 W11-R
 * tests (4), (5), (6); §3.1 item 7):
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/notifications-api/src/__tests__/notification-consumer.live-pg.test.ts
 *
 * - (4) consumer dedup: two consumers started concurrently on a fresh cursor record every event once; after a full
 *   consume the cursor row is rewound to the start (operator reset / lost cursor) and two consumers run concurrently →
 *   every `eventId` still has exactly 1 record and no new delivery rows; an injected failure after `recordNotification`
 *   and before the cursor advance rolls both back, and the next run creates the record once;
 * - (5) late commit: a backbone row inserted by a transaction that commits AFTER a later row was appended is still
 *   delivered (the cursor never passes `pg_snapshot_xmin`);
 * - (6) other event types are ignored and the cursor advances only for the subscription.
 *
 * Two scratch databases (notifications, backbone), real postgres.js; the backbone is read over a read-only connection
 * as in production. Never PGlite. With `W11_LIVE_PG_REQUIRED` unset the describe is skipped (not evidence); with it set,
 * a missing URL or an unreachable server FAILS in `beforeAll`.
 *
 * The visibility horizon is cluster-wide: an unrelated long transaction elsewhere on the lane only delays delivery,
 * so the "eventually delivered" assertions poll with a bounded deadline.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { W11_LIVE_PG_REQUIRED, createNotificationsScratchDatabase, type NotificationsScratchDatabase } from "./support/w11-live-pg.js";
import { createBackboneScratchDatabase, type BackboneScratchDatabase } from "./support/platform-backbone-ddl.js";
import { makeNotificationEnvelope } from "./support/envelopes.js";
import { NOTIFICATION_CHANNELS } from "../domain/types.js";
import {
  openBackboneReadConnection,
  postgresBackboneQueryPort,
  type BackboneQueryPort,
} from "../backbone/platform-backbone-reader.js";
import {
  NOTIFICATIONS_CONSUMER_NAME,
  consumeNotificationsOnce,
  type NotificationConsumePassResult,
} from "../backbone/notification-consumer.js";

const CHANNELS = { channels: NOTIFICATION_CHANNELS };

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-R notifications consumer (live PostgreSQL 17)", () => {
  let notifications: NotificationsScratchDatabase;
  let backbone: BackboneScratchDatabase;
  let readOnlyBackbone: postgres.Sql;
  let port: BackboneQueryPort;

  beforeAll(async () => {
    notifications = await createNotificationsScratchDatabase("w11r_notif", 20);
    backbone = await createBackboneScratchDatabase("w11r_notif_bb", 10);
    readOnlyBackbone = openBackboneReadConnection(backbone.url);
    port = postgresBackboneQueryPort(readOnlyBackbone);
  }, 60_000);

  afterAll(async () => {
    await readOnlyBackbone?.end({ timeout: 2 });
    if (notifications) await notifications.drop();
    if (backbone) await backbone.drop();
  });

  beforeEach(async () => {
    const sql = notifications.sql;
    await sql`DELETE FROM notification_dead_letters`;
    await sql`DELETE FROM notification_deliveries`;
    await sql`DELETE FROM notification_records`;
    await sql`DELETE FROM backbone_consumer_cursor`;
    await sql`DELETE FROM backbone_consumer_incidents`;
    await backbone.sql`DELETE FROM platform_event_backbone`;
  });

  type Row = { eventId: string; type: string; envelope: unknown };
  const asRow = (e: { eventId: string; type: string }): Row => ({ eventId: e.eventId, type: e.type, envelope: e });

  async function insertRows(tx: postgres.Sql | postgres.TransactionSql | postgres.ReservedSql, rows: Row[]): Promise<void> {
    for (const r of rows) {
      const text = JSON.stringify(r.envelope);
      await tx`
        INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (${r.eventId}::uuid, ${r.type}, ${text}, ${text}::text::jsonb)
      `;
    }
  }

  /** One committed backbone transaction holding `rows`. */
  async function publish(rows: Row[]): Promise<void> {
    await backbone.sql.begin((tx) => insertRows(tx, rows));
  }

  async function counts(): Promise<{ records: number; deliveries: number; perEventMax: number }> {
    const [r] = await notifications.sql<{ records: number; deliveries: number; per_event_max: number | null }[]>`
      SELECT (SELECT count(*)::int FROM notification_records) AS records,
             (SELECT count(*)::int FROM notification_deliveries) AS deliveries,
             (SELECT max(n)::int FROM (SELECT count(*) AS n FROM notification_records GROUP BY source_event_id) x) AS per_event_max
    `;
    return { records: r!.records, deliveries: r!.deliveries, perEventMax: r!.per_event_max ?? 0 };
  }

  async function recordedIds(): Promise<string[]> {
    const rows = await notifications.sql<{ id: string }[]>`
      SELECT source_event_id::text AS id FROM notification_records ORDER BY source_event_id
    `;
    return rows.map((r) => r.id);
  }

  async function rewind(): Promise<void> {
    await notifications.sql`
      UPDATE backbone_consumer_cursor
      SET last_append_xid = '0'::xid8, last_event_id = '00000000-0000-0000-0000-000000000000'::uuid
    `;
  }

  /** Runs passes until `done()` holds and a pass reads nothing (bounded; tolerant of a held cluster horizon). */
  async function consumeUntil(done: () => Promise<boolean>, deadlineMs = 30_000): Promise<NotificationConsumePassResult[]> {
    const passes: NotificationConsumePassResult[] = [];
    const deadline = Date.now() + deadlineMs;
    for (;;) {
      const r = await consumeNotificationsOnce(notifications.sql, port, { ...CHANNELS, lockTimeoutMs: 30_000 });
      passes.push(r);
      if (r.rowsRead === 0 && (await done())) return passes;
      if (Date.now() > deadline) throw new Error("consumeUntil: deadline passed");
      if (r.rowsRead === 0) await new Promise((res) => setTimeout(res, 50));
    }
  }

  it("(4) two consumers on a fresh cursor, then a rewound cursor with two concurrent consumers: one record per eventId, no new deliveries", async () => {
    const envelopes = Array.from({ length: 24 }, () => makeNotificationEnvelope());
    for (let i = 0; i < envelopes.length; i += 6) await publish(envelopes.slice(i, i + 6).map(asRow));
    const expected = envelopes.map((e) => e.eventId).sort();
    const allRecorded = async () => (await counts()).records === envelopes.length;

    await Promise.all([consumeUntil(allRecorded), consumeUntil(allRecorded)]);
    expect(await recordedIds()).toEqual(expected);
    const full = await counts();
    expect(full).toEqual({ records: 24, deliveries: 48, perEventMax: 1 });
    const cursorRows = await notifications.sql`SELECT 1 FROM backbone_consumer_cursor`;
    expect(cursorRows).toHaveLength(1);

    await rewind();
    const replays = await Promise.all([consumeUntil(allRecorded), consumeUntil(allRecorded)]);
    const replayed = replays.flat();
    expect(replayed.reduce((n, p) => n + p.recorded, 0)).toBe(0);
    expect(replayed.reduce((n, p) => n + p.deliveriesCreated, 0)).toBe(0);
    expect(replayed.reduce((n, p) => n + p.alreadyRecorded, 0)).toBe(24); // the rewound range is re-read exactly once
    expect(await counts()).toEqual(full);
    expect(await recordedIds()).toEqual(expected);
  }, 90_000);

  it("(4) an injected failure after recordNotification and before the cursor advance rolls both back; the next run records once", async () => {
    const envelopes = [makeNotificationEnvelope(), makeNotificationEnvelope(), makeNotificationEnvelope()];
    await publish(envelopes.map(asRow));
    const deadline = Date.now() + 30_000;
    let crashed = false;
    while (!crashed) {
      try {
        await consumeNotificationsOnce(notifications.sql, port, {
          ...CHANNELS,
          hooks: {
            beforeCursorAdvance: (r) => {
              if (r.recorded > 0) throw new Error("injected consumer crash");
            },
          },
        });
      } catch (err) {
        expect((err as Error).message).toMatch(/injected consumer crash/);
        crashed = true;
      }
      if (!crashed && Date.now() > deadline) throw new Error("rows never became visible");
    }
    expect(await counts()).toEqual({ records: 0, deliveries: 0, perEventMax: 0 });
    const [cursor] = await notifications.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM backbone_consumer_cursor WHERE last_append_xid <> '0'::xid8
    `;
    expect(cursor!.n).toBe(0);

    await consumeUntil(async () => (await counts()).records === 3);
    expect(await counts()).toEqual({ records: 3, deliveries: 6, perEventMax: 1 });
  }, 60_000);

  it("(5) a row whose transaction commits after a later row was appended is still delivered", async () => {
    const early = makeNotificationEnvelope();
    await publish([asRow(early)]);
    await consumeUntil(async () => (await counts()).records === 1);

    const late = makeNotificationEnvelope();
    const later = makeNotificationEnvelope();
    const held = await backbone.sql.reserve();
    try {
      await held`BEGIN`;
      await held`SELECT pg_current_xact_id()`; // the held transaction takes its xid FIRST (lower than `later`'s)
      await insertRows(held, [asRow(late)]);

      await publish([asRow(later)]); // commits while `late` is still in flight
      const [xids] = await backbone.sql<{ later_xid: string }[]>`
        SELECT append_xid::text AS later_xid FROM platform_event_backbone WHERE event_id = ${later.eventId}::uuid
      `;
      expect(xids!.later_xid).toBeTruthy();

      // `later` is committed but sits above the horizon held by `late`: it must NOT be consumed yet.
      const blocked = await consumeNotificationsOnce(notifications.sql, port, CHANNELS);
      expect(blocked.rowsRead).toBe(0);
      expect(await recordedIds()).toEqual([early.eventId]);

      await held`COMMIT`;
    } finally {
      held.release();
    }

    await consumeUntil(async () => (await counts()).records === 3);
    expect(await recordedIds()).toEqual([early.eventId, late.eventId, later.eventId].sort());
    expect((await counts()).perEventMax).toBe(1);
    const [cursor] = await notifications.sql<{ last_event_id: string }[]>`
      SELECT last_event_id::text AS last_event_id FROM backbone_consumer_cursor WHERE consumer_name = ${NOTIFICATIONS_CONSUMER_NAME}
    `;
    expect(cursor!.last_event_id).toBe(later.eventId); // highest append_xid: `later` (taken after `late`'s xid)
  }, 60_000);

  it("(6) other event types are ignored and the cursor advances only for notification.created", async () => {
    const n1 = makeNotificationEnvelope();
    const n2 = makeNotificationEnvelope();
    await publish([asRow(n1), { eventId: randomUUID(), type: "game.session.completed", envelope: { eventId: "g" } }]);
    await publish([asRow(n2)]);
    await publish([{ eventId: randomUUID(), type: "account.registered", envelope: { eventId: "a" } }]);

    await consumeUntil(async () => (await counts()).records === 2);
    expect(await recordedIds()).toEqual([n1.eventId, n2.eventId].sort());
    const cursors = await notifications.sql<{ event_type: string; last_event_id: string }[]>`
      SELECT event_type, last_event_id::text AS last_event_id FROM backbone_consumer_cursor
    `;
    expect(cursors).toEqual([{ event_type: "notification.created", last_event_id: n2.eventId }]);
    const [incidents] = await notifications.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM backbone_consumer_incidents`;
    expect(incidents!.n).toBe(0);
  }, 60_000);
});
