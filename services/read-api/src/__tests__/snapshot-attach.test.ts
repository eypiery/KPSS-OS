/**
 * @fileoverview W4-B — the GENERIC transactional snapshot-attach primitive and the
 * SNAPSHOT_REQUIRED warming behaviour. The tests never fetch a snapshot (there is no source
 * client in W4-B): the "snapshot" is a callback that writes a marker through the L4 transaction.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PoisonEventError,
  SnapshotRegressionError,
  applyOrderedEvent,
  attachSnapshotAtWatermark,
  fenceAndPurgeUser,
  type AttachOutcome,
  type BootstrapMode,
  type OrderedProjector,
  type ProjectionIdentity,
} from "../index.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import {
  SOURCE,
  TestProjector,
  appliedEffects,
  createTestEffectTable,
  newOwner,
  orderedEvent,
  snapshotMarker,
  uniqueProjection,
} from "./test-support.js";

let db: TestDb;
const retry1 = { maxAttempts: 1 };

beforeAll(async () => {
  db = await createTestL4Database();
  await createTestEffectTable(db.sql);
});
afterAll(async () => {
  await db?.close();
});

const offer = (p: ProjectionIdentity, projector: OrderedProjector, owner: ReturnType<typeof newOwner>, seq: number, mode: BootstrapMode = "SNAPSHOT_REQUIRED") =>
  applyOrderedEvent(db.sql, { projection: p, bootstrapMode: mode, projector, retry: retry1, event: orderedEvent(owner, seq) });

function attach(
  p: ProjectionIdentity,
  projector: OrderedProjector,
  owner: ReturnType<typeof newOwner>,
  watermark: number,
  over: { mode?: BootstrapMode; failAfterWrite?: boolean; userId?: string | null } = {},
): Promise<AttachOutcome> {
  return attachSnapshotAtWatermark(db.sql, {
    projection: p,
    sourceName: SOURCE,
    sourceStream: owner.stream,
    userId: over.userId === undefined ? owner.userId : over.userId,
    bootstrapMode: over.mode ?? "SNAPSHOT_REQUIRED",
    watermark,
    applySnapshot: snapshotMarker(p, owner, watermark, over.failAfterWrite),
    projector,
    retry: retry1,
  });
}

async function cp(p: ProjectionIdentity, stream: string) {
  const [r] = await db.sql`
    SELECT last_applied_sequence, highest_seen_sequence, stream_state, baseline_attached
    FROM projection_checkpoints
    WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_name = ${SOURCE} AND source_stream = ${stream}
  `;
  return r ? { last: Number(r.last_applied_sequence), highest: Number(r.highest_seen_sequence), state: String(r.stream_state), attached: Boolean(r.baseline_attached) } : null;
}
async function buffered(p: ProjectionIdentity, stream: string): Promise<number[]> {
  const rows = await db.sql`
    SELECT sequence FROM projection_gap_buffer
    WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream} ORDER BY sequence
  `;
  return rows.map((r) => Number(r.sequence));
}
async function quarantineStates(p: ProjectionIdentity): Promise<string[]> {
  const rows = await db.sql`SELECT state FROM projection_quarantine WHERE projection_name = ${p.name} AND projection_version = ${p.version} ORDER BY state`;
  return rows.map((r) => String(r.state));
}

describe("W4-B snapshot attach — baseline at watermark W, then the buffered tail", () => {
  it("applies the baseline, sets last_applied_sequence = W and drains the contiguous tail > W", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [6, 7]) await offer(p, projector, o, seq); // WARMING: buffered, nothing applied
    expect(await cp(p, o.stream)).toMatchObject({ state: "WARMING", attached: false });

    const r = await attach(p, projector, o, 5);
    expect(r).toMatchObject({ outcome: "ATTACHED", watermark: 5, appliedThrough: 7, drained: 2, streamState: "LIVE", blockedBy: null });
    const effects = await appliedEffects(db.sql, p, o.stream);
    expect(effects.map((e) => [e.kind, e.sequence])).toEqual([["SNAPSHOT", 5], ["EVENT", 6], ["EVENT", 7]]); // baseline FIRST, then the tail in order
    expect(await cp(p, o.stream)).toMatchObject({ last: 7, state: "LIVE", attached: true });
    expect(await buffered(p, o.stream)).toEqual([]);
  });

  it("buffered events with sequence <= W are REMOVED (the snapshot already covers them) and never re-applied", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [1, 2, 3, 4]) await offer(p, projector, o, seq);
    const r = await attach(p, projector, o, 3);
    expect(r).toMatchObject({ outcome: "ATTACHED", appliedThrough: 4, drained: 1, streamState: "LIVE" });
    expect(projector.calls.map((c) => c.sequence)).toEqual([4]); // 1..3 were covered by the snapshot, only 4 was a tail event
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([3, 4]);
    expect(await buffered(p, o.stream)).toEqual([]);
  });

  it("a snapshot that covers the WHOLE buffer leaves no event effects", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [6, 7]) await offer(p, projector, o, seq);
    await attach(p, projector, o, 7);
    expect(projector.calls).toEqual([]);
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.kind)).toEqual(["SNAPSHOT"]);
    expect(await cp(p, o.stream)).toMatchObject({ last: 7, state: "LIVE" });
  });

  it("a tail beyond a gap stays buffered after the attach (the stream is GAP, not LIVE)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [6, 8]) await offer(p, projector, o, seq);
    const r = await attach(p, projector, o, 5);
    expect(r).toMatchObject({ outcome: "ATTACHED", appliedThrough: 6, drained: 1, streamState: "GAP" });
    expect(await buffered(p, o.stream)).toEqual([8]);
    // 7 arrives later and closes the gap
    await offer(p, projector, o, 7, "SNAPSHOT_REQUIRED");
    expect(await cp(p, o.stream)).toMatchObject({ last: 8, state: "LIVE" });
  });

  it("W = 0 baselines a legacy stream that has pre-stream state but no events yet", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [1, 2]) await offer(p, projector, o, seq);
    await attach(p, projector, o, 0);
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => [e.kind, e.sequence])).toEqual([["SNAPSHOT", 0], ["EVENT", 1], ["EVENT", 2]]);
    expect(await cp(p, o.stream)).toMatchObject({ last: 2, state: "LIVE" });
  });

  it("re-attaching at the same watermark is idempotent for the stream position", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await attach(p, projector, o, 4);
    await attach(p, projector, o, 4);
    expect(await cp(p, o.stream)).toMatchObject({ last: 4, state: "LIVE", attached: true });
  });

  it("an event at or below the attached watermark is a DUPLICATE afterwards (overlap is absorbed)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await attach(p, projector, o, 5);
    expect((await offer(p, projector, o, 5)).outcome).toBe("DUPLICATE");
    expect((await offer(p, projector, o, 3)).outcome).toBe("DUPLICATE");
    expect((await offer(p, projector, o, 6)).outcome).toBe("APPLIED");
  });
});

describe("W4-B snapshot attach — atomicity", () => {
  it("a snapshot callback failure does NOT advance the checkpoint and leaves no partial effect", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [6, 7]) await offer(p, projector, o, seq);

    await expect(attach(p, projector, o, 5, { failAfterWrite: true })).rejects.toThrow(/snapshot callback failed/);
    expect(await cp(p, o.stream)).toMatchObject({ last: 0, state: "WARMING", attached: false }); // not advanced, not attached
    expect(await appliedEffects(db.sql, p, o.stream)).toEqual([]); // the marker the callback wrote was rolled back
    expect(await buffered(p, o.stream)).toEqual([6, 7]); // the tail is intact

    // a clean retry succeeds
    expect((await attach(p, projector, o, 5)).outcome).toBe("ATTACHED");
    expect(await cp(p, o.stream)).toMatchObject({ last: 7, state: "LIVE" });
  });

  it("a snapshot older than the already-applied position is refused (it would silently lose applied events)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await attach(p, projector, o, 5);
    await offer(p, projector, o, 6);
    await offer(p, projector, o, 7);
    await expect(attach(p, projector, o, 6)).rejects.toBeInstanceOf(SnapshotRegressionError);
    expect(await cp(p, o.stream)).toMatchObject({ last: 7 });
  });

  it("rejects an invalid watermark and a wrong bootstrap mode before any work", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const w of [-1, 1.5, Number.NaN]) await expect(attach(p, projector, o, w)).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
    await attach(p, projector, o, 1);
    await expect(attach(p, projector, o, 2, { mode: "FROM_ZERO" })).rejects.toMatchObject({ code: "BOOTSTRAP_MODE_MISMATCH" });
  });
});

describe("W4-B snapshot attach — poison, quarantine and the fence", () => {
  it("a snapshot at W >= the blocked sequence supersedes the quarantine and unblocks the stream", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, (e) => (e.sequence === 2 ? new PoisonEventError("BAD", "poison at 2") : null));
    await attach(p, projector, o, 0, { mode: "FROM_ZERO" });
    await offer(p, projector, o, 1, "FROM_ZERO");
    expect((await offer(p, projector, o, 2, "FROM_ZERO")).outcome).toBe("QUARANTINED");
    await offer(p, projector, o, 3, "FROM_ZERO"); // blocked behind the poison
    expect(await cp(p, o.stream)).toMatchObject({ last: 1, state: "QUARANTINED" });
    expect(await buffered(p, o.stream)).toEqual([3]);

    const r = await attach(p, projector, o, 2, { mode: "FROM_ZERO" }); // the snapshot at W=2 already contains 2's effect
    expect(r).toMatchObject({ outcome: "ATTACHED", appliedThrough: 3, drained: 1, streamState: "LIVE" });
    expect(await quarantineStates(p)).toEqual(["RESOLVED_BY_SNAPSHOT"]);
    expect(await cp(p, o.stream)).toMatchObject({ last: 3, state: "LIVE" });
  });

  it("a re-attach at the SAME watermark does not supersede a poisoned next sequence: the stream stays QUARANTINED", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, (e) => (e.sequence === 2 ? new PoisonEventError("BAD", "poison at 2") : null));
    await offer(p, projector, o, 1, "FROM_ZERO");
    await offer(p, projector, o, 2, "FROM_ZERO");
    await attach(p, projector, o, 1, { mode: "FROM_ZERO" });
    expect(await cp(p, o.stream)).toMatchObject({ last: 1, state: "QUARANTINED" });
    expect(await quarantineStates(p)).toEqual(["QUARANTINED"]);
  });

  it("a locally fenced user cannot be baselined: FENCED, no checkpoint, no effect", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await fenceAndPurgeUser(db.sql, o.userId);
    const r = await attach(p, projector, o, 3);
    expect(r).toEqual({ outcome: "FENCED" });
    expect(await cp(p, o.stream)).toBeNull();
    expect(await appliedEffects(db.sql, p, o.stream)).toEqual([]);
  });
});
