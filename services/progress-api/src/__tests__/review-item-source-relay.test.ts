/**
 * @fileoverview W4-N — the EXISTING Progress relay transports `review.item.changed` v1 (its own source-contract entry;
 * docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1). The allow-list gains exactly this one contract; the fence still
 * fails closed on anything else (unknown type / unapproved major / wrong aggregate / producer / row↔envelope mismatch /
 * a stream key that is not the owning learner). End-to-end: a real Progress write → outbox → relay → backbone, next to
 * the study-session events on the SAME outbox.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_ITEM_CHANGED_AGGREGATE_TYPE, validateReviewItemChangedEvent } from "@kpss/contracts";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import { checkProgressSourceRow, SOURCE_CONTRACTS } from "../events/progress-source-contract.js";
import { claimOutboxBatch, type OutboxRow } from "../events/progress-outbox-store.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";

let db: TestPostgresInstance;
let backbone: TestBackboneInstance;
let repos: ProgressRepositories;

beforeAll(async () => {
  db = await createTestProgressDatabase();
  backbone = await createTestEventBackbone();
  repos = createPostgresProgressRepositories(db.sql);
});

afterAll(async () => {
  await db?.close();
  await backbone?.close();
});

// The relay claims / drains the WHOLE source outbox, so start from an empty one (as the W4-A relay tests do).
beforeEach(async () => {
  await db.sql`DELETE FROM domain_outbox`;
  await backbone.sql`DELETE FROM event_backbone.consumer_receipts`;
  await backbone.sql`DELETE FROM event_backbone.messages`;
});
afterEach(async () => {
  await db.sql`DELETE FROM domain_outbox`;
  await backbone.sql`DELETE FROM event_backbone.messages`;
});

async function reviewRows(userId: string): Promise<OutboxRow[]> {
  const rows = await claimOutboxBatch(db.sql, 200);
  return rows.filter((r) => r.eventType === "review.item.changed" && r.aggregateId === userId);
}

describe("W4-N relay — the allow-list entry for review.item.changed v1", () => {
  it("registers exactly review.item.changed v1 (major 1 only) on the learner_review_items aggregate of kpss-progress-api", () => {
    const entries = SOURCE_CONTRACTS.filter((c) => c.eventType === "review.item.changed");
    expect(entries).toHaveLength(1);
    const [c] = entries;
    expect(c.isApprovedVersion("1.0.0")).toBe(true);
    expect(c.isApprovedVersion("1.3.7")).toBe(true);
    expect(c.isApprovedVersion("2.0.0")).toBe(false);
    expect(c.isApprovedVersion("0.9.0")).toBe(false);
    expect(c.expectedAggregateType).toBe(REVIEW_ITEM_CHANGED_AGGREGATE_TYPE);
    expect(c.expectedAggregateType).toBe("learner_review_items");
    expect(c.expectedProducer).toBe("kpss-progress-api");
  });

  it("the fence accepts the exact events the write paths produced — a live state and a tombstone", async () => {
    const u = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, {
      subjectId: "matematik",
      topicId: "temel-kavramlar",
      mistakeReason: "işlem hatası",
      correctReasoning: "önce parantez",
    });
    await repos.wrongAnswers.deleteWrongAnswer(u, waId);
    const rows = await reviewRows(u);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => (r.envelope as { payload: { deleted: boolean } }).payload.deleted).sort()).toEqual([false, true]);
    for (const row of rows) {
      expect(validateReviewItemChangedEvent(row.envelope)).toBe(true);
      expect(checkProgressSourceRow(row)).toEqual({ ok: true });
    }
  });

  it("the fence still fails closed on unknown / unapproved / inconsistent review-item rows", async () => {
    const u = randomUUID();
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" });
    const [row] = await reviewRows(u);
    const env = row.envelope as Record<string, unknown>;
    const mutate = (over: Record<string, unknown>, rowOver: Partial<OutboxRow> = {}): OutboxRow => ({
      ...row,
      ...rowOver,
      envelope: { ...env, ...over },
    });
    const other = randomUUID();
    const rejected: Array<[string, OutboxRow]> = [
      ["unknown type", { ...row, eventType: "review.item.updated", envelope: { ...env, type: "review.item.updated" } }],
      ["unapproved major", mutate({ version: "2.0.0" }, { contractVersion: "2.0.0" })],
      ["study-session aggregate", mutate({ aggregateType: "learner_study_sessions" }, { aggregateType: "learner_study_sessions" })],
      ["row/envelope aggregateId mismatch", mutate({}, { aggregateId: other })],
      ["stream key is not the owning learner", mutate({ aggregateId: other }, { aggregateId: other })],
      ["aggregateVersion missing", mutate({ aggregateVersion: undefined })],
      ["aggregateVersion 0", mutate({ aggregateVersion: 0 })],
      ["foreign producer", mutate({ producer: "kpss-core" })],
      ["undeclared payload field", mutate({ payload: { ...(env.payload as Record<string, unknown>), createdAt: "2026-09-01" } })],
      ["tombstone carrying state", mutate({ payload: { ...(env.payload as Record<string, unknown>), deleted: true } })],
    ];
    for (const [name, r] of rejected) expect(checkProgressSourceRow(r).ok, name).toBe(false);
  });

  it("the relay publishes review-item AND study-session events end-to-end and still refuses an unregistered type", async () => {
    const u = randomUUID();
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" });
    await repos.studySessions.createStudySession(u, {
      subjectId: "matematik",
      topicId: "temel-kavramlar",
      questionCount: 2,
      correct: 1,
      wrong: 1,
      blank: 0,
      date: "2026-09-08",
    });
    const [reviewRow] = await db.sql`SELECT envelope FROM domain_outbox WHERE event_type = 'review.item.changed' AND aggregate_id = ${u}`;
    const env = (typeof reviewRow.envelope === "string" ? JSON.parse(reviewRow.envelope) : reviewRow.envelope) as Record<string, unknown>;
    const bogusId = randomUUID();
    await db.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${bogusId}::uuid, 'review.item.deleted', '1.0.0', 'learner_review_items', ${u},
              ${JSON.stringify({ ...env, eventId: bogusId, type: "review.item.deleted" })}::jsonb)
    `;

    const result = await relayDrainOnce(db.sql, new PostgresEventBackbone(backbone.sql));
    expect(result.published).toBe(5);
    const published = await backbone.sql`
      SELECT event_type, aggregate_type, envelope->>'aggregateVersion' AS aggregate_version FROM event_backbone.messages
      WHERE aggregate_id = ${u} OR envelope->'payload'->>'userId' = ${u}
    `;
    expect(published.map((r) => String(r.event_type)).sort()).toEqual(["review.item.changed", "sr.item.state.changed", "study.session.changed", "study.session.completed", "study.session.state.changed"]);
    const review = published.find((r) => String(r.event_type) === "review.item.changed")!;
    expect(String(review.aggregate_type)).toBe("learner_review_items");
    expect(Number(review.aggregate_version)).toBe(1);

    expect(await backbone.sql`SELECT 1 FROM event_backbone.messages WHERE event_id = ${bogusId}::uuid`).toHaveLength(0);
    const [bogus] = await db.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${bogusId}::uuid`;
    expect(bogus.processed_at).toBeNull();
    expect(Number(bogus.attempt_count)).toBe(1);
    expect(String(bogus.last_error)).toMatch(/source-authority/);
  });
});
