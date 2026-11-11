/**
 * @fileoverview W4-B — `fenceAndPurgeUser`: local anti-resurrection fence + durable-state purge,
 * plus the STRUCTURAL purge-inventory guarantee (a new L4 table cannot silently escape purge).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  L4_TABLE_INVENTORY,
  PoisonEventError,
  applyOrderedEvent,
  attachSnapshotAtWatermark,
  fenceAndPurgeUser,
  getProjectionStats,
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
  purgeTestEffects,
  snapshotMarker,
  uniqueProjection,
} from "./test-support.js";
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

const offer = (p: ProjectionIdentity, projector: OrderedProjector, owner: ReturnType<typeof newOwner>, seq: number) =>
  applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event: orderedEvent(owner, seq) });

async function rowCounts(userId: string) {
  const one = async (q: PromiseLike<ArrayLike<unknown>>) => (await q).length;
  return {
    checkpoints: await one(db.sql`SELECT 1 FROM projection_checkpoints WHERE user_id = ${userId}::uuid`),
    buffer: await one(db.sql`SELECT 1 FROM projection_gap_buffer WHERE user_id = ${userId}::uuid`),
    quarantine: await one(db.sql`SELECT 1 FROM projection_quarantine WHERE user_id = ${userId}::uuid`),
    effects: await one(db.sql`SELECT 1 FROM w4b_test_effects WHERE user_id = ${userId}::uuid`),
    fence: await one(db.sql`SELECT 1 FROM projection_subject_fence WHERE user_id = ${userId}::uuid`),
  };
}

/** Builds a user with durable state in EVERY table: applied effects, a buffered event, a quarantine. */
async function seedUser(p: ProjectionIdentity) {
  const owner = newOwner();
  const projector = new TestProjector(p, (e) => (e.sequence === 3 ? new PoisonEventError("BAD", "poison at 3") : null));
  await offer(p, projector, owner, 1);
  await offer(p, projector, owner, 2);
  await offer(p, projector, owner, 3); // quarantined
  await offer(p, projector, owner, 4); // buffered behind the poison
  return { owner, projector };
}

describe("W4-B fenceAndPurgeUser — one transaction removes ALL durable state and fences", () => {
  it("deletes checkpoints, buffer, quarantine and registered projection data, and persists the fence", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    const before = await rowCounts(owner.userId);
    expect(before).toEqual({ checkpoints: 1, buffer: 1, quarantine: 1, effects: 2, fence: 0 });

    const r = await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    expect(r).toEqual({ newlyFenced: true, checkpointsDeleted: 1, bufferedEventsDeleted: 1, quarantineDeleted: 1 });
    expect(await rowCounts(owner.userId)).toEqual({ checkpoints: 0, buffer: 0, quarantine: 0, effects: 0, fence: 1 });
  });

  it("leaves every OTHER user untouched", async () => {
    const p = uniqueProjection();
    const victim = await seedUser(p);
    const bystander = await seedUser(p);
    await fenceAndPurgeUser(db.sql, victim.owner.userId, { purgers: [purgeTestEffects] });
    expect(await rowCounts(bystander.owner.userId)).toEqual({ checkpoints: 1, buffer: 1, quarantine: 1, effects: 2, fence: 0 });
  });

  it("purges the user across EVERY projection name and version", async () => {
    const p1 = uniqueProjection(1);
    const p2: ProjectionIdentity = { name: p1.name, version: 2 };
    const p3 = uniqueProjection(1);
    const owner = newOwner();
    for (const p of [p1, p2, p3]) await offer(p, new TestProjector(p), owner, 1);
    expect((await rowCounts(owner.userId)).checkpoints).toBe(3);
    const r = await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    expect(r.checkpointsDeleted).toBe(3);
    expect(await rowCounts(owner.userId)).toMatchObject({ checkpoints: 0, effects: 0, fence: 1 });
  });

  it("is idempotent: the repeat call fences nothing new and deletes nothing", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    const again = await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    expect(again).toEqual({ newlyFenced: false, checkpointsDeleted: 0, bufferedEventsDeleted: 0, quarantineDeleted: 0 });
  });

  it("fencing a user with no state still persists the fence (a pre-emptive fence)", async () => {
    const userId = randomUUID();
    const r = await fenceAndPurgeUser(db.sql, userId);
    expect(r).toMatchObject({ newlyFenced: true, checkpointsDeleted: 0 });
    expect((await rowCounts(userId)).fence).toBe(1);
  });

  it("is atomic: a purger failure rolls back the fence AND every delete", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    await expect(
      fenceAndPurgeUser(db.sql, owner.userId, {
        purgers: [
          async () => {
            throw new Error("projection purger failed");
          },
        ],
      }),
    ).rejects.toThrow(/purger failed/);
    expect(await rowCounts(owner.userId)).toEqual({ checkpoints: 1, buffer: 1, quarantine: 1, effects: 2, fence: 0 });
  });

  it("is atomic: a failure injected just before COMMIT leaves nothing half-purged", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    await expect(
      fenceAndPurgeUser(db.sql, owner.userId, {
        purgers: [purgeTestEffects],
        beforeCommit: () => {
          throw new Error("crash before commit");
        },
      }),
    ).rejects.toThrow(/crash before commit/);
    expect(await rowCounts(owner.userId)).toEqual({ checkpoints: 1, buffer: 1, quarantine: 1, effects: 2, fence: 0 });
  });

  it("rejects a non-UUID subject before any work", async () => {
    await expect(fenceAndPurgeUser(db.sql, "not-a-uuid")).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
  });
});

