/**
 * @fileoverview W4-B — consumer/projection lag & freshness state (library only): the metric
 * set is low-cardinality, carries no business identifier and locks no numeric SLO.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PoisonEventError,
  applyOrderedEvent,
  getProjectionStats,
  getStreamFreshness,
  quarantineUnroutableEvent,
  type OrderedProjector,
  type ProjectionIdentity,
} from "../index.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, TestProjector, createTestEffectTable, newOwner, orderedEvent, uniqueProjection } from "./test-support.js";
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

const offer = (p: ProjectionIdentity, projector: OrderedProjector, owner: ReturnType<typeof newOwner>, seq: number, mode: "FROM_ZERO" | "SNAPSHOT_REQUIRED" = "FROM_ZERO") =>
  applyOrderedEvent(db.sql, { projection: p, bootstrapMode: mode, projector, retry: retry1, event: orderedEvent(owner, seq) });

const filter = (p: ProjectionIdentity) => ({ projectionName: p.name, projectionVersion: p.version });

describe("W4-B observability — projection stats", () => {
  it("an empty projection reports zeros and null ages (never NaN)", async () => {
    const p = uniqueProjection();
    const s = await getProjectionStats(db.sql, filter(p));
    expect(s).toMatchObject({
      streams: 0,
      byState: { WARMING: 0, LIVE: 0, GAP: 0, QUARANTINED: 0 },
      gapStreams: 0,
      bufferedEvents: 0,
      oldestBufferedAgeSeconds: null,
      oldestGapAgeSeconds: null,
      quarantineActive: 0,
      unroutableQuarantineActive: 0,
      oldestQuarantineAgeSeconds: null,
      maxSequenceLag: 0,
      maxAppliedSequence: 0,
      maxHighestSeenSequence: 0,
      newestLastAppliedAt: null,
      oldestLastAppliedAt: null,
      newestAsOf: null,
      oldestAsOf: null,
    });
  });

  it("counts streams by state, gaps, buffered events, quarantines and the sequence lag", async () => {
    const p = uniqueProjection();
    const live = newOwner();
    const gap = newOwner();
    const poisoned = newOwner();
    const warming = newOwner();
    const projector = new TestProjector(p, (e) => (e.sourceStream === poisoned.stream && e.sequence === 2 ? new PoisonEventError("BAD", "poison") : null));

    for (const s of [1, 2, 3]) await offer(p, projector, live, s);
    await offer(p, projector, gap, 1);
    await offer(p, projector, gap, 4);
    await offer(p, projector, gap, 5);
    await offer(p, projector, poisoned, 1);
    await offer(p, projector, poisoned, 2);
    await offer(p, projector, poisoned, 3);
    await applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "SNAPSHOT_REQUIRED", projector, retry: retry1, event: orderedEvent(warming, 7) });
    await quarantineUnroutableEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: randomUUID(), errorCode: "INVALID_ENVELOPE", reason: "bad" });

    const s = await getProjectionStats(db.sql, filter(p));
    expect(s.streams).toBe(4);
    expect(s.byState).toEqual({ WARMING: 1, LIVE: 1, GAP: 1, QUARANTINED: 1 });
    expect(s.gapStreams).toBe(1);
    expect(s.bufferedEvents).toBe(2 /* gap: 4,5 */ + 1 /* poisoned: 3 */ + 1 /* warming: 7 */);
    expect(s.quarantineActive).toBe(2); // the routable poison + the unroutable one
    expect(s.unroutableQuarantineActive).toBe(1);
    expect(s.maxAppliedSequence).toBe(3);
    expect(s.maxHighestSeenSequence).toBe(7);
    expect(s.maxSequenceLag).toBe(7); // the warming stream: seen 7, applied 0
    expect(s.oldestBufferedAgeSeconds).not.toBeNull();
    expect(s.oldestGapAgeSeconds).not.toBeNull();
    expect(s.oldestQuarantineAgeSeconds).not.toBeNull();
    expect(s.newestLastAppliedAt).not.toBeNull();
    expect(s.newestAsOf).toBe("2026-09-08T09:00:00.000Z");
  });

  it("is scoped to a projection name and version (versions are isolated)", async () => {
    const v1 = uniqueProjection(1);
    const v2: ProjectionIdentity = { name: v1.name, version: 2 };
    const o = newOwner();
    await offer(v1, new TestProjector(v1), o, 1);
    await offer(v1, new TestProjector(v1), o, 2);
    await offer(v2, new TestProjector(v2), o, 1);
    expect((await getProjectionStats(db.sql, filter(v1))).maxAppliedSequence).toBe(2);
    expect((await getProjectionStats(db.sql, filter(v2))).maxAppliedSequence).toBe(1);
    expect((await getProjectionStats(db.sql, { projectionName: v1.name })).streams).toBe(2); // both versions
  });

  it("a version filter without a name is rejected", async () => {
    await expect(getProjectionStats(db.sql, { projectionVersion: 1 })).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
  });

  it("a resolved quarantine no longer counts as active", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    let broken = true;
    const projector = new TestProjector(p, (e) => (broken && e.sequence === 1 ? new PoisonEventError("BAD", "poison") : null));
    const ev = orderedEvent(o, 1);
    await applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event: ev });
    expect((await getProjectionStats(db.sql, filter(p))).quarantineActive).toBe(1);
    broken = false;
    const { redriveQuarantinedEvent } = await import("../index.js");
    await redriveQuarantinedEvent(db.sql, { projection: p, sourceName: SOURCE, eventId: ev.eventId, bootstrapMode: "FROM_ZERO", projector, retry: retry1 });
    expect((await getProjectionStats(db.sql, filter(p))).quarantineActive).toBe(0);
  });
});

