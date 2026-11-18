/**
 * W11-N test (5), default lane (WAVE11_EXECUTION_BRIEF §4 "W11-N"): an invalid envelope is rejected BEFORE any SQL —
 * `kind: "mention"` (no producer, excluded from the closed v1 vocabulary), an `aggregateId` that differs from
 * `payload.sourceKey`, an open payload, too many params — and nothing is written (a spy `Sql` sees zero calls).
 * The live-PG twin (`notifications.live-pg.test.ts`) proves the same against real tables.
 */

import { describe, expect, it } from "vitest";
import type postgres from "postgres";
import {
  InvalidNotificationEnvelopeError,
  assertValidNotificationEnvelope,
  recordNotification,
  recordNotificationInTransaction,
} from "../domain/record-notification.js";
import { NOTIFICATION_CHANNELS, deliveryIdempotencyKey } from "../domain/types.js";
import { makeNotificationEnvelope } from "./support/envelopes.js";
import { createSpySql } from "./support/spy-sql.js";

const ALL_CHANNELS = { channels: NOTIFICATION_CHANNELS };

describe("W11-N recordNotification envelope validation (no SQL on rejection)", () => {
  const invalid: [string, unknown][] = [
    ["kind mention", makeNotificationEnvelope({ kind: "mention" })],
    ["kind social.mention", makeNotificationEnvelope({ kind: "social.mention" })],
    [
      "aggregateId differs from sourceKey",
      { ...makeNotificationEnvelope({ sourceKey: "social.comment:a" }), aggregateId: "social.comment:b" },
    ],
    [
      "extra payload field",
      (() => {
        const e = makeNotificationEnvelope();
        return { ...e, payload: { ...e.payload, extra: "x" } };
      })(),
    ],
    [
      "9 params",
      makeNotificationEnvelope({
        params: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, "v"])) as Record<string, string>,
      }),
    ],
    ["129-char param value", makeNotificationEnvelope({ params: { a: "x".repeat(129) } })],
    ["non-uuid recipient", makeNotificationEnvelope({ recipientUserId: "not-a-uuid" })],
    ["wrong type", { ...makeNotificationEnvelope(), type: "notification.updated" }],
    ["null", null],
  ];

  for (const [name, envelope] of invalid) {
    it(`rejects ${name} with zero SQL calls`, async () => {
      const spy = createSpySql();
      await expect(
        recordNotification(spy.sql as unknown as postgres.TransactionSql, envelope, ALL_CHANNELS)
      ).rejects.toBeInstanceOf(InvalidNotificationEnvelopeError);
      await expect(recordNotificationInTransaction(spy.sql, envelope, ALL_CHANNELS)).rejects.toBeInstanceOf(
        InvalidNotificationEnvelopeError
      );
      expect(spy.calls).toEqual([]);
    });
  }

  it("accepts each v1 kind (social.follow, social.comment, social.like) at the validation step", () => {
    for (const kind of ["social.follow", "social.comment", "social.like"]) {
      expect(() => assertValidNotificationEnvelope(makeNotificationEnvelope({ kind }))).not.toThrow();
    }
  });

  it("rejects an unknown or empty channel list before inserting anything beyond validation", async () => {
    const spy = createSpySql();
    await expect(
      recordNotification(spy.sql as unknown as postgres.TransactionSql, makeNotificationEnvelope(), {
        channels: [] as never[],
      })
    ).rejects.toThrow(/at least one channel/);
    await expect(
      recordNotification(spy.sql as unknown as postgres.TransactionSql, makeNotificationEnvelope(), {
        channels: ["sms" as never],
      })
    ).rejects.toThrow(/unknown channel/);
    expect(spy.calls).toEqual([]);
  });

  it("has no default channel list: a caller that omits the enabled channels fails closed with zero SQL", async () => {
    const spy = createSpySql();
    const untyped = recordNotification as unknown as (tx: unknown, envelope: unknown, options?: unknown) => Promise<unknown>;
    await expect(untyped(spy.sql, makeNotificationEnvelope())).rejects.toThrow(/enabled channel list is required/);
    await expect(untyped(spy.sql, makeNotificationEnvelope(), {})).rejects.toThrow(/enabled channel list is required/);
    const untypedTx = recordNotificationInTransaction as unknown as (sql: unknown, envelope: unknown) => Promise<unknown>;
    await expect(untypedTx(spy.sql, makeNotificationEnvelope())).rejects.toThrow(/enabled channel list is required/);
    expect(spy.calls).toEqual([]);
  });

  it("derives the stable per-channel idempotency key as <record_id>:<channel>", () => {
    expect(deliveryIdempotencyKey("00000000-0000-4000-8000-000000000001", "mock-email")).toBe(
      "00000000-0000-4000-8000-000000000001:mock-email"
    );
  });
});
