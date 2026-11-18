/**
 * W11-S tests (6), (7) and the default-lane half of (5) (WAVE11_EXECUTION_BRIEF §4 "W11-S"; D-W11-2):
 * - (6) a successful comment writes exactly one outbox envelope that validates against `notification.created` v1
 *   with `kind: "social.comment"` and `sourceKey` = the comment id (follow / like likewise with their kinds);
 * - (7) a self-action writes no outbox row (the existing inbox rule);
 * - an outbox-insert failure rolls back the action, its counter and the inbox row (in-memory unit of work, and the
 *   Postgres adapter on the existing test DB helper). The real-PG17 proof is `social-tx.live-pg.test.ts`.
 */

import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import {
  NOTIFICATION_CREATED_EVENT_TYPE,
  hasNotificationCreatedAggregateIdentity,
  validateNotificationCreatedV1Event,
  type NotificationCreatedV1Event,
} from "@kpss/contracts";
import { StandaloneSocialService } from "../domain/social-service.js";
import {
  createInMemorySocialRepositories,
  InMemorySocialOutboxRepository,
} from "../adapters/in-memory-social-repository.js";
import { createPostgresSocialRepositories } from "../adapters/postgres-social-repository.js";
import {
  SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES,
  buildNotificationCreatedEnvelope,
  buildSocialOutboxRow,
  InvalidSocialOutboxEnvelopeError,
} from "../events/social-outbox.js";
import { createTestSocialDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import type { SocialRepositories } from "../domain/ports.js";

const AUTHOR = "f1111111-0000-4000-8000-0000000000f1";
const ACTOR = "f2222222-0000-4000-8000-0000000000f2";

function expectValidEnvelope(envelope: NotificationCreatedV1Event): void {
  expect(validateNotificationCreatedV1Event(envelope)).toBe(true);
  expect(hasNotificationCreatedAggregateIdentity(envelope)).toBe(true);
  expect(envelope.type).toBe(NOTIFICATION_CREATED_EVENT_TYPE);
  expect(envelope.producer).toBe("kpss-social-api");
  expect(Buffer.byteLength(JSON.stringify(envelope), "utf8")).toBeLessThanOrEqual(SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES);
}

describe("W11-S social outbox (in-memory unit of work)", () => {
  let repos: SocialRepositories;
  let outbox: InMemorySocialOutboxRepository;
  let service: StandaloneSocialService;

  beforeEach(async () => {
    repos = createInMemorySocialRepositories();
    outbox = repos.outbox as InMemorySocialOutboxRepository;
    service = new StandaloneSocialService(repos);
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    await service.updateProfile(ACTOR, { displayName: "Aktör" });
  });

  it("(6) a comment writes exactly one valid social.comment envelope with sourceKey = comment id", async () => {
    const post = await service.createPost(AUTHOR, { caption: "yorumlanacak" });
    const comment = await service.createComment(ACTOR, post.id, { text: "harika bir özet" });

    const rows = outbox.all();
    expect(rows).toHaveLength(1);
    const envelope = rows[0].envelope;
    expectValidEnvelope(envelope);
    expect(envelope.payload.kind).toBe("social.comment");
    expect(envelope.payload.sourceKey).toBe(comment.id);
    expect(envelope.aggregateId).toBe(comment.id);
    expect(envelope.payload.recipientUserId).toBe(AUTHOR);
    expect(envelope.payload.params).toMatchObject({ actorUserId: ACTOR, postId: post.id, commentId: comment.id });
    // The raw comment body never travels in the event.
    expect(JSON.stringify(envelope)).not.toContain("harika bir özet");
    expect(rows[0].eventId).toBe(envelope.eventId);
    expect(rows[0].aggregateId).toBe(comment.id);
  });

  it("follow and like write social.follow / social.like envelopes keyed by their inbox row ids", async () => {
    const post = await service.createPost(AUTHOR, { caption: "beğenilecek" });
    await service.followUser(ACTOR, AUTHOR);
    await service.likePost(ACTOR, post.id);

    const rows = outbox.all();
    expect(rows.map((r) => r.envelope.payload.kind)).toEqual(["social.follow", "social.like"]);
    rows.forEach((r) => expectValidEnvelope(r.envelope));

    const inbox = await service.getNotifications(AUTHOR);
    const inboxIds = new Set(inbox.items.map((n) => n.id));
    for (const r of rows) {
      expect(inboxIds.has(r.envelope.payload.sourceKey)).toBe(true);
      expect(r.envelope.payload.recipientUserId).toBe(AUTHOR);
    }

    // A repeated like / follow is a no-op and writes nothing.
    await service.likePost(ACTOR, post.id);
    await service.followUser(ACTOR, AUTHOR);
    expect(outbox.all()).toHaveLength(2);
  });

  it("(7) a self-comment and a self-like write no outbox row (and no inbox row)", async () => {
    const post = await service.createPost(AUTHOR, { caption: "kendi gönderim" });
    await service.createComment(AUTHOR, post.id, { text: "kendime not" });
    await service.likePost(AUTHOR, post.id);
    expect(outbox.all()).toHaveLength(0);
    expect((await service.getNotifications(AUTHOR)).items).toHaveLength(0);
  });

  it("an outbox failure on comment rolls back the comment, its counter and the inbox row", async () => {
    const post = await service.createPost(AUTHOR, { caption: "başarısız yorum" });
    outbox.failNextAppendWith = new Error("injected outbox failure");

    await expect(service.createComment(ACTOR, post.id, { text: "kaybolacak" })).rejects.toThrow("injected outbox failure");

    expect((await service.getComments(AUTHOR, post.id)).items).toHaveLength(0);
    expect((await service.getPost(AUTHOR, post.id)).commentsCount).toBe(0);
    expect((await service.getNotifications(AUTHOR)).items).toHaveLength(0);
    expect(outbox.all()).toHaveLength(0);

    // The next attempt commits normally.
    await service.createComment(ACTOR, post.id, { text: "ikinci deneme" });
    expect(outbox.all()).toHaveLength(1);
    expect((await service.getPost(AUTHOR, post.id)).commentsCount).toBe(1);
  });

  it("an outbox failure on follow rolls back the follow and both counters", async () => {
    outbox.failNextAppendWith = new Error("injected outbox failure");
    await expect(service.followUser(ACTOR, AUTHOR)).rejects.toThrow("injected outbox failure");
    const author = await service.getProfile(ACTOR, AUTHOR);
    expect(author.followersCount).toBe(0);
    expect(author.isFollowing).toBe(false);
    expect((await service.getProfile(ACTOR, ACTOR)).followingCount).toBe(0);
    expect((await service.getNotifications(AUTHOR)).items).toHaveLength(0);
  });
});

describe("W11-S envelope builder fails closed", () => {
  const fact = {
    kind: "social.comment" as const,
    sourceKey: "c1111111-0000-4000-8000-000000000001",
    recipientUserId: AUTHOR,
    params: { actorUserId: ACTOR },
    occurredAt: "2026-11-18T10:00:00.000Z",
  };

  it("rejects a mention kind, an over-long param value, 9 params and a non-UUID recipient", () => {
    expect(() => buildNotificationCreatedEnvelope({ ...fact, kind: "mention" as never })).toThrow(InvalidSocialOutboxEnvelopeError);
    expect(() => buildNotificationCreatedEnvelope({ ...fact, params: { actorUserId: "x".repeat(129) } })).toThrow(
      InvalidSocialOutboxEnvelopeError
    );
    const nine = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, "v"]));
    expect(() => buildNotificationCreatedEnvelope({ ...fact, params: nine })).toThrow(InvalidSocialOutboxEnvelopeError);
    expect(() => buildNotificationCreatedEnvelope({ ...fact, recipientUserId: "user-1" })).toThrow(InvalidSocialOutboxEnvelopeError);
  });

  it("drops unsafe inbound lineage and never lets causationId equal eventId / correlationId", () => {
    const e1 = buildNotificationCreatedEnvelope(fact, { lineage: { correlationId: "bad id!", causationId: "x".repeat(65) } });
    expect(e1.correlationId).not.toBe("bad id!");
    expect(e1.traceId).toBe(e1.correlationId);
    expect(e1.causationId).toBeNull();
    const e2 = buildNotificationCreatedEnvelope(fact, { lineage: { correlationId: "corr-1", causationId: "corr-1" } });
    expect(e2.correlationId).toBe("corr-1");
    expect(e2.causationId).toBeNull();
  });

  it("the row builder refuses an envelope above the 8 192-byte outbox bound", () => {
    const envelope = buildNotificationCreatedEnvelope(fact);
    const oversized = { ...envelope, padding: "x".repeat(SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES) } as unknown as NotificationCreatedV1Event;
    expect(() => buildSocialOutboxRow(oversized, new Date())).toThrow(InvalidSocialOutboxEnvelopeError);
    expect(buildSocialOutboxRow(envelope, new Date()).eventId).toBe(envelope.eventId);
  });
});