describe("W4-B observability — no business identifiers, no numeric SLO", () => {
  it("the stats object carries only numbers, ISO instants and booleans — never a user id, stream, event id or label", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    await offer(p, new TestProjector(p), o, 1);
    const stats = await getProjectionStats(db.sql, filter(p));
    const flat = JSON.stringify(stats);
    expect(flat).not.toContain(o.userId);
    expect(flat).not.toContain(o.stream);
    expect(flat).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    const walk = (v: unknown, path: string) => {
      if (v !== null && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
      else expect(["number", "string", "boolean"].includes(typeof v) || v === null, path).toBe(true);
    };
    walk(stats, "stats");
  });

  it("the library exports no SLO / threshold / alert constant", async () => {
    const lib = (await import("../index.js")) as Record<string, unknown>;
    for (const name of Object.keys(lib)) {
      expect(name, name).not.toMatch(/SLO|THRESHOLD|ALERT|DEFAULT_MAX_ATTEMPTS|DEFAULT_RETRY/i);
    }
  });
});

describe("W4-B observability — keyed stream freshness (the R7 freshness metadata)", () => {
  it("reports the applied watermark, highest seen, state, as_of and buffered count for one stream", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    expect(await getStreamFreshness(db.sql, { projection: p, sourceName: SOURCE, sourceStream: o.stream })).toBeNull();
    await offer(p, projector, o, 1);
    await offer(p, projector, o, 2);
    await offer(p, projector, o, 5);
    const f = await getStreamFreshness(db.sql, { projection: p, sourceName: SOURCE, sourceStream: o.stream });
    expect(f).toMatchObject({
      state: "GAP",
      baselineAttached: true,
      appliedWatermark: 2,
      highestSeenSequence: 5,
      bufferedEvents: 1,
      asOf: "2026-09-08T09:00:00.000Z",
    });
    expect(f?.lastAppliedAt).not.toBeNull();
  });

  it("a WARMING stream has no applied watermark and no last-applied time", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    await offer(p, new TestProjector(p), o, 3, "SNAPSHOT_REQUIRED");
    const f = await getStreamFreshness(db.sql, { projection: p, sourceName: SOURCE, sourceStream: o.stream });
    expect(f).toMatchObject({ state: "WARMING", baselineAttached: false, appliedWatermark: 0, highestSeenSequence: 3, lastAppliedAt: null, bufferedEvents: 1 });
  });

  it("validates its input", async () => {
    await expect(getStreamFreshness(db.sql, { projection: { name: "Bad", version: 1 }, sourceName: SOURCE, sourceStream: "x" })).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
    await expect(getStreamFreshness(db.sql, { projection: uniqueProjection(), sourceName: SOURCE, sourceStream: "" })).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
  });
});