describe("W4-B fenceAndPurgeUser — late events cannot resurrect the user", () => {
  it("a late ordered event for a fenced user is FENCED: no checkpoint, no buffer row, no effect", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });

    const projector = new TestProjector(p);
    for (const seq of [1, 5, 99]) expect(await offer(p, projector, owner, seq)).toEqual({ outcome: "FENCED" });
    expect(projector.calls).toEqual([]);
    expect(await rowCounts(owner.userId)).toEqual({ checkpoints: 0, buffer: 0, quarantine: 0, effects: 0, fence: 1 });
  });

  it("the fence applies across projections and versions that were never seen for the user", async () => {
    const owner = newOwner();
    await fenceAndPurgeUser(db.sql, owner.userId);
    const fresh = uniqueProjection(7);
    expect(await offer(fresh, new TestProjector(fresh), owner, 1)).toEqual({ outcome: "FENCED" });
    expect((await rowCounts(owner.userId)).checkpoints).toBe(0);
  });

  it("a snapshot attach for a fenced user is refused", async () => {
    const p = uniqueProjection();
    const owner = newOwner();
    await fenceAndPurgeUser(db.sql, owner.userId);
    const r = await attachSnapshotAtWatermark(db.sql, {
      projection: p,
      sourceName: SOURCE,
      sourceStream: owner.stream,
      userId: owner.userId,
      bootstrapMode: "FROM_ZERO",
      watermark: 3,
      applySnapshot: snapshotMarker(p, owner, 3),
      projector: new TestProjector(p),
      retry: retry1,
    });
    expect(r).toEqual({ outcome: "FENCED" });
    expect(await appliedEffects(db.sql, p, owner.stream)).toEqual([]);
  });

  it("a stream with NO user (non-user stream) is never subject to a user fence", async () => {
    const p = uniqueProjection();
    const stream = `global-${randomUUID()}`;
    const r = await applyOrderedEvent(db.sql, {
      projection: p,
      bootstrapMode: "FROM_ZERO",
      projector: { async applyEvent() {} },
      retry: retry1,
      event: { eventId: randomUUID(), sourceName: SOURCE, sourceStream: stream, userId: null, sequence: 1, occurredAt: null, envelope: { x: 1 } },
    });
    expect(r.outcome).toBe("APPLIED");
  });

  it("the fence is only a local L4 fence: it is a bare (user_id, fenced_at) row with no lifecycle or account semantics", async () => {
    const cols = await db.sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'projection_subject_fence' AND table_schema = current_schema() ORDER BY ordinal_position
    `;
    expect(cols.map((c) => String(c.column_name))).toEqual(["user_id", "fenced_at"]);
  });
});

describe("W4-B fenceAndPurgeUser — structural purge inventory", () => {
  it("every persistent L4 table is classified in L4_TABLE_INVENTORY and the inventory names no phantom table", async () => {
    const tables = await db.sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'w4b\\_test\\_%'
      ORDER BY table_name
    `;
    const actual = tables.map((t) => String(t.table_name)).filter((n) => !n.startsWith("pg_") && !n.endsWith("_migrations"));
    expect([...actual].sort()).toEqual(Object.keys(L4_TABLE_INVENTORY).sort());
  });

  it("every table with a user_id column is either purged by user_id or the deliberately retained fence", async () => {
    const userTables = await db.sql`
      SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE c.table_schema = current_schema() AND c.column_name = 'user_id' AND t.table_type = 'BASE TABLE'
        AND c.table_name NOT LIKE 'w4b\\_test\\_%'
      ORDER BY c.table_name
    `;
    expect(userTables.length).toBeGreaterThan(0);
    for (const row of userTables) {
      const name = String(row.table_name) as keyof typeof L4_TABLE_INVENTORY;
      expect(L4_TABLE_INVENTORY[name], `${name} must be classified`).toBeDefined();
      expect(["PURGED_BY_USER_ID", "RETAINED_FENCE"]).toContain(L4_TABLE_INVENTORY[name].category);
    }
  });

  it("W4-T: every NO_USER_DATA table really has NO user_id column (and the category is used only for the pointer and the rebuild record)", async () => {
    const noUser = Object.entries(L4_TABLE_INVENTORY).filter(([, v]) => v.category === "NO_USER_DATA").map(([k]) => k).sort();
    expect(noUser).toEqual(["projection_pointer", "projection_rebuilds"]);
    for (const name of noUser) {
      const col = await db.sql`
        SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ${name} AND column_name = 'user_id'
      `;
      expect(col, `${name} must hold no user_id`).toHaveLength(0);
    }
  });

  it("the only RETAINED_FENCE table is the fence itself", () => {
    const retained = Object.entries(L4_TABLE_INVENTORY).filter(([, v]) => v.category === "RETAINED_FENCE");
    expect(retained.map(([k]) => k)).toEqual(["projection_subject_fence"]);
  });

  it("every PURGED_BY_USER_ID table has a user_id column, so a purge by user_id can reach it", async () => {
    for (const [name, v] of Object.entries(L4_TABLE_INVENTORY)) {
      if (v.category !== "PURGED_BY_USER_ID") continue;
      const col = await db.sql`
        SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ${name} AND column_name = 'user_id'
      `;
      expect(col, `${name} needs user_id`).toHaveLength(1);
    }
  });

  it("after a purge no durable row in ANY inventory table still references the user (end-to-end proof)", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    for (const [name, v] of Object.entries(L4_TABLE_INVENTORY)) {
      if (v.category !== "PURGED_BY_USER_ID") continue;
      const rows = await db.sql.unsafe(`SELECT 1 FROM ${name} WHERE user_id = $1::uuid`, [owner.userId]);
      expect(rows, name).toHaveLength(0);
    }
  });

  it("purge leaves the aggregate stats consistent (no orphaned buffer / quarantine counted for the purged user)", async () => {
    const p = uniqueProjection();
    const { owner } = await seedUser(p);
    const before = await getProjectionStats(db.sql, { projectionName: p.name, projectionVersion: p.version });
    expect(before).toMatchObject({ streams: 1, bufferedEvents: 1, quarantineActive: 1 });
    await fenceAndPurgeUser(db.sql, owner.userId, { purgers: [purgeTestEffects] });
    const after = await getProjectionStats(db.sql, { projectionName: p.name, projectionVersion: p.version });
    expect(after).toMatchObject({ streams: 0, bufferedEvents: 0, quarantineActive: 0 });
  });
});