describe("W11-S social outbox (postgres adapter, existing test DB helper)", () => {
  let db: TestPostgresInstance;
  let failing = false;

  beforeAll(async () => {
    db = await createTestSocialDatabase();
  });

  afterAll(async () => {
    await db.close();
  });

  function makeService(): StandaloneSocialService {
    const repos = createPostgresSocialRepositories(db.sql, {
      outboxWriter: async (tx, row) => {
        if (failing) throw new Error("injected outbox insert failure");
        await tx`
          INSERT INTO social_outbox (id, event_id, event_type, aggregate_id, envelope, created_at)
          VALUES (${row.id}::uuid, ${row.eventId}::uuid, ${row.eventType}, ${row.aggregateId},
                  ${tx.json(row.envelope as unknown as postgres.JSONValue)}, ${row.createdAt.toISOString()}::timestamptz)
        `;
      },
    });
    return new StandaloneSocialService(repos);
  }

  it("a comment commits with exactly one outbox row; an injected outbox failure leaves no comment, inbox or outbox row", async () => {
    const service = makeService();
    await service.updateProfile(AUTHOR, { displayName: "Yazar" });
    const post = await service.createPost(AUTHOR, { caption: "pg yorum" });

    failing = true;
    await expect(service.createComment(ACTOR, post.id, { text: "geri alınacak" })).rejects.toThrow("injected outbox insert failure");
    failing = false;

    const countsAfterFailure = await db.sql`
      SELECT
        (SELECT COUNT(*)::int FROM social_post_comments WHERE post_id = ${post.id}::uuid) AS comments,
        (SELECT COUNT(*)::int FROM social_notifications WHERE post_id = ${post.id}::uuid) AS inbox,
        (SELECT COUNT(*)::int FROM social_outbox WHERE envelope->'payload'->'params'->>'postId' = ${post.id}) AS outbox,
        (SELECT comments_count FROM social_posts WHERE id = ${post.id}::uuid) AS counter
    `;
    expect(countsAfterFailure[0]).toMatchObject({ comments: 0, inbox: 0, outbox: 0, counter: 0 });

    const comment = await service.createComment(ACTOR, post.id, { text: "kalıcı yorum" });
    const rows = await db.sql`
      SELECT event_id, aggregate_id, envelope, published_at FROM social_outbox
      WHERE envelope->'payload'->'params'->>'postId' = ${post.id}
    `;
    expect(rows).toHaveLength(1);
    expect(String(rows[0].aggregate_id)).toBe(comment.id);
    expect(rows[0].published_at).toBeNull();
    const envelope = (typeof rows[0].envelope === "string" ? JSON.parse(rows[0].envelope) : rows[0].envelope) as NotificationCreatedV1Event;
    expectValidEnvelope(envelope);
    expect(envelope.payload.kind).toBe("social.comment");
    expect(envelope.payload.sourceKey).toBe(comment.id);
    expect(String(rows[0].event_id)).toBe(envelope.eventId);
  });
});
