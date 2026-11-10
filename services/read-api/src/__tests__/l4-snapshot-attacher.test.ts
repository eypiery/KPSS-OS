/**
 * W4-J-T03 — L4SnapshotAttacher: delegation to the replace-at-watermark helper, idempotent re-attachment, fenced learners and
 * store write failures. The helper's own transactional atomicity is covered by the W4-I database tests; here the store is a
 * recording stand-in with the same all-or-nothing contract (a throw commits nothing).
 */

import { describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { StudySessionSnapshotItem } from "@kpss/contracts";
import { BootstrapInvariantError, type StudySessionSnapshotPayload } from "../bootstrap/types.js";
import { createL4SnapshotAttacher, type L4AttachFunction } from "../bootstrap/l4-snapshot-attacher.js";

const USER = "00000000-0000-4000-8000-0000000e0001";
const sql = {} as postgres.Sql;
const projection = { name: "learner_home", version: 1 };
const item = (n: number) => ({ studySessionId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` }) as unknown as StudySessionSnapshotItem;
const payload = (seq = 7, ids = [1, 2]): StudySessionSnapshotPayload => ({
  userId: USER.toUpperCase(),
  preparationId: "00000000-0000-4000-8000-0000000p0001".replace("p", "0"),
  watermark: { stream: USER, streamSequence: seq },
  items: ids.map(item),
});

/** All-or-nothing in-memory store: rows and the watermark change together or not at all; older watermarks are refused. */
function fakeStore(failOnWrite = false) {
  const committed = { rows: [] as string[], watermark: -1 };
  const calls: Parameters<L4AttachFunction>[1][] = [];
  const attach: L4AttachFunction = async (_sql, o) => {
    calls.push(o);
    if (o.watermark < committed.watermark) throw Object.assign(new Error("regression secret detail"), { name: "SnapshotRegressionError" });
    const staged = o.items.map((i) => i.studySessionId);
    if (failOnWrite) throw Object.assign(new Error("connection string leaked"), { name: "PostgresError" });
    committed.rows = staged;
    committed.watermark = o.watermark;
    return { outcome: "ATTACHED", watermark: o.watermark, appliedThrough: o.watermark, drained: 0, streamState: "LIVE", blockedBy: null } as never;
  };
  return { committed, calls, attach };
}

const make = (attach: L4AttachFunction) => createL4SnapshotAttacher({ sql, projection, sourceName: "progress", bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 2 }, attach });

describe("attachment", () => {
  it("passes the complete snapshot with the learner stream and watermark to the store in one call", async () => {
    const store = fakeStore();
    const r = await make(store.attach).attachSnapshot(payload());
    expect(r).toEqual({ status: "attached", userId: USER, watermark: { stream: USER, streamSequence: 7 }, itemCount: 2, streamState: "LIVE" });
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]).toMatchObject({ projection, sourceName: "progress", sourceStream: USER, userId: USER, bootstrapMode: "SNAPSHOT_REQUIRED", watermark: 7, retry: { maxAttempts: 2 } });
    expect(store.calls[0].items).toHaveLength(2);
    expect(store.committed.rows).toHaveLength(2);
  });

  it("is idempotent: attaching the same payload twice leaves identical committed state", async () => {
    const store = fakeStore();
    const attacher = make(store.attach);
    const first = await attacher.attachSnapshot(payload());
    const snapshotAfterFirst = JSON.stringify(store.committed);
    const second = await attacher.attachSnapshot(payload());
    expect(second).toEqual(first);
    expect(JSON.stringify(store.committed)).toBe(snapshotAfterFirst);
  });

  it("an empty snapshot is attached (the learner has no sessions)", async () => {
    const store = fakeStore();
    expect(await make(store.attach).attachSnapshot(payload(0, []))).toMatchObject({ status: "attached", itemCount: 0 });
  });

  it("reports a fenced learner without claiming an attachment", async () => {
    const r = await make(async () => ({ outcome: "FENCED" })).attachSnapshot(payload());
    expect(r).toEqual({ status: "fenced", userId: USER });
  });

  it("carries the post-drain stream state: a baseline whose tail drain is held by a quarantine is not reported as LIVE", async () => {
    const attach: L4AttachFunction = async () =>
      ({ outcome: "ATTACHED", watermark: 7, appliedThrough: 8, drained: 1, streamState: "QUARANTINED", blockedBy: { eventId: "e", reason: "poison" } }) as never;
    expect(await make(attach).attachSnapshot(payload())).toMatchObject({ status: "attached", streamState: "QUARANTINED" });
  });

  it("an outcome the attacher does not know is a failure, never a silent attachment", async () => {
    const r = await make(async () => ({ outcome: "SOMETHING_NEW" }) as never).attachSnapshot(payload());
    expect(r).toMatchObject({ status: "failed", code: "ATTACHMENT_FAILED" });
  });
});

describe("failure handling", () => {
  it("returns ATTACHMENT_FAILED on a store write failure, commits nothing and does not leak the raw error message", async () => {
    const store = fakeStore(true);
    const r = await make(store.attach).attachSnapshot(payload());
    expect(r).toEqual({ status: "failed", userId: USER, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (PostgresError)" });
    expect(store.committed).toEqual({ rows: [], watermark: -1 });
  });

  it("a regressing (older) watermark is a failure and leaves the newer snapshot intact", async () => {
    const store = fakeStore();
    const attacher = make(store.attach);
    await attacher.attachSnapshot(payload(9, [1, 2, 3]));
    const r = await attacher.attachSnapshot(payload(4, [1]));
    expect(r).toMatchObject({ status: "failed", code: "ATTACHMENT_FAILED", message: "L4 attachment failed (SnapshotRegressionError)" });
    expect(store.committed).toEqual({ rows: payload(9, [1, 2, 3]).items.map((i) => i.studySessionId), watermark: 9 });
  });

  it("throws on a malformed payload before touching the store", async () => {
    const store = fakeStore();
    const attacher = make(store.attach);
    await expect(attacher.attachSnapshot({ ...payload(), userId: "" })).rejects.toBeInstanceOf(BootstrapInvariantError);
    await expect(attacher.attachSnapshot({ ...payload(), items: null as never })).rejects.toBeInstanceOf(BootstrapInvariantError);
    expect(store.calls).toHaveLength(0);
  });
});
