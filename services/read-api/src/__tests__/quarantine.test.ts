/**
 * @fileoverview W4-B — consumer-owned poison isolation: stream-local blocking, idempotent
 * quarantine, unroutable poison, sanitization and the explicit re-drive primitive.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PoisonEventError,
  applyOrderedEvent,
  quarantineUnroutableEvent,
  redriveQuarantinedEvent,
  sanitizeReason,
  MAX_REASON_LENGTH,
  type ProjectionIdentity,
  type OrderedProjector,
} from "../index.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, TestProjector, appliedEffects, createTestEffectTable, newOwner, orderedEvent, uniqueProjection } from "./test-support.js";
import { randomUUID } from "node:crypto";

let db: TestDb;
const retry1 = { maxAttempts: 1 };

beforeAll(async () => {
  db = await createTestL4Database();
  await createTestEffectTable(db.sql);
});
afterAll(async () => {
  await db?.close();
});

const offer = (p: ProjectionIdentity, projector: OrderedProjector, owner: ReturnType<typeof newOwner>, seq: number, over = {}) =>
  applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event: orderedEvent(owner, seq, over) });

async function quarantine(p: ProjectionIdentity) {
  return db.sql`
    SELECT event_id, source_stream, user_id, sequence, error_code, error_message, state, attempt_count, envelope
    FROM projection_quarantine WHERE projection_name = ${p.name} AND projection_version = ${p.version} ORDER BY first_seen_at, event_id
  `;
}
async function cp(p: ProjectionIdentity, stream: string) {
  const [r] = await db.sql`
    SELECT last_applied_sequence, stream_state FROM projection_checkpoints
    WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream}
  `;
  return r ? { last: Number(r.last_applied_sequence), state: String(r.stream_state) } : null;
}

describe("W4-B poison isolation — a poisoned stream blocks ITSELF only", () => {
  it("poison at N: the stream blocks at N, later events are buffered (never applied across it), another stream keeps flowing", async () => {
    const p = uniqueProjection();
    const a = newOwner();
    const b = newOwner();
    const projector = new TestProjector(p, (e) => (e.sourceStream === a.stream && e.sequence === 2 ? new PoisonEventError("BAD_PAYLOAD", "unprocessable at 2") : null));

    expect((await offer(p, projector, a, 1)).outcome).toBe("APPLIED");
    expect(await offer(p, projector, a, 2)).toMatchObject({ outcome: "QUARANTINED", errorCode: "BAD_PAYLOAD", streamState: "QUARANTINED" });
    expect(await offer(p, projector, a, 3)).toMatchObject({ outcome: "BLOCKED_BY_QUARANTINE" });
    expect(await offer(p, projector, a, 4)).toMatchObject({ outcome: "BLOCKED_BY_QUARANTINE" });
    expect((await appliedEffects(db.sql, p, a.stream)).map((e) => e.sequence)).toEqual([1]); // N+1.. were NOT applied across the poison
    expect(await cp(p, a.stream)).toEqual({ last: 1, state: "QUARANTINED" });

    // stream B is untouched
    for (const seq of [1, 2, 3]) expect((await offer(p, projector, b, seq)).outcome).toBe("APPLIED");
    expect(await cp(p, b.stream)).toEqual({ last: 3, state: "LIVE" });
  });

  it("a routable quarantine row carries the stream, sequence, owner, sanitized reason and the validated envelope", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, () => new PoisonEventError("BAD_PAYLOAD", "unprocessable payload"));
    const event = orderedEvent(o, 1);
    await offer(p, projector, o, 1, { eventId: event.eventId, envelope: event.envelope });
    const [row] = await quarantine(p);
    expect(row).toMatchObject({ state: "QUARANTINED", error_code: "BAD_PAYLOAD", attempt_count: 1 });
    expect(String(row.event_id)).toBe(event.eventId);
    expect(String(row.source_stream)).toBe(o.stream);
    expect(String(row.user_id)).toBe(o.userId);
    expect(Number(row.sequence)).toBe(1);
    expect(row.envelope).not.toBeNull();
  });

  it("quarantine is IDEMPOTENT: a redelivery of the same event is ALREADY_QUARANTINED — no duplicate row, no retry, no attempt inflation", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, () => new PoisonEventError("BAD_PAYLOAD", "unprocessable"));
    const event = orderedEvent(o, 1);
    await applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event });
    const callsAfterFirst = projector.calls.length;
    for (let i = 0; i < 3; i++) {
      const again = await applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event });
      expect(again.outcome).toBe("ALREADY_QUARANTINED");
    }
    expect(projector.calls.length).toBe(callsAfterFirst); // the projector is never re-run for a quarantined event
    const rows = await quarantine(p);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].attempt_count)).toBe(1);
  });
});

describe("W4-B poison isolation — unroutable poison", () => {
  it("is quarantined by event id with sanitized metadata ONLY: no stream, no user, no payload — and it blocks nothing", async () => {
    const p = uniqueProjection();
    const eventId = randomUUID();
    await quarantineUnroutableEvent(db.sql, {
      projection: p,
      sourceName: SOURCE,
      eventId,
      errorCode: "INVALID_ENVELOPE",
      reason: new Error("connect failed postgres://svc:hunter2@db.internal/x with Bearer abc.def.ghi password=hunter2"),
    });
    const [row] = await quarantine(p);
    expect(row).toMatchObject({ source_stream: null, user_id: null, sequence: null, envelope: null, state: "QUARANTINED", error_code: "INVALID_ENVELOPE", attempt_count: 1 });
    expect(String(row.error_message)).not.toMatch(/hunter2|abc\.def\.ghi|postgres:\/\//);
    // no checkpoint was created: nothing is blocked
    const cps = await db.sql`SELECT 1 FROM projection_checkpoints WHERE projection_name = ${p.name}`;
    expect(cps).toHaveLength(0);
    // an unrelated stream flows
    const o = newOwner();
    expect((await offer(p, new TestProjector(p), o, 1)).outcome).toBe("APPLIED");
  });

  it("is idempotent per (projection, version, source, event)", async () => {
    const p = uniqueProjection();
    const eventId = randomUUID();
    for (let i = 0; i < 3; i++) {
      await quarantineUnroutableEvent(db.sql, { projection: p, sourceName: SOURCE, eventId, errorCode: "INVALID_ENVELOPE", reason: "bad" });
    }
    expect(await quarantine(p)).toHaveLength(1);
    // the same event id under ANOTHER projection version is a different record
    const p2: ProjectionIdentity = { name: p.name, version: 2 };
    await quarantineUnroutableEvent(db.sql, { projection: p2, sourceName: SOURCE, eventId, errorCode: "INVALID_ENVELOPE", reason: "bad" });
    expect(await quarantine(p2)).toHaveLength(1);
  });

  it("rejects a malformed error code (it is persisted and bounded)", async () => {
    const p = uniqueProjection();
    await expect(
      quarantineUnroutableEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: randomUUID(), errorCode: "not upper snake", reason: "x" }),
    ).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
  });
});

describe("W4-B poison isolation — sanitization", () => {
  it("strips secrets and bounds the reason to the persisted limit", () => {
    const dirty = `boom ${"x".repeat(2000)} postgresql://u:p@h/db Authorization: Bearer eyJabc.def.ghi secret=topsecret`;
    const clean = sanitizeReason(dirty);
    expect(clean.length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
    expect(clean).not.toMatch(/postgresql:\/\/|topsecret/);
    expect(sanitizeReason(new Error("  multi\n line   error "))).toBe("multi line error");
    expect(sanitizeReason("")).toBe("unknown error");
    expect(sanitizeReason({ toString: () => { throw new Error("x"); } })).toBe("unstringifiable error");
  });

  it("a projector error message is sanitized before it is persisted", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, () => new Error("write failed: postgres://svc:pw123@db/x password=pw123"));
    await offer(p, projector, o, 1);
    const [row] = await quarantine(p);
    expect(String(row.error_message)).not.toMatch(/pw123|postgres:\/\//);
    expect(row.error_code).toBe("PROJECTOR_RETRY_EXHAUSTED");
  });
});

describe("W4-B poison isolation — explicit re-drive primitive", () => {
  it("re-drives the stored validated event once the cause is fixed, drains the blocked tail and resolves the quarantine", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    let broken = true;
    const projector = new TestProjector(p, (e) => (broken && e.sequence === 2 ? new PoisonEventError("BAD", "fixable later") : null));
    await offer(p, projector, o, 1);
    const poisoned = orderedEvent(o, 2);
    await offer(p, projector, o, 2, { eventId: poisoned.eventId, envelope: poisoned.envelope });
    await offer(p, projector, o, 3);
    await offer(p, projector, o, 4);
    expect(await cp(p, o.stream)).toEqual({ last: 1, state: "QUARANTINED" });

    broken = false; // the cause is corrected
    const r = await redriveQuarantinedEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: poisoned.eventId, bootstrapMode: "FROM_ZERO", projector, retry: retry1 });
    expect(r).toMatchObject({ outcome: "REDRIVEN", apply: { outcome: "APPLIED", appliedThrough: 4, drained: 2, streamState: "LIVE" } });
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3, 4]);
    expect((await quarantine(p)).map((q) => q.state)).toEqual(["RESOLVED_BY_REDRIVE"]);
    // idempotent: a second re-drive finds nothing active
    expect(await redriveQuarantinedEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: poisoned.eventId, bootstrapMode: "FROM_ZERO", projector, retry: retry1 })).toEqual({ outcome: "NOT_QUARANTINED" });
  });

  it("a re-drive that fails again re-quarantines (attempts accumulate) and the stream stays blocked", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, (e) => (e.sequence === 1 ? new PoisonEventError("BAD", "still broken") : null));
    const ev = orderedEvent(o, 1);
    await offer(p, projector, o, 1, { eventId: ev.eventId, envelope: ev.envelope });
    const r = await redriveQuarantinedEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: ev.eventId, bootstrapMode: "FROM_ZERO", projector, retry: retry1 });
    expect(r).toMatchObject({ outcome: "REDRIVEN", apply: { outcome: "QUARANTINED" } });
    const rows = await quarantine(p);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: "QUARANTINED", attempt_count: 2 });
    expect(await cp(p, o.stream)).toEqual({ last: 0, state: "QUARANTINED" });
  });

  it("only a routable, still-current quarantine is re-drivable", async () => {
    const p = uniqueProjection();
    const projector = new TestProjector(p);
    const args = { projection: p, sourceName: SOURCE, bootstrapMode: "FROM_ZERO" as const, projector, retry: retry1 };
    expect(await redriveQuarantinedEvent(db.sql, { ...args, eventId: randomUUID() })).toEqual({ outcome: "NOT_FOUND" });
    const unroutable = randomUUID();
    await quarantineUnroutableEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: unroutable, errorCode: "INVALID_ENVELOPE", reason: "x" });
    expect(await redriveQuarantinedEvent(db.sql, { ...args, eventId: unroutable })).toEqual({ outcome: "NOT_REDRIVABLE" });
  });
});

describe("W4-B poison isolation — the schema enforces the quarantine invariants", () => {
  it("an unroutable row cannot carry a stream, an owner or a payload; routable rows carry stream AND sequence", async () => {
    const p = uniqueProjection();
    const base = (extra: string) => `
      INSERT INTO projection_quarantine (projection_name, projection_version, source_name, event_id, error_code, state, attempt_count ${extra.split("|")[0]})
      VALUES ('${p.name}', 1, '${SOURCE}', '${randomUUID()}', 'X_CODE', 'QUARANTINED', 1 ${extra.split("|")[1] ?? ""})`;
    await expect(db.sql.unsafe(base(", user_id|, '" + randomUUID() + "'"))).rejects.toThrow(); // unroutable + user
    await expect(db.sql.unsafe(base(", envelope|, '{\"x\":1}'::jsonb"))).rejects.toThrow(); // unroutable + payload
    await expect(db.sql.unsafe(base(", sequence|, 3"))).rejects.toThrow(); // sequence without stream
    await expect(db.sql.unsafe(base(", error_message|, '" + "x".repeat(501) + "'"))).rejects.toThrow(); // unbounded reason
    await expect(db.sql.unsafe(base("|").replace("'X_CODE'", "'bad code'"))).rejects.toThrow(); // unbounded code vocabulary
    await expect(db.sql.unsafe(base("|").replace("'QUARANTINED'", "'WHATEVER'"))).rejects.toThrow(); // state vocabulary
  });
});
