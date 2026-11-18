/**
 * @fileoverview W7-T — the progress-api → `platform_event_backbone` relay and the F-JSONB writer fix on the live
 * PostgreSQL 17 lane (WAVE7_EXECUTION_BRIEF §2 T5, T17, §4 W7-T, §7 L-5). Run:
 *
 *   W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL> npx vitest run \
 *     services/progress-api/src/__tests__/platform-outbox-relay.live-pg.test.ts
 *
 * Without `W7_LIVE_PG_REQUIRED=1` the describe SKIPS (evidence of nothing, T17); with it, an unusable lane FAILS in
 * `beforeAll` (never a PGlite fallback). Two scratch databases: the Progress source and the platform backbone (the
 * Spring `PostgresEventBackbone.ensureSchema()` DDL, verbatim; the Node `event_backbone` schema lives there too).
 *
 *  - F-JSONB: the real postgres.js driver stores every `domain_outbox` envelope (the study.session.completed v2 insert,
 *    `insertProgressOutboxEvent`, the five max-size goldens) and every Node backbone envelope as a jsonb OBJECT; a legacy
 *    jsonb STRING-scalar row is still read by the Node relay claim and by the platform relay;
 *  - a late-committing outbox row is delivered after a later one (anti-join, no cursor);
 *  - an idempotent re-run; a conflicting envelope under the same event id fails closed;
 *  - the single-flight lock: a pass while another holds it is `busy`;
 *  - an import emitting 1 200 facts for one learner lands in platform transactions of <= 500 rows, all 1 200 present;
 *  - `pruneProcessedOutbox` keeps a Node-processed but platform-undelivered fact, prunes a delivered one and prunes other
 *    types as before;
 *  - the worker entry `runPlatformRelayIfEnabled` against a real connection.
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUDY_SESSION_CHANGED_EVENT_TYPE, STUDY_SESSION_COMPLETED_EVENT_TYPE, type EnrichedEventEnvelope, type ProgressImportRequest } from "@kpss/contracts";
import { createProgressScratchDatabase, W7_LIVE_PG_REQUIRED, type ProgressScratchDatabase } from "./support/w7-live-pg-lane.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import {
  PLATFORM_RELAY_EVENT_TYPES,
  PLATFORM_RELAY_LOCK_NAME,
  platformRelayDrainOnce,
  runPlatformRelayIfEnabled,
  type PlatformRelayDrainResult,
} from "../events/platform-outbox-relay.js";
import { claimOutboxBatch, pruneProcessedOutbox } from "../events/progress-outbox-store.js";
import { insertProgressOutboxEvent } from "../events/progress-outbox-writer.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";

/** PostgresEventBackbone.ensureSchema() (Spring platform-foundation), verbatim. */
async function ensurePlatformBackboneSchema(sql: Sql): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await sql.unsafe("ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8");
  await sql.unsafe("UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL");
  await sql.unsafe("CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid ON platform_event_backbone (event_type, append_xid)");
  await sql.unsafe(
    "CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid_event_id ON platform_event_backbone (event_type, append_xid, event_id)",
  );
}

const learner = (): string => randomUUID();

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-T live PG17 — platform relay and F-JSONB", () => {
  let progress: ProgressScratchDatabase;
  let platform: ProgressScratchDatabase;
  let repos: ProgressRepositories;

  beforeAll(async () => {
    progress = await createProgressScratchDatabase("w7t_progress");
    platform = await createProgressScratchDatabase("w7t_platform");
    await ensurePlatformBackboneSchema(platform.sql);
    await runEventBackboneMigrations(platform.sql);
    repos = createPostgresProgressRepositories(progress.sql);
  }, 60_000);

  afterAll(async () => {
    await progress?.drop();
    await platform?.drop();
  });

  const ids = (sql: Sql, list: readonly string[]) => sql`(SELECT jsonb_array_elements_text(${sql.json(list as never)}::jsonb)::uuid)`;

  async function outboxOf(userId: string) {
    return progress.sql<{ event_id: string; event_type: string; envelope: unknown }[]>`
      SELECT event_id::text AS event_id, event_type, envelope FROM domain_outbox
      WHERE aggregate_id = ${userId} OR envelope->'payload'->>'userId' = ${userId}
    `;
  }

  async function drainAll(): Promise<PlatformRelayDrainResult[]> {
    const passes: PlatformRelayDrainResult[] = [];
    for (let i = 0; i < 100; i++) {
      const r = await platformRelayDrainOnce(progress.sql, platform.sql);
      passes.push(r);
      if (r.selected === 0 || r.delivered === 0) break;
    }
    return passes;
  }

  async function delivered(list: readonly string[]): Promise<string[]> {
    const rows = await progress.sql<{ event_id: string }[]>`
      SELECT event_id::text AS event_id FROM domain_outbox_platform_delivery WHERE event_id IN ${ids(progress.sql, list)}`;
    return rows.map((r) => r.event_id).sort();
  }

  async function writeEveryType(userId: string): Promise<void> {
    await repos.progress.setTopicCompleted(userId, "paragraf");
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(userId, {
      subjectId: "matematik", topicId: "temel-kavramlar", mistakeReason: "işlem hatası", correctReasoning: "önce parantez",
      source: null, difficulty: "orta", tags: [],
    } as never);
    const [{ id: itemId }] = await progress.sql<{ id: string }[]>`SELECT id::text AS id FROM sr_items WHERE wrong_answer_id = ${waId}::uuid`;
    await repos.sr.recordReview(userId, itemId, "kismen", "2026-09-05");
    await repos.studySessions.createStudySession(userId, {
      subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 4, correct: 3, wrong: 1, blank: 0, durationMin: 20, source: null, date: "2026-09-08",
    } as never);
  }

  /** A valid fact envelope cloned from a real one under a fresh event id (passes the source-authority fence). */
  async function cloneFact(userId: string): Promise<EnrichedEventEnvelope<unknown> & { eventId: string }> {
    const [row] = (await outboxOf(userId)).filter((r) => r.event_type === "wrong.answer.changed");
    const env = (typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope) as Record<string, unknown>;
    return { ...env, eventId: randomUUID() } as unknown as EnrichedEventEnvelope<unknown> & { eventId: string };
  }

  // ---------------------------------------------------------------------------------------------------- F-JSONB
  it("F-JSONB: every domain_outbox envelope written by the real postgres.js driver is a jsonb OBJECT", async () => {
    const u = learner();
    await writeEveryType(u);
    const rows = await progress.sql<{ event_type: string; k: string }[]>`
      SELECT event_type, jsonb_typeof(envelope) AS k FROM domain_outbox WHERE aggregate_id = ${u} OR envelope->'payload'->>'userId' = ${u}`;
    const types = new Set(rows.map((r) => r.event_type));
    for (const t of [STUDY_SESSION_COMPLETED_EVENT_TYPE, STUDY_SESSION_CHANGED_EVENT_TYPE, ...PLATFORM_RELAY_EVENT_TYPES]) expect(types.has(t), t).toBe(true);
    for (const r of rows) expect(r.k, r.event_type).toBe("object");
    // the payload is addressable in SQL again (it was not, inside a string scalar)
    expect(rows.length).toBeGreaterThan(5);
  });

  it("F-JSONB: the five max-size golden facts insert as OBJECTS and pass the 8 192-byte CHECK on PG17", async () => {
    const dir = fileURLToPath(new URL("../../../../contracts/conformance/", import.meta.url));
    for (const name of ["sr-item-state-changed", "sr-review-recorded", "study-session-state-changed", "topic-progress-changed", "wrong-answer-changed"]) {
      const golden = JSON.parse(readFileSync(`${dir}progress.${name}.v1.max-size.golden.json`, "utf8")) as { envelope: Record<string, unknown> };
      const envelope = { ...golden.envelope, eventId: randomUUID() } as unknown as EnrichedEventEnvelope<unknown> & { eventId: string };
      await progress.sql.begin((tx) => insertProgressOutboxEvent(tx, envelope));
      const [row] = await progress.sql<{ k: string; size: number; same: boolean }[]>`
        SELECT jsonb_typeof(envelope) AS k, pg_column_size(envelope)::int AS size,
               envelope = ${progress.sql.json(envelope as never)}::jsonb AS same
        FROM domain_outbox WHERE event_id = ${envelope.eventId}::uuid`;
      expect(row, name).toMatchObject({ k: "object", same: true });
      expect(row.size, name).toBeLessThanOrEqual(8192);
      await progress.sql`DELETE FROM domain_outbox WHERE event_id = ${envelope.eventId}::uuid`;
    }
  });

  it("F-JSONB: the Node backbone stores an OBJECT; ALREADY_PRESENT and the conflict check still hold", async () => {
    const backbone = new PostgresEventBackbone(platform.sql);
    const u = learner();
    await writeEveryType(u);
    const [row] = (await outboxOf(u)).filter((r) => r.event_type === STUDY_SESSION_COMPLETED_EVENT_TYPE);
    const envelope = row.envelope as EnrichedEventEnvelope<unknown> & { eventId: string };
    expect(typeof envelope).toBe("object");
    expect(await backbone.publish(envelope)).toMatchObject({ outcome: "PUBLISHED" });
    const [stored] = await platform.sql<{ k: string; user: string }[]>`
      SELECT jsonb_typeof(envelope) AS k, envelope->'payload'->>'userId' AS user FROM event_backbone.messages WHERE event_id = ${envelope.eventId}::uuid`;
    expect(stored).toEqual({ k: "object", user: u });
    expect(await backbone.publish(envelope)).toMatchObject({ outcome: "ALREADY_PRESENT" });
    await expect(backbone.publish({ ...envelope, traceId: "different-trace" } as never)).rejects.toThrow(/DIFFERENT content/);
  });

  it("F-JSONB: a legacy jsonb STRING-scalar row is still read by the Node relay claim and relayed by the platform relay", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const [row] = (await outboxOf(u)).filter((r) => r.event_type === "topic.progress.changed");
    await progress.sql`UPDATE domain_outbox SET envelope = to_jsonb(envelope::text) WHERE event_id = ${row.event_id}::uuid`;
    const [kind] = await progress.sql<{ k: string }[]>`SELECT jsonb_typeof(envelope) AS k FROM domain_outbox WHERE event_id = ${row.event_id}::uuid`;
    expect(kind.k).toBe("string");

    const claimed = await progress.sql.begin(async (tx) => (await claimOutboxBatch(tx, 200)).find((r) => r.eventId === row.event_id));
    expect(claimed?.envelope).toMatchObject({ eventId: row.event_id, type: "topic.progress.changed" });

    await drainAll();
    expect(await delivered([row.event_id])).toEqual([row.event_id]);
    const [stored] = await platform.sql<{ k: string }[]>`SELECT jsonb_typeof(envelope) AS k FROM platform_event_backbone WHERE event_id = ${row.event_id}::uuid`;
    expect(stored.k).toBe("object");
  });

  // ---------------------------------------------------------------------------------------------------- relay
  it("a late-committing outbox row is delivered after a later one (anti-join, no cursor)", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    await drainAll();
    const early = await cloneFact(u);
    const late = await cloneFact(u);
    const writer = progress.connect(1);

    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let inserted!: () => void;
    const insertedSignal = new Promise<void>((r) => (inserted = r));
    const slow = writer.begin(async (tx) => {
      await insertProgressOutboxEvent(tx, early); // inserted FIRST, committed LAST
      inserted();
      await gate;
    });
    await insertedSignal;
    await progress.sql.begin((tx) => insertProgressOutboxEvent(tx, late));

    const first = await platformRelayDrainOnce(progress.sql, platform.sql);
    expect(first).toMatchObject({ selected: 1, published: 1, delivered: 1 });
    expect(await delivered([early.eventId, late.eventId])).toEqual([late.eventId]);

    release();
    await slow;
    const second = await platformRelayDrainOnce(progress.sql, platform.sql);
    expect(second).toMatchObject({ selected: 1, published: 1, delivered: 1 });
    expect(await delivered([early.eventId, late.eventId])).toEqual([early.eventId, late.eventId].sort());
    const xids = await platform.sql<{ event_id: string; xid: string }[]>`
      SELECT event_id::text AS event_id, append_xid::text AS xid FROM platform_event_backbone WHERE event_id IN ${ids(platform.sql, [early.eventId, late.eventId])}`;
    const xidOf = (id: string) => BigInt(xids.find((x) => x.event_id === id)!.xid);
    expect(xidOf(early.eventId) > xidOf(late.eventId)).toBe(true);
  });

  it("an idempotent re-run publishes nothing; a conflicting envelope under the same event id fails closed", async () => {
    await drainAll();
    expect(await platformRelayDrainOnce(progress.sql, platform.sql)).toMatchObject({ selected: 0, platformTransactions: 0 });

    const u = learner();
    await writeEveryType(u);
    await drainAll();
    const victim = await cloneFact(u);
    await platform.sql`
      INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
      VALUES (${victim.eventId}::uuid, 'wrong.answer.changed', '{"forged":true}', '{"forged":true}'::jsonb)`;
    await progress.sql.begin((tx) => insertProgressOutboxEvent(tx, victim));
    for (let i = 0; i < 2; i++) {
      const r = await platformRelayDrainOnce(progress.sql, platform.sql);
      expect(r).toMatchObject({ selected: 1, conflicts: 1, delivered: 0 });
    }
    const [stored] = await platform.sql<{ c: string }[]>`SELECT canonical_envelope AS c FROM platform_event_backbone WHERE event_id = ${victim.eventId}::uuid`;
    expect(stored.c).toBe('{"forged":true}');
    expect(await delivered([victim.eventId])).toEqual([]);
    await progress.sql`DELETE FROM domain_outbox WHERE event_id = ${victim.eventId}::uuid`;
  });

  it("single-flight: a pass while another session holds the relay lock is busy and reads nothing", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const holder = progress.connect(1);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockedSignal = new Promise<void>((r) => (locked = r));
    const holding = holder.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${PLATFORM_RELAY_LOCK_NAME}, 0))`;
      locked();
      await gate;
    });
    await lockedSignal;
    expect(await platformRelayDrainOnce(progress.sql, platform.sql)).toMatchObject({ busy: true, selected: 0, delivered: 0 });
    release();
    await holding;
    expect((await platformRelayDrainOnce(progress.sql, platform.sql)).delivered).toBeGreaterThan(0);
  });

  it("an import emitting 1 200 facts for one learner lands in platform transactions of <= 500 rows, all 1 200 present", async () => {
    await drainAll();
    const u = learner();
    const sessions = Array.from({ length: 1200 }, () => ({
      id: randomUUID(), userId: u, date: "2026-09-01", subjectId: "matematik", topicId: "kumeler", taskId: null,
      questionCount: 2, correct: 1, wrong: 1, blank: 0, durationMin: null, source: null, createdAt: "2026-09-01T08:00:00.000Z",
    }));
    await repos.backup.importBackup(u, { studySessions: sessions } as unknown as ProgressImportRequest);
    const facts = (await outboxOf(u)).filter((r) => r.event_type === "study.session.state.changed").map((r) => r.event_id);
    expect(facts).toHaveLength(1200);

    const passes = await drainAll();
    expect(passes.filter((p) => p.platformTransactions === 1).map((p) => p.delivered)).toEqual([500, 500, 200]);
    const groups = await platform.sql<{ xid: string; n: number; lo: number; hi: number }[]>`
      SELECT append_xid::text AS xid, count(*)::int AS n,
             min((envelope->>'aggregateVersion')::bigint)::int AS lo, max((envelope->>'aggregateVersion')::bigint)::int AS hi
      FROM platform_event_backbone WHERE event_id IN ${ids(platform.sql, facts)}
      GROUP BY append_xid ORDER BY append_xid`;
    expect(groups.reduce((s, g) => s + g.n, 0)).toBe(1200);
    expect(Math.max(...groups.map((g) => g.n))).toBeLessThanOrEqual(500);
    expect(groups).toHaveLength(3);
    for (let i = 1; i < groups.length; i++) expect(groups[i].lo).toBe(groups[i - 1].hi + 1);
    expect(await delivered(facts)).toHaveLength(1200);
  }, 180_000);

  it("pruneProcessedOutbox keeps a Node-processed but platform-undelivered fact, prunes a delivered one, other types as before", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const outbox = await outboxOf(u);
    const facts = outbox.filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    const others = outbox.filter((r) => !PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type));
    const [deliveredFact, ...undelivered] = facts;
    await progress.sql`INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at) VALUES (${deliveredFact.event_id}::uuid, NOW())`;
    await progress.sql`UPDATE domain_outbox SET processed_at = NOW() - interval '2 days' WHERE event_id IN ${ids(progress.sql, outbox.map((r) => r.event_id))}`;
    await pruneProcessedOutbox(progress.sql, { before: new Date(Date.now() - 24 * 3600 * 1000), limit: 5000 });
    const left = new Set((await outboxOf(u)).map((r) => r.event_id));
    expect(left.has(deliveredFact.event_id)).toBe(false);
    for (const r of undelivered) expect(left.has(r.event_id), r.event_type).toBe(true);
    for (const r of others) expect(left.has(r.event_id), r.event_type).toBe(false);
    await drainAll(); // the kept facts are still deliverable
    expect(await delivered(undelivered.map((r) => r.event_id))).toEqual(undelivered.map((r) => r.event_id).sort());
  });

  it("the worker entry against a real connection: enabled → delivers, then stops on abort and closes its client", async () => {
    await drainAll();
    const u = learner();
    await writeEveryType(u);
    const ctl = new AbortController();
    const opened: { sql: Sql | null } = { sql: null };
    const summary = await runPlatformRelayIfEnabled(
      { enabled: true, platformBackboneDatabaseUrl: platform.url },
      {
        progressSql: progress.sql,
        connect: (url) => (opened.sql = postgres(url, { max: 2, onnotice: () => undefined })),
        signal: ctl.signal,
        loop: { idleSleepMs: 10, onBatch: (r) => (r.selected === 0 ? ctl.abort() : undefined) },
      },
    );
    expect(opened.sql).not.toBeNull();
    expect(summary?.published).toBeGreaterThan(0);
    const facts = (await outboxOf(u)).filter((r) => PLATFORM_RELAY_EVENT_TYPES.includes(r.event_type)).map((r) => r.event_id);
    expect(await delivered(facts)).toEqual([...facts].sort());
    await expect(opened.sql!`SELECT 1`).rejects.toThrow();
  });
});
